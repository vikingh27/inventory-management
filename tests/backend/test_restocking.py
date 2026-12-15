"""
Tests for restocking API endpoints.
"""
import pytest

import main


@pytest.fixture(autouse=True)
def clear_restock_orders():
    """Restock orders live in a module-level list; reset it so tests stay independent."""
    main.restock_orders.clear()
    yield
    main.restock_orders.clear()


def _forecasts_by_sku(client):
    return {f["item_sku"]: f for f in client.get("/api/demand").json()}


class TestRestockRecommendations:
    """Test suite for GET /api/restocking/recommendations."""

    def test_demand_forecasts_include_cost_and_lead_time(self, client):
        """Test that forecasts expose the unit cost and lead time used for restocking."""
        data = client.get("/api/demand").json()
        for item in data:
            assert isinstance(item["unit_cost"], (int, float))
            assert item["unit_cost"] > 0
            assert isinstance(item["lead_time_days"], int)
            assert item["lead_time_days"] > 0

    def test_get_recommendations_structure(self, client):
        """Test the recommendation response structure."""
        response = client.get("/api/restocking/recommendations?budget=5000")
        assert response.status_code == 200

        data = response.json()
        assert data["budget"] == 5000
        assert isinstance(data["items"], list)
        assert len(data["items"]) > 0
        for item in data["items"]:
            for field in ["sku", "name", "trend", "gap", "quantity", "unit_cost", "line_total", "lead_time_days"]:
                assert field in item
            assert item["quantity"] > 0
            assert item["quantity"] <= item["gap"]
            assert abs(item["line_total"] - item["quantity"] * item["unit_cost"]) < 0.01

    def test_zero_budget_recommends_nothing(self, client):
        """Test that a budget of 0 recommends no items."""
        data = client.get("/api/restocking/recommendations?budget=0").json()
        assert data["items"] == []
        assert data["total_cost"] == 0
        assert data["remaining_budget"] == 0

    @pytest.mark.parametrize("budget", [0, 100, 1000, 2000, 5000, 10000])
    def test_total_never_exceeds_budget(self, client, budget):
        """Test that the planned spend always fits within the budget."""
        data = client.get(f"/api/restocking/recommendations?budget={budget}").json()
        total = sum(i["line_total"] for i in data["items"])
        assert total <= budget + 0.01
        assert abs(data["total_cost"] - total) < 0.01
        assert abs(data["remaining_budget"] - (budget - total)) < 0.01

    def test_increasing_trend_items_come_first(self, client):
        """Test that rising-demand items are ordered ahead of all others."""
        items = client.get("/api/restocking/recommendations?budget=10000").json()["items"]
        trends = [i["trend"] for i in items]
        first_other = next((n for n, t in enumerate(trends) if t != "increasing"), len(trends))
        assert all(t != "increasing" for t in trends[first_other:])
        assert trends[0] == "increasing"

    def test_large_budget_covers_every_positive_gap(self, client):
        """Test that a big enough budget restocks the full gap of every growing item."""
        forecasts = _forecasts_by_sku(client)
        expected = {sku: f["forecasted_demand"] - f["current_demand"]
                    for sku, f in forecasts.items() if f["forecasted_demand"] > f["current_demand"]}

        items = client.get("/api/restocking/recommendations?budget=10000").json()["items"]
        assert {i["sku"]: i["quantity"] for i in items} == expected

    def test_items_without_demand_gap_are_excluded(self, client):
        """Test that items with flat or falling demand (e.g. MTR-304) are never recommended."""
        items = client.get("/api/restocking/recommendations?budget=10000").json()["items"]
        assert "MTR-304" not in {i["sku"] for i in items}

    def test_partial_quantity_when_budget_runs_out(self, client):
        """Test that the item that doesn't fully fit gets a partial whole-unit quantity."""
        items = client.get("/api/restocking/recommendations?budget=2000").json()["items"]
        partial = [i for i in items if i["quantity"] < i["gap"]]
        assert len(partial) >= 1
        assert partial[0]["sku"] == "WDG-001"
        assert partial[0]["quantity"] == 80  # floor(2000 / 24.99)

    def test_continues_to_cheaper_items_after_partial(self, client):
        """Test that after a partially funded item, cheaper items later in the order still get funded."""
        # 6261 covers all three increasing items in full; the extra 170 can't buy BRG-102's
        # full gap (2 x 89.50), so it gets 1 unit and the rest goes to cheaper stable items.
        items = client.get("/api/restocking/recommendations?budget=6431").json()["items"]
        partial_idx = next(n for n, i in enumerate(items) if i["quantity"] < i["gap"])
        assert items[partial_idx]["sku"] == "BRG-102"
        assert len(items) > partial_idx + 1

    def test_infinite_budget_rejected(self, client):
        """Test that budget=inf is a validation error, not a server error."""
        response = client.get("/api/restocking/recommendations?budget=inf")
        assert response.status_code == 422

    def test_budget_above_max_rejected(self, client):
        """Test that budgets above the server cap are rejected."""
        response = client.get("/api/restocking/recommendations?budget=1000001")
        assert response.status_code == 422

    def test_negative_budget_rejected(self, client):
        """Test that a negative budget is a validation error."""
        response = client.get("/api/restocking/recommendations?budget=-1")
        assert response.status_code == 422

    def test_missing_budget_rejected(self, client):
        """Test that the budget query parameter is required."""
        response = client.get("/api/restocking/recommendations")
        assert response.status_code == 422


class TestRestockOrders:
    """Test suite for POST/GET /api/restocking/orders."""

    def test_no_orders_initially(self, client):
        """Test that the submitted orders list starts empty."""
        response = client.get("/api/restocking/orders")
        assert response.status_code == 200
        assert response.json() == []

    def test_create_order_from_recommendations(self, client):
        """Test submitting the recommended items as an order."""
        rec = client.get("/api/restocking/recommendations?budget=5000").json()
        payload = {"budget": 5000, "items": [{"sku": i["sku"], "quantity": i["quantity"]} for i in rec["items"]]}

        response = client.post("/api/restocking/orders", json=payload)
        assert response.status_code == 201

        order = response.json()
        assert order["status"] == "Submitted"
        assert order["order_number"].startswith("RST-")
        assert order["budget"] == 5000
        assert abs(order["total_value"] - rec["total_cost"]) < 0.01
        assert len(order["items"]) == len(rec["items"])
        assert "T" in order["submitted_date"]
        assert "T" in order["expected_delivery"]

    def test_created_order_appears_in_list(self, client):
        """Test that a submitted order is returned by GET, newest first."""
        client.post("/api/restocking/orders", json={"budget": 1000, "items": [{"sku": "FLT-405", "quantity": 10}]})
        second = client.post("/api/restocking/orders", json={"budget": 1000, "items": [{"sku": "GSK-203", "quantity": 10}]}).json()

        data = client.get("/api/restocking/orders").json()
        assert len(data) == 2
        assert data[0]["id"] == second["id"]
        assert data[0]["order_number"] != data[1]["order_number"]

    def test_order_prices_come_from_server(self, client):
        """Test that line prices come from forecast data, not the request."""
        forecasts = _forecasts_by_sku(client)
        order = client.post("/api/restocking/orders", json={
            "budget": 10000, "items": [{"sku": "BRG-102", "quantity": 2, "unit_cost": 0.01}],
        }).json()
        line = order["items"][0]
        assert line["unit_cost"] == forecasts["BRG-102"]["unit_cost"]
        assert abs(order["total_value"] - 2 * forecasts["BRG-102"]["unit_cost"]) < 0.01

    def test_lead_time_is_longest_line(self, client):
        """Test that the order lead time is the longest among its items."""
        forecasts = _forecasts_by_sku(client)
        skus = ["FLT-405", "SNR-420", "WDG-001"]
        order = client.post("/api/restocking/orders", json={
            "budget": 10000, "items": [{"sku": s, "quantity": 1} for s in skus],
        }).json()
        assert order["lead_time_days"] == max(forecasts[s]["lead_time_days"] for s in skus)

    def test_expected_delivery_matches_lead_time(self, client):
        """Test that expected delivery = submitted date + lead time."""
        from datetime import datetime
        order = client.post("/api/restocking/orders", json={"budget": 1000, "items": [{"sku": "WDG-001", "quantity": 1}]}).json()
        submitted = datetime.fromisoformat(order["submitted_date"])
        expected = datetime.fromisoformat(order["expected_delivery"])
        assert (expected - submitted).days == order["lead_time_days"]

    def test_unknown_sku_rejected(self, client):
        """Test that an unknown SKU returns 400."""
        response = client.post("/api/restocking/orders", json={"budget": 1000, "items": [{"sku": "NOPE-999", "quantity": 1}]})
        assert response.status_code == 400
        assert "NOPE-999" in response.json()["detail"]

    def test_zero_quantity_rejected(self, client):
        """Test that a quantity of 0 returns 400."""
        response = client.post("/api/restocking/orders", json={"budget": 1000, "items": [{"sku": "WDG-001", "quantity": 0}]})
        assert response.status_code == 400

    def test_over_budget_rejected(self, client):
        """Test that an order costing more than the budget returns 400."""
        response = client.post("/api/restocking/orders", json={"budget": 100, "items": [{"sku": "MTR-304", "quantity": 1}]})
        assert response.status_code == 400
        assert "exceeds budget" in response.json()["detail"]

    def test_duplicate_sku_rejected(self, client):
        """Test that the same SKU twice in one order returns 400."""
        response = client.post("/api/restocking/orders", json={
            "budget": 1000, "items": [{"sku": "WDG-001", "quantity": 1}, {"sku": "WDG-001", "quantity": 2}],
        })
        assert response.status_code == 400

    def test_order_ids_are_unique(self, client):
        """Test that consecutive orders get distinct ids and order numbers."""
        payload = {"budget": 1000, "items": [{"sku": "WDG-001", "quantity": 1}]}
        orders = [client.post("/api/restocking/orders", json=payload).json() for _ in range(3)]
        assert len({o["id"] for o in orders}) == 3
        assert len({o["order_number"] for o in orders}) == 3

    def test_empty_order_rejected(self, client):
        """Test that an order with no items returns 400."""
        response = client.post("/api/restocking/orders", json={"budget": 1000, "items": []})
        assert response.status_code == 400

    def test_rejected_orders_are_not_stored(self, client):
        """Test that failed submissions don't appear in the list."""
        client.post("/api/restocking/orders", json={"budget": 100, "items": [{"sku": "MTR-304", "quantity": 1}]})
        assert client.get("/api/restocking/orders").json() == []

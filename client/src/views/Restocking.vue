<template>
  <div class="restocking">
    <div class="page-header">
      <h2>{{ t('restocking.title') }}</h2>
      <p>{{ t('restocking.description') }}</p>
    </div>

    <div class="card budget-card">
      <div class="budget-row">
        <label for="restock-budget" class="budget-label">{{ t('restocking.budgetLabel') }}</label>
        <span class="budget-readout">{{ formatCurrency(budget, currentCurrency) }}</span>
      </div>
      <input
        id="restock-budget"
        v-model.number="budget"
        type="range"
        min="0"
        max="10000"
        step="100"
        class="budget-slider"
        @input="onBudgetInput"
      />
    </div>

    <div v-if="loading" class="loading">{{ t('common.loading') }}</div>
    <div v-else-if="error" class="error">{{ error }}</div>
    <div v-else>
      <div v-if="orderConfirmation" class="banner banner-success">
        <span>
          {{ t('restocking.orderPlaced', {
            orderNumber: orderConfirmation.order_number,
            date: formatDateSafe(orderConfirmation.expected_delivery)
          }) }}
        </span>
        <router-link to="/orders">{{ t('restocking.viewOrders') }}</router-link>
      </div>
      <div v-if="orderError" class="banner banner-error">{{ orderError }}</div>

      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-label">{{ t('restocking.budget') }}</div>
          <div class="stat-value">{{ formatCurrency(result.budget, currentCurrency) }}</div>
        </div>
        <div class="stat-card info">
          <div class="stat-label">{{ t('restocking.plannedSpend') }}</div>
          <div class="stat-value">{{ formatCurrency(result.total_cost, currentCurrency) }}</div>
        </div>
        <div class="stat-card success">
          <div class="stat-label">{{ t('restocking.remainingBudget') }}</div>
          <div class="stat-value">{{ formatCurrency(result.remaining_budget, currentCurrency) }}</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header header-row">
          <h3 class="card-title">
            {{ t('restocking.recommendations') }} ({{ result.items.length }})
            <span v-if="refreshing" class="refreshing">{{ t('restocking.updating') }}</span>
          </h3>
          <button
            type="button"
            class="place-order-btn"
            :disabled="!canPlaceOrder"
            @click="placeOrder"
          >
            {{ submitting ? t('restocking.placingOrder') : t('restocking.placeOrder') }}
          </button>
        </div>

        <div v-if="result.items.length === 0" class="empty-state">
          {{ t('restocking.empty') }}
        </div>
        <div v-else class="table-container">
          <table>
            <thead>
              <tr>
                <th>{{ t('restocking.table.sku') }}</th>
                <th>{{ t('restocking.table.item') }}</th>
                <th>{{ t('restocking.table.trend') }}</th>
                <th>{{ t('restocking.table.gap') }}</th>
                <th>{{ t('restocking.table.quantity') }}</th>
                <th>{{ t('restocking.table.unitCost') }}</th>
                <th>{{ t('restocking.table.lineTotal') }}</th>
                <th>{{ t('restocking.table.leadTime') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in result.items" :key="item.sku">
                <td><strong>{{ item.sku }}</strong></td>
                <td>{{ item.name }}</td>
                <td>
                  <span :class="['badge', item.trend]">{{ t(`trends.${item.trend}`) }}</span>
                </td>
                <td>{{ item.gap }}</td>
                <td><strong>{{ item.quantity }}</strong></td>
                <td>{{ formatCurrency(item.unit_cost, currentCurrency) }}</td>
                <td><strong>{{ formatCurrency(item.line_total, currentCurrency) }}</strong></td>
                <td>{{ item.lead_time_days }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { api } from '../api'
import { useI18n } from '../composables/useI18n'
import { formatCurrency } from '../utils/currency'

export default {
  name: 'Restocking',
  setup() {
    const { t, currentCurrency, currentLocale } = useI18n()

    const budget = ref(5000)
    const loading = ref(true) // first load only; later refreshes keep the table visible
    const refreshing = ref(false)
    const error = ref(null)
    const submitting = ref(false)
    const orderConfirmation = ref(null)
    const orderError = ref(null)
    const result = ref({ budget: 5000, items: [], total_cost: 0, remaining_budget: 5000 })

    const debouncePending = ref(false)
    // Budget the last successful order was placed for; blocks re-submitting the same recommendations
    const orderedBudget = ref(null)

    let debounceTimer = null
    let requestSeq = 0

    const loadRecommendations = async () => {
      // Sequence number so a slow, older response can't overwrite a newer one
      const seq = ++requestSeq
      try {
        refreshing.value = true
        const data = await api.getRestockRecommendations(budget.value)
        if (seq !== requestSeq) return
        result.value = data
        // New recommendations for a different budget make ordering valid again
        if (data.budget !== orderedBudget.value) orderedBudget.value = null
        error.value = null
      } catch (err) {
        if (seq !== requestSeq) return
        error.value = t('restocking.loadError') + ': ' + err.message
      } finally {
        if (seq === requestSeq) {
          loading.value = false
          refreshing.value = false
        }
      }
    }

    // Debounce: wait 300 ms after the slider stops moving so dragging doesn't fire a request per step
    const onBudgetInput = () => {
      clearTimeout(debounceTimer)
      debouncePending.value = true
      debounceTimer = setTimeout(() => {
        debouncePending.value = false
        loadRecommendations()
      }, 300)
    }

    // Disabled while the slider readout is ahead of the table (debounce pending or fetch in flight),
    // otherwise the order would be built from stale recommendations; also disabled after a
    // successful order until the budget changes, to prevent duplicate submissions.
    const canPlaceOrder = computed(() =>
      result.value.items.length > 0 &&
      !submitting.value &&
      !debouncePending.value &&
      !refreshing.value &&
      orderedBudget.value !== result.value.budget
    )

    const placeOrder = async () => {
      if (!canPlaceOrder.value) return
      submitting.value = true
      orderError.value = null
      orderConfirmation.value = null
      try {
        // Send only sku + quantity; the server recomputes names, costs and totals itself
        // Use the budget the recommendations were computed for, not a slider value still being debounced
        const order = await api.createRestockOrder({
          budget: result.value.budget,
          items: result.value.items.map(i => ({ sku: i.sku, quantity: i.quantity }))
        })
        orderConfirmation.value = order
        orderedBudget.value = result.value.budget
      } catch (err) {
        orderError.value = err.response?.data?.detail || t('restocking.orderError')
      } finally {
        submitting.value = false
      }
    }

    const formatDateSafe = (dateString) => {
      const date = new Date(dateString)
      if (!dateString || isNaN(date.getTime())) return ''
      return date.toLocaleDateString(currentLocale.value === 'ja' ? 'ja-JP' : 'en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      })
    }

    onMounted(loadRecommendations)
    onBeforeUnmount(() => clearTimeout(debounceTimer))

    return {
      t,
      currentCurrency,
      formatCurrency,
      budget,
      loading,
      refreshing,
      error,
      submitting,
      orderConfirmation,
      orderError,
      result,
      onBudgetInput,
      placeOrder,
      canPlaceOrder,
      formatDateSafe
    }
  }
}
</script>

<style scoped>
.budget-card {
  margin-bottom: var(--grid-gap);
}

.budget-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-bottom: 0.75rem;
}

.budget-label {
  color: var(--muted);
  font-size: 0.875rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.budget-readout {
  font-size: 1.5rem;
  font-weight: 700;
  color: var(--ink);
}

.budget-slider {
  width: 100%;
  accent-color: var(--ink);
}

.header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
}

.refreshing {
  margin-left: 0.75rem;
  font-size: 0.813rem;
  font-weight: 400;
  color: var(--muted);
}

.place-order-btn {
  background: var(--solid-bg);
  color: var(--solid-ink);
  border: none;
  border-radius: 8px;
  padding: 0.5rem 1.25rem;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.2s ease;
}

.place-order-btn:hover:not(:disabled) {
  background: var(--solid-hover);
}

.place-order-btn:disabled {
  background: var(--slate-300);
  cursor: not-allowed;
}

.empty-state {
  padding: 2rem;
  text-align: center;
  color: var(--muted);
}

.banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  padding: 0.875rem 1.25rem;
  border-radius: 10px;
  margin-bottom: 1.5rem;
  font-size: 0.938rem;
}

.banner-success {
  background: var(--c-f0fdf4);
  border: 1px solid var(--c-bbf7d0);
  color: var(--c-166534);
}

.banner-success a {
  color: var(--c-166534);
  font-weight: 600;
}

.banner-error {
  background: var(--c-fef2f2);
  border: 1px solid var(--c-fecaca);
  color: var(--c-991b1b);
}
</style>

---
name: vue-optimizer
description: Analyze the structure of this project's Vue 3 components and suggest optimizations for rendering performance and code reuse. Use when asked to optimize, speed up, refactor, clean up or "DRY up" Vue components or views, to find duplicated logic or helpers that should become composables or utilities, to find unnecessary re-renders or expensive templates, or to review component size and organization in client/src, even if the user doesn't say "optimize".
---

# Vue component optimizer

Produce a prioritized, evidence-backed list of performance and reuse improvements for `client/src`. Analysis first; change code only if the user asks, and delegate any `.vue` edits to the **vue-expert** subagent (project rule).

## 1. Measure

Run the structure report from the project root:

```bash
node .claude/skills/vue-optimizer/scripts/analyze.mjs client/src
```

It prints per-file sizes (template, script, style lines), counts of refs, computed, watchers and API calls, pattern flags (index keys, `v-for` without key, `v-if` with `v-for`, function calls in interpolations, `console.log`, deep watchers, JSON deep clones), identical function bodies across files, and helpers with the same name in several files. Add `--json` for machine-readable output.

The script is heuristic (text matching, no compiler). **Open every file you cite** and confirm the finding before reporting it.

## 2. Inspect

Read the largest views and every file the report flagged. Look for:

**Rendering performance**
- Derived data computed in methods or template expressions instead of `computed()` (re-runs on every render).
- Formatting calls such as `formatCurrency(x)` inside large `v-for` tables: precompute display rows in a `computed` when the table is large.
- `v-if` toggled frequently where `v-show` fits; `v-if` combined with `v-for` on one element.
- Index or missing keys in `v-for` (CLAUDE.md: use `sku`, `month`, etc.).
- Watchers that should be `computed`, `deep: true` on large arrays, watchers that trigger duplicate API calls (the same request fired by several views or on every filter change without need).
- Heavy SVG charts recomputing geometry on unrelated state changes.
- `console.log` in render paths or formatters (for example inside `formatNumber`).
- Large rarely-used components or modals that could be lazy-loaded with `defineAsyncComponent`, and routes that aren't lazy-loaded.

**Code reuse**
- Helpers copied across views (`formatCurrency`, `formatDate`, `getStatusClass` …) → one module in `client/src/utils/`.
- Repeated loading/error/data-fetch boilerplate → a `useAsyncData`-style composable in `client/src/composables/`.
- Repeated filter wiring → reuse the existing filters composable.
- Repeated markup (KPI cards, status badges, card headers, tables) → small presentational components in `client/src/components/`.
- Views over ~100 template lines or ~150 script lines (CLAUDE.md thresholds) → split by responsibility.
- Options API mixed into a Composition API codebase.

## 3. Report

Write the result as:

1. **Summary**: 3-5 lines with the biggest wins.
2. **Findings table**, ordered by impact then effort: `#`, `file:line`, category (Performance or Reuse), problem, suggested change, impact (High/Medium/Low), effort (S/M/L).
3. **Proposed shared modules**: for each new util, composable or component, its name, signature, and the files that would use it.
4. **Quick wins**: changes under 15 minutes each.

Rate impact honestly for this app's scale (a demo with in-memory data, tens to hundreds of rows): say when something only matters at larger data sizes.

## 4. Apply (only when asked)

- Make one category of change at a time and keep diffs reviewable.
- Delegate `.vue` changes to vue-expert; plain `.js` utils and composables can be written directly.
- After changes: `cd client && npm run build` must pass, and check the affected pages in the browser with the Playwright MCP tools at http://localhost:3000 with no new console errors.
- Re-run the analyzer and show the before/after numbers.

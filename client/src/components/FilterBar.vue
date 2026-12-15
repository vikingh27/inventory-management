<template>
  <div class="filters-bar">
    <button
      ref="filtersButton"
      type="button"
      class="filters-button"
      aria-haspopup="dialog"
      :aria-expanded="drawerOpen ? 'true' : 'false'"
      @click="openDrawer"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4 6h16M7 12h10M10 18h4" />
      </svg>
      <span>{{ t('filters.title') }}</span>
      <span v-if="activeChips.length > 0" class="count-badge">{{ activeChips.length }}</span>
    </button>

    <ul v-if="activeChips.length > 0" ref="chipList" role="list" class="chip-list" :aria-label="t('filters.activeFilters')">
      <li v-for="(chip, index) in activeChips" :key="chip.id" class="chip">
        <span class="chip-text">{{ chip.label }}: <strong>{{ chip.valueLabel }}</strong></span>
        <button
          type="button"
          class="chip-remove"
          :aria-label="t('filters.removeFilter', { label: chip.label + ': ' + chip.valueLabel })"
          @click="removeChip(chip, index)"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </li>
    </ul>

    <button
      v-if="hasActiveFilters"
      type="button"
      class="clear-all"
      @click="resetFilters"
    >
      {{ t('filters.clearAll') }}
    </button>
  </div>

  <!-- Teleported to body: the bar is sticky (own stacking context), which would
       otherwise trap the drawer beneath the mobile top bar. -->
  <Teleport to="body">
    <Transition name="filter-drawer">
      <div v-if="drawerOpen" class="drawer-root">
        <div class="drawer-backdrop" @click="closeDrawer"></div>
        <aside class="drawer" role="dialog" aria-modal="true" :aria-label="t('filters.title')">
          <div class="drawer-head">
            <h2 class="drawer-title">{{ t('filters.title') }}</h2>
            <button ref="closeButton" type="button" class="drawer-close" :aria-label="t('filters.closePanel')" @click="closeDrawer">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>

          <div class="drawer-body">
            <div v-for="field in fields" :key="field.id" class="filter-group">
              <label :for="'filter-' + field.id">{{ t(field.labelKey) }}</label>
              <select :id="'filter-' + field.id" v-model="field.model.value" class="filter-select">
                <option v-for="opt in field.options" :key="opt.value" :value="opt.value">
                  {{ t(opt.labelKey) }}
                </option>
              </select>
            </div>
          </div>

          <div class="drawer-foot">
            <button type="button" class="clear-all" :disabled="!hasActiveFilters" @click="resetFilters">
              {{ t('filters.clearAll') }}
            </button>
          </div>
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>

<script>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useRoute } from 'vue-router'
import { useFilters } from '../composables/useFilters'
import { useI18n } from '../composables/useI18n'
import { useScrollLock } from '../composables/useScrollLock'

const ALL = { value: 'all', labelKey: 'filters.all' }

const MONTH_KEYS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december'
]

// Option lists shared by the drawer selects and the chip labels
const PERIOD_OPTIONS = [
  { value: 'all', labelKey: 'filters.allMonths' },
  ...MONTH_KEYS.map((m, i) => ({
    value: `2025-${String(i + 1).padStart(2, '0')}`,
    labelKey: `months.${m}`
  }))
]

const LOCATION_OPTIONS = [
  ALL,
  { value: 'San Francisco', labelKey: 'warehouses.sanFrancisco' },
  { value: 'London', labelKey: 'warehouses.london' },
  { value: 'Tokyo', labelKey: 'warehouses.tokyo' }
]

const CATEGORY_OPTIONS = [
  ALL,
  { value: 'circuit boards', labelKey: 'categories.circuitBoards' },
  { value: 'sensors', labelKey: 'categories.sensors' },
  { value: 'actuators', labelKey: 'categories.actuators' },
  { value: 'controllers', labelKey: 'categories.controllers' },
  { value: 'power supplies', labelKey: 'categories.powerSupplies' }
]

const STATUS_OPTIONS = [
  ALL,
  { value: 'delivered', labelKey: 'status.delivered' },
  { value: 'shipped', labelKey: 'status.shipped' },
  { value: 'processing', labelKey: 'status.processing' },
  { value: 'backordered', labelKey: 'status.backordered' }
]

export default {
  name: 'FilterBar',
  setup() {
    const {
      selectedPeriod,
      selectedLocation,
      selectedCategory,
      selectedStatus,
      hasActiveFilters,
      resetFilters
    } = useFilters()
    const { t } = useI18n()
    const route = useRoute()

    const drawerOpen = ref(false)

    const fields = [
      { id: 'period', labelKey: 'filters.timePeriod', model: selectedPeriod, options: PERIOD_OPTIONS },
      { id: 'location', labelKey: 'filters.location', model: selectedLocation, options: LOCATION_OPTIONS },
      { id: 'category', labelKey: 'filters.category', model: selectedCategory, options: CATEGORY_OPTIONS },
      { id: 'status', labelKey: 'filters.orderStatus', model: selectedStatus, options: STATUS_OPTIONS }
    ]

    // One chip per filter that is not 'all'; labels are recomputed on locale change
    const activeChips = computed(() => {
      return fields
        .filter(field => field.model.value !== 'all')
        .map(field => {
          const opt = field.options.find(o => o.value === field.model.value)
          return {
            id: field.id,
            label: t(field.labelKey),
            valueLabel: opt ? t(opt.labelKey) : String(field.model.value),
            reset: () => { field.model.value = 'all' }
          }
        })
    })

    const filtersButton = ref(null)
    const closeButton = ref(null)
    const chipList = ref(null)
    const { setLocked } = useScrollLock()

    const openDrawer = () => { drawerOpen.value = true }

    // Every close path (Esc, backdrop, close button, route change) lands here,
    // so focus always returns to the opener. Ignored when already closed so a
    // route change on a closed drawer never steals focus.
    const closeDrawer = () => {
      if (!drawerOpen.value) return
      drawerOpen.value = false
      nextTick(() => filtersButton.value && filtersButton.value.focus())
    }

    // Make the page behind the drawer inert (the drawer itself is teleported to
    // body, outside #app) so focus cannot escape, and lock scroll.
    watch(drawerOpen, (open) => {
      const appRoot = document.getElementById('app')
      if (appRoot) appRoot.inert = open
      setLocked(open)
    }, { flush: 'sync' })

    // Separate (pre-flush) watcher: nextTick here resolves after the drawer has
    // rendered, whereas inside the sync watcher it would run before it exists.
    watch(drawerOpen, (open) => {
      if (open) nextTick(() => closeButton.value && closeButton.value.focus())
    })

    onBeforeUnmount(() => {
      const appRoot = document.getElementById('app')
      if (appRoot) appRoot.inert = false
    })

    // After removing a chip, focus the chip that took its place (or the previous
    // one if it was last); with none left, fall back to the Filters button.
    const removeChip = (chip, index) => {
      chip.reset()
      nextTick(() => {
        const buttons = chipList.value ? chipList.value.querySelectorAll('.chip-remove') : []
        if (buttons.length > 0) {
          buttons[Math.min(index, buttons.length - 1)].focus()
        } else if (filtersButton.value) {
          filtersButton.value.focus()
        }
      })
    }

    const onKeydown = (event) => {
      if (event.key === 'Escape' && drawerOpen.value) closeDrawer()
    }

    onMounted(() => window.addEventListener('keydown', onKeydown))
    onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

    // Close when navigating to another page
    watch(() => route.fullPath, closeDrawer)

    return {
      t,
      drawerOpen,
      filtersButton,
      closeButton,
      chipList,
      removeChip,
      fields,
      activeChips,
      hasActiveFilters,
      resetFilters,
      openDrawer,
      closeDrawer
    }
  }
}
</script>

<style scoped>
.filters-bar {
  /* The offset is the height of whatever sticky chrome sits above this bar in the
     content column: the slim mobile top bar (--topbar-h, set on .app) or nothing on
     desktop. The old fixed 70px belonged to the removed top header and would leave a gap. */
  position: sticky;
  top: var(--topbar-h, 0px);
  z-index: 90;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-3);
  padding: var(--space-4) var(--page-gutter);
  background: var(--canvas);
  border-bottom: 1px solid var(--border);
}

.filters-button {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  height: 40px;
  padding: 0 var(--space-4);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 999px;
  color: var(--ink);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.filters-button:hover {
  background: var(--surface-muted);
  border-color: var(--slate-300);
}

.count-badge {
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--accent-ink);
  color: #ffffff;
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 20px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.chip-list {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  list-style: none;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  height: 32px;
  padding: 0 var(--space-1) 0 var(--space-3);
  background: var(--accent-soft);
  border: 1px solid var(--accent-border);
  border-radius: 999px;
  font-size: 0.8125rem;
  color: var(--ink);
}

.chip-text strong {
  font-weight: 600;
}

.chip-remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  background: transparent;
  border: none;
  border-radius: 999px;
  color: var(--muted);
  cursor: pointer;
}

.chip-remove:hover {
  background: rgba(13, 148, 136, 0.15);
  color: var(--ink);
}

.clear-all {
  background: none;
  border: none;
  padding: var(--space-1) var(--space-2);
  color: var(--accent-ink);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
}

.clear-all:hover:not(:disabled) {
  text-decoration: underline;
}

.clear-all:disabled {
  color: var(--muted);
  opacity: 0.5;
  cursor: not-allowed;
}

.filters-button:focus-visible,
.chip-remove:focus-visible,
.clear-all:focus-visible,
.drawer-close:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

/* Drawer */
.drawer-root {
  position: fixed;
  inset: 0;
  z-index: 300;
}

.drawer-backdrop {
  position: absolute;
  inset: 0;
  background: rgba(15, 23, 42, 0.35);
}

.drawer {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: min(400px, 100vw);
  display: flex;
  flex-direction: column;
  background: var(--surface);
  box-shadow: -8px 0 32px rgba(15, 23, 42, 0.12);
}

.drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-5) var(--space-6);
  border-bottom: 1px solid var(--border);
}

.drawer-title {
  font-size: 1.125rem;
  font-weight: 600;
  color: var(--ink);
}

.drawer-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  background: transparent;
  border: none;
  border-radius: 999px;
  color: var(--muted);
  cursor: pointer;
}

.drawer-close:hover {
  background: var(--border-soft);
  color: var(--ink);
}

.drawer-body {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  padding: var(--space-6);
}

.filter-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.filter-group label {
  font-size: 0.8125rem;
  font-weight: 500;
  color: var(--muted);
}

.filter-select {
  height: 44px;
  padding: 0 var(--space-3);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  color: var(--ink);
  font: inherit;
  font-size: 0.9375rem;
  cursor: pointer;
}

.filter-select:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.drawer-foot {
  padding: var(--space-4) var(--space-6);
  border-top: 1px solid var(--border);
}

.filter-drawer-enter-active,
.filter-drawer-leave-active {
  /* Matches the nested 0.25s slide so the drawer is not removed mid-animation */
  transition: opacity 0.25s ease;
}

.filter-drawer-enter-active .drawer,
.filter-drawer-leave-active .drawer {
  transition: transform 0.25s ease;
}

.filter-drawer-enter-from,
.filter-drawer-leave-to {
  opacity: 0;
}

.filter-drawer-enter-from .drawer,
.filter-drawer-leave-to .drawer {
  transform: translateX(100%);
}

@media (max-width: 900px) {
  .filters-bar {
    padding: var(--space-3) var(--space-4);
  }
}
</style>

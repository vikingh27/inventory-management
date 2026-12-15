<template>
  <aside
    id="app-sidebar"
    class="sidebar"
    :class="{ 'is-open': open, 'is-collapsed': collapsed }"
    :role="open ? 'dialog' : null"
    :aria-modal="open ? 'true' : null"
    :aria-label="open ? t('nav.primaryNavigation') : null"
  >
    <div class="sidebar-head">
      <span class="logo-mark" aria-hidden="true">{{ logoInitial }}</span>
      <div class="logo">
        <h1 class="logo-name">{{ t('nav.companyName') }}</h1>
        <span class="logo-subtitle">{{ t('nav.subtitle') }}</span>
      </div>
      <!-- Only visible in the mobile drawer -->
      <button
        ref="closeButton"
        type="button"
        class="sidebar-close"
        :aria-label="t('nav.closeMenu')"
        @click="$emit('close')"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>

    <!-- Only this region scrolls; the footer stays pinned and its menus are not clipped -->
    <nav class="sidebar-nav" :aria-label="t('nav.primaryNavigation')" @scroll="hideTip">
      <div v-for="group in groups" :key="group.key" class="nav-group">
        <div class="nav-group-label">{{ t(group.labelKey) }}</div>
        <router-link
          v-for="item in group.items"
          :key="item.to"
          :to="item.to"
          class="nav-item"
          :class="{ active: isActive(item.to) }"
          @click="$emit('close')"
          @mouseenter="showTip($event, t(item.labelKey))"
          @mouseleave="hideTip"
          @focus="showTip($event, t(item.labelKey))"
          @blur="hideTip"
        >
          <svg class="nav-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path v-for="d in item.icon" :key="d" :d="d" />
          </svg>
          <span class="nav-label">{{ t(item.labelKey) }}</span>
        </router-link>
      </div>
    </nav>

    <!-- Desktop only; the mobile drawer is always expanded -->
    <button
      type="button"
      class="collapse-toggle"
      :aria-expanded="collapsed ? 'false' : 'true'"
      :title="collapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')"
      @click="toggleCollapsed"
    >
      <svg class="toggle-chevron" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M15 6l-6 6 6 6" />
      </svg>
      <!-- Constant name + aria-expanded conveys state; avoids a label that flips AND an expanded flag -->
      <span class="toggle-label">{{ t('nav.toggleSidebar') }}</span>
    </button>

    <!-- Rail tooltip: position:fixed so the nav's scroll container cannot clip it. Decorative
         (the link's own text is its accessible name), hence aria-hidden. -->
    <div v-if="tip" class="rail-tooltip" aria-hidden="true" :style="{ left: tip.left + 'px', top: tip.top + 'px' }">{{ tip.label }}</div>

    <div class="sidebar-footer">
      <!-- The mobile drawer is always expanded, so never compact there even though
           `collapsed` is true below 1280px -->
      <!-- Constant accessible name + aria-pressed conveys state (same pattern as the collapse
           toggle); the title tooltip names the action. Label is visually hidden when collapsed. -->
      <button
        type="button"
        class="theme-toggle"
        :aria-pressed="isDark ? 'true' : 'false'"
        :aria-label="t('nav.theme')"
        :title="isDark ? t('nav.switchToLight') : t('nav.switchToDark')"
        @click="toggleTheme"
      >
        <svg v-if="isDark" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z" />
        </svg>
        <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
        <span class="theme-label">{{ t('nav.theme') }}</span>
        <span class="theme-switch" aria-hidden="true"><span class="theme-knob"></span></span>
      </button>
      <LanguageSwitcher placement="up" :compact="collapsed && !isMobile" />
      <ProfileMenu
        placement="up"
        :compact="collapsed && !isMobile"
        @show-profile-details="$emit('show-profile-details')"
        @show-tasks="$emit('show-tasks')"
      />
    </div>
  </aside>
</template>

<script>
import { useRoute } from 'vue-router'
import { computed, ref, watch, nextTick } from 'vue'
import { useI18n } from '../composables/useI18n'
import { useSidebar } from '../composables/useSidebar'
import { useTheme } from '../composables/useTheme'
import LanguageSwitcher from './LanguageSwitcher.vue'
import ProfileMenu from './ProfileMenu.vue'

// Icon geometry: each entry is a list of SVG path strings on a 24x24 grid,
// drawn with stroke="currentColor" so they follow the item's ink colour.
const NAV_GROUPS = [
  {
    key: 'operations',
    labelKey: 'nav.groups.operations',
    items: [
      {
        to: '/',
        labelKey: 'nav.overview',
        icon: ['M4 4h6v7H4z', 'M14 4h6v4h-6z', 'M14 12h6v8h-6z', 'M4 15h6v5H4z']
      },
      {
        to: '/inventory',
        labelKey: 'nav.inventory',
        icon: ['M21 8l-9-5-9 5v8l9 5 9-5z', 'M3.3 7.6L12 12.5l8.7-4.9', 'M12 22v-9.5']
      },
      {
        to: '/orders',
        labelKey: 'nav.orders',
        icon: ['M9 3h6a1 1 0 011 1v2H8V4a1 1 0 011-1z', 'M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h12a2 2 0 002-2V7a2 2 0 00-2-2h-2', 'M8 12h8', 'M8 16h5']
      },
      {
        to: '/restocking',
        labelKey: 'nav.restocking',
        icon: ['M20 11a8 8 0 00-14.9-3', 'M4 4v4h4', 'M4 13a8 8 0 0014.9 3', 'M20 20v-4h-4']
      }
    ]
  },
  {
    key: 'planning',
    labelKey: 'nav.groups.planningFinance',
    items: [
      {
        to: '/demand',
        labelKey: 'nav.demandForecast',
        icon: ['M3 17l6-6 4 4 8-8', 'M15 7h6v6']
      },
      {
        to: '/spending',
        labelKey: 'nav.finance',
        icon: ['M12 3a9 9 0 100 18 9 9 0 000-18z', 'M12 7v10', 'M15 9.5c0-1-1.3-1.8-3-1.8s-3 .8-3 1.8 1.3 1.6 3 2.2 3 1.2 3 2.2-1.3 1.9-3 1.9-3-.9-3-1.9']
      },
      {
        to: '/reports',
        labelKey: 'nav.reports',
        icon: ['M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z', 'M14 3v5h5', 'M9 13h6', 'M9 17h6']
      }
    ]
  }
]

export default {
  name: 'AppSidebar',
  components: { LanguageSwitcher, ProfileMenu },
  props: {
    // Mobile drawer state; ignored on desktop where the sidebar is always visible
    open: {
      type: Boolean,
      default: false
    }
  },
  emits: ['close', 'show-profile-details', 'show-tasks'],
  setup(props) {
    const { t } = useI18n()
    const route = useRoute()
    const { collapsed, isMobile, toggleCollapsed } = useSidebar()
    const { isDark, toggleTheme } = useTheme()

    // Custom tooltip for the icon-only rail (native title is NOT set on nav items, so
    // there is never a double tooltip). Placed from the item's viewport rect.
    const tip = ref(null)
    const showTip = (event, label) => {
      if (!collapsed.value || isMobile.value) return
      const rect = event.currentTarget.getBoundingClientRect()
      tip.value = { label, left: rect.right + 12, top: rect.top + rect.height / 2 }
    }
    const hideTip = () => { tip.value = null }
    // Tooltip must not outlive the state it describes
    watch([collapsed, isMobile], hideTip)
    // router-link already sets aria-current="page" on the exact-active link
    const closeButton = ref(null)

    // On open, move focus into the drawer (its close button is the first focusable)
    watch(() => props.open, (isOpen) => {
      if (isOpen) nextTick(() => closeButton.value && closeButton.value.focus())
    })

    const logoInitial = computed(() => t('nav.companyName').charAt(0))

    const isActive = (to) => route.path === to

    return {
      t,
      collapsed,
      isMobile,
      isDark,
      toggleTheme,
      tip,
      showTip,
      hideTip,
      closeButton,
      toggleCollapsed,
      logoInitial,
      groups: NAV_GROUPS,
      isActive
    }
  }
}
</script>

<style scoped>
.sidebar {
  position: sticky;
  top: 0;
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--sidebar-bg);
  color: var(--sidebar-ink);
  padding: var(--space-6) var(--space-4) var(--space-4);
  /* Above the sticky filter bar (z 90) so rail tooltips and footer menus are not covered */
  z-index: 95;
}

.sidebar-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  padding: 0 var(--space-3) var(--space-6);
}

.logo {
  min-width: 0;
}

.logo-name {
  font-size: 1.125rem;
  font-weight: 600;
  line-height: 1.3;
  color: var(--ink);
  letter-spacing: -0.01em;
}

.logo-subtitle {
  display: block;
  margin-top: var(--space-1);
  font-size: 0.8125rem;
  color: var(--sidebar-muted);
}

.sidebar-close {
  display: none;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  background: transparent;
  border: none;
  border-radius: 999px;
  color: var(--sidebar-ink);
  cursor: pointer;
}

.sidebar-close:hover {
  background: var(--nav-active-bg);
}

.sidebar-nav {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.nav-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.nav-group-label {
  padding: 0 var(--space-3) var(--space-2);
  font-size: 0.8125rem;
  font-weight: 500;
  color: var(--sidebar-muted);
}

.nav-item {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: 44px;
  padding: 0 var(--space-3);
  border-radius: 999px;
  color: var(--sidebar-ink);
  text-decoration: none;
  font-size: 0.9375rem;
  font-weight: 500;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.nav-item:hover {
  background: var(--hover-bg);
}

.nav-item:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.nav-item.active {
  background: var(--nav-active-bg);
  color: var(--nav-active-ink);
  box-shadow: var(--nav-active-shadow);
}

.nav-icon {
  flex-shrink: 0;
}

/* min-width: 0 lets long (Japanese) labels truncate instead of widening the pill */
.nav-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sidebar-footer {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding-top: var(--space-4);
  margin-top: var(--space-4);
  border-top: 1px solid var(--border);
}


.theme-toggle {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  padding: 0.5rem 0.875rem;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  color: var(--ink-2);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
}

.theme-toggle:hover {
  background: var(--surface-muted);
}

.theme-toggle:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.theme-toggle svg {
  flex-shrink: 0;
  color: var(--muted);
}

.theme-label {
  flex: 1;
  text-align: left;
}

/* Small switch graphic; state is conveyed by aria-pressed, this is decorative */
.theme-switch {
  position: relative;
  width: 32px;
  height: 18px;
  flex-shrink: 0;
  border-radius: 999px;
  background: var(--slate-300);
  transition: background-color 0.2s ease;
}

.theme-knob {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #ffffff;
  transition: transform 0.2s ease;
}

.theme-toggle[aria-pressed="true"] .theme-switch {
  background: var(--accent);
}

.theme-toggle[aria-pressed="true"] .theme-knob {
  transform: translateX(14px);
}

@media (prefers-reduced-motion: reduce) {
  .theme-switch,
  .theme-knob {
    transition: none;
  }
}

.logo-mark {
  display: none;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: var(--radius);
  background: var(--accent);
  color: #ffffff;
  font-weight: 600;
}

.collapse-toggle {
  display: none;
  align-items: center;
  gap: var(--space-3);
  min-height: 44px;
  margin-top: var(--space-3);
  padding: 0 var(--space-3);
  background: transparent;
  border: none;
  border-radius: 999px;
  color: var(--sidebar-muted);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
}

.collapse-toggle:hover {
  background: var(--hover-bg);
  color: var(--sidebar-ink);
}

.collapse-toggle:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.toggle-chevron {
  flex-shrink: 0;
  transition: transform 0.2s ease;
}

/* Fixed tooltip next to a rail item (positioned inline from getBoundingClientRect) */
.rail-tooltip {
  position: fixed;
  transform: translateY(-50%);
  padding: var(--space-1) var(--space-3);
  border-radius: 8px;
  background: var(--ink);
  color: var(--solid-ink);
  font-size: 0.8125rem;
  font-weight: 500;
  white-space: nowrap;
  pointer-events: none;
  z-index: 300;
}

@media (prefers-reduced-motion: reduce) {
  .toggle-chevron,
  .rail-tooltip {
    transition: none;
  }
}

/* Icon-only rail, desktop only. The mobile drawer never collapses. */
@media not all and (max-width: 900px) {
  .collapse-toggle {
    display: flex;
  }

  /* Side padding leaves room for the 2px focus ring + offset inside the scrolling nav */
  .sidebar.is-collapsed {
    padding-left: var(--space-2);
    padding-right: var(--space-2);
  }

  .is-collapsed .sidebar-head {
    justify-content: center;
    padding-left: 0;
    padding-right: 0;
  }

  .is-collapsed .logo-mark {
    display: inline-flex;
  }

  /* Visually hidden, not display:none, so screen readers keep the text */
  .is-collapsed .logo,
  .is-collapsed .toggle-label,
  .is-collapsed .nav-label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }

  /* Stays scrollable on short viewports; tooltips are position:fixed so they are not clipped */
  .is-collapsed .sidebar-nav {
    /* vertical room so the scroll container does not clip the focus ring on first/last item */
    padding: var(--space-1) 0;
    align-items: center;
    gap: var(--space-3);
  }

  .is-collapsed .nav-group {
    align-items: center;
    width: 100%;
  }

  /* Group headings become thin dividers */
  .is-collapsed .nav-group-label {
    width: 32px;
    height: 1px;
    padding: 0;
    margin: var(--space-1) 0 var(--space-2);
    overflow: hidden;
    font-size: 0;
    background: var(--border);
  }

  .is-collapsed .nav-group:first-child .nav-group-label {
    display: none;
  }

  .is-collapsed .nav-item {
    position: relative;
    justify-content: center;
    width: 44px;
    padding: 0;
    border-radius: var(--radius);
  }

  .is-collapsed .collapse-toggle {
    justify-content: center;
    width: 44px;
    padding: 0;
    align-self: center;
  }

  .is-collapsed .toggle-chevron {
    transform: rotate(180deg);
  }

  .is-collapsed .sidebar-footer {
    align-items: center;
  }

  /* Collapsed: icon-only square; label stays for screen readers, switch graphic hidden */
  .is-collapsed .theme-toggle {
    width: auto;
    justify-content: center;
    padding: var(--space-2);
  }

  .is-collapsed .theme-label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }

  .is-collapsed .theme-switch {
    display: none;
  }
}

@media (max-width: 900px) {
  /* Off-canvas drawer. visibility keeps the hidden links out of the tab order. */
  .sidebar {
    position: fixed;
    top: 0;
    left: 0;
    height: 100dvh;
    width: min(var(--sidebar-w), 86vw);
    z-index: 200;
    transform: translateX(-100%);
    visibility: hidden;
    transition: transform 0.25s ease, visibility 0s linear 0.25s;
    box-shadow: none;
  }

  .sidebar.is-open {
    transform: translateX(0);
    visibility: visible;
    transition: transform 0.25s ease, visibility 0s;
    box-shadow: 0 8px 32px rgba(15, 23, 42, 0.18);
  }

  .sidebar-close {
    display: inline-flex;
  }
}
</style>

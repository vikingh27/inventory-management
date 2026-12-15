<template>
  <div class="app" :class="{ 'is-collapsed': sidebarCollapsed }">
    <AppSidebar
      :open="menuOpen"
      @close="closeMenu"
      @show-profile-details="openProfileDetails"
      @show-tasks="openTasks"
    />
    <div v-if="menuOpen" class="sidebar-backdrop" @click="closeMenu"></div>

    <!-- inert while the mobile drawer is open so focus cannot leave it -->
    <div class="app-content" :inert="menuOpen ? '' : null">
      <!-- Slim top bar, mobile only -->
      <header class="mobile-topbar">
        <span class="mobile-logo">{{ t('nav.companyName') }}</span>
        <button
          ref="menuButton"
          type="button"
          class="menu-button"
          :aria-label="t('nav.openMenu')"
          :aria-expanded="menuOpen ? 'true' : 'false'"
          aria-controls="app-sidebar"
          @click="menuOpen = !menuOpen"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
      </header>
      <FilterBar />
      <main class="main-content">
        <router-view />
      </main>
    </div>

    <ProfileDetailsModal
      :is-open="showProfileDetails"
      @close="showProfileDetails = false"
    />

    <TasksModal
      :is-open="showTasks"
      :tasks="tasks"
      @close="showTasks = false"
      @add-task="addTask"
      @delete-task="deleteTask"
      @toggle-task="toggleTask"
    />
  </div>
</template>

<script>
import { ref, onMounted, onBeforeUnmount, computed, watch, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { api } from './api'
import { useAuth } from './composables/useAuth'
import { useI18n } from './composables/useI18n'
import { useSidebar } from './composables/useSidebar'
import { useScrollLock } from './composables/useScrollLock'
import FilterBar from './components/FilterBar.vue'
import AppSidebar from './components/AppSidebar.vue'
import ProfileDetailsModal from './components/ProfileDetailsModal.vue'
import TasksModal from './components/TasksModal.vue'

export default {
  name: 'App',
  components: {
    FilterBar,
    AppSidebar,
    ProfileDetailsModal,
    TasksModal
  },
  setup() {
    const { currentUser } = useAuth()
    const { t } = useI18n()
    const { collapsed: sidebarCollapsed, isMobile } = useSidebar()
    const showProfileDetails = ref(false)
    const showTasks = ref(false)
    const route = useRoute()

    // Mobile off-canvas sidebar state
    const menuOpen = ref(false)
    const menuButton = ref(null)
    const { setLocked } = useScrollLock()

    // Every close path (Esc, backdrop, close button, nav-link click, route change,
    // opening a modal) goes through here. Focus returns to the opener only if the
    // drawer was actually open, so desktop route changes never steal focus.
    const closeMenu = () => {
      if (!menuOpen.value) return
      menuOpen.value = false
      nextTick(() => menuButton.value && menuButton.value.focus())
    }

    // Scroll lock is shared with the filter drawer via a counter
    watch(menuOpen, (open) => setLocked(open))
    watch(() => route.fullPath, closeMenu)

    // Esc closes the topmost layer: modal first, then the mobile drawer. Events already
    // handled (defaultPrevented, e.g. a footer menu consuming Esc) are ignored.
    const onKeydown = (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (showTasks.value) showTasks.value = false
      else if (showProfileDetails.value) showProfileDetails.value = false
      else if (menuOpen.value) closeMenu()
    }

    // Modal isolation. The modals are teleported to <body>, outside #app, so marking
    // #app inert keeps focus in the modal. flush:'sync' so inert is cleared BEFORE focus
    // is restored to an element inside #app.
    const modalOpen = computed(() => showTasks.value || showProfileDetails.value)
    watch(modalOpen, (open) => {
      const appRoot = document.getElementById('app')
      if (appRoot) appRoot.toggleAttribute('inert', open)
      setLocked(open)
    }, { flush: 'sync' })

    // Focus handling is a separate normal-flush watcher: nextTick inside a sync watcher
    // would resolve before the teleported modal has rendered.
    watch(modalOpen, (open) => {
      nextTick(() => {
        if (open) {
          const btn = document.querySelector('.modal-overlay .close-button')
          if (btn) btn.focus()
          return
        }
        // Opener: the profile trigger on desktop; on mobile the drawer is closed (and its
        // footer hidden), so the hamburger button is the only sensible target.
        const target = isMobile.value ? menuButton.value : document.querySelector('.profile-button')
        if (target) target.focus()
      })
    })

    // If the viewport grows past the mobile breakpoint, the drawer no longer applies.
    // Same single breakpoint as the CSS (max-width: 900px) so no width falls between.
    const mobileQuery = window.matchMedia('(max-width: 900px)')
    const onBreakpoint = (event) => {
      if (!event.matches) menuOpen.value = false
    }

    // A modal opened from the sidebar menu must not sit over an open drawer
    const openProfileDetails = () => {
      closeMenu()
      showProfileDetails.value = true
    }
    const openTasks = () => {
      closeMenu()
      showTasks.value = true
    }

    onMounted(() => {
      window.addEventListener('keydown', onKeydown)
      mobileQuery.addEventListener('change', onBreakpoint)
    })
    onBeforeUnmount(() => {
      window.removeEventListener('keydown', onKeydown)
      mobileQuery.removeEventListener('change', onBreakpoint)
    })
    const apiTasks = ref([])

    // Merge mock tasks from currentUser with API tasks
    const tasks = computed(() => {
      return [...currentUser.value.tasks, ...apiTasks.value]
    })

    const loadTasks = async () => {
      try {
        apiTasks.value = await api.getTasks()
      } catch (err) {
        console.error('Failed to load tasks:', err)
      }
    }

    const addTask = async (taskData) => {
      try {
        const newTask = await api.createTask(taskData)
        // Add new task to the beginning of the array
        apiTasks.value.unshift(newTask)
      } catch (err) {
        console.error('Failed to add task:', err)
      }
    }

    const deleteTask = async (taskId) => {
      try {
        // Check if it's a mock task (from currentUser)
        const isMockTask = currentUser.value.tasks.some(t => t.id === taskId)

        if (isMockTask) {
          // Remove from mock tasks
          const index = currentUser.value.tasks.findIndex(t => t.id === taskId)
          if (index !== -1) {
            currentUser.value.tasks.splice(index, 1)
          }
        } else {
          // Remove from API tasks
          await api.deleteTask(taskId)
          apiTasks.value = apiTasks.value.filter(t => t.id !== taskId)
        }
      } catch (err) {
        console.error('Failed to delete task:', err)
      }
    }

    const toggleTask = async (taskId) => {
      try {
        // Check if it's a mock task (from currentUser)
        const mockTask = currentUser.value.tasks.find(t => t.id === taskId)

        if (mockTask) {
          // Toggle mock task status
          mockTask.status = mockTask.status === 'pending' ? 'completed' : 'pending'
        } else {
          // Toggle API task
          const updatedTask = await api.toggleTask(taskId)
          const index = apiTasks.value.findIndex(t => t.id === taskId)
          if (index !== -1) {
            apiTasks.value[index] = updatedTask
          }
        }
      } catch (err) {
        console.error('Failed to toggle task:', err)
      }
    }

    onMounted(loadTasks)

    return {
      t,
      menuOpen,
      sidebarCollapsed,
      menuButton,
      closeMenu,
      openProfileDetails,
      openTasks,
      showProfileDetails,
      showTasks,
      tasks,
      addTask,
      deleteTask,
      toggleTask
    }
  }
}
</script>

<style>
/* Design tokens, option C "Tinted panel". Use these everywhere; do not hardcode. */
:root {
  /* Sidebar */
  --sidebar-bg: #f1f5f9;
  --sidebar-ink: #334155;
  --sidebar-muted: #475569;
  --sidebar-w: 260px;
  --sidebar-w-collapsed: 72px;
  --nav-active-bg: #ffffff;
  --nav-active-ink: #0f766e;
  --nav-active-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);

  /* Colour */
  --accent: #0d9488;       /* non-text accents (borders, focus rings, avatar) */
  --accent-ink: #0f766e;   /* accent for text and filled badges with white text (AA contrast) */
  --accent-soft: #f0fdfa;   /* light teal tint for chips and selected rows */
  --accent-border: #99f6e4;
  --canvas: #ffffff;
  --surface: #ffffff;
  --surface-muted: #f8fafc; /* table header rows */
  --border: #e2e8f0;
  --border-soft: #f1f5f9;   /* hairline row dividers */
  --ink: #0f172a;
  --ink-2: #334155;
  --muted: #64748b;

  /* Neutral slate scale used by components (swapped in dark mode) */
  --slate-800: #1e293b;
  --slate-600: #475569;
  --slate-400: #94a3b8;
  --slate-300: #cbd5e1;
  --hover-bg: rgba(255, 255, 255, 0.6);
  /* "Solid" controls (primary buttons, tooltips): dark-on-light in light mode, inverted in dark */
  --solid-bg: #0f172a;
  --solid-hover: #1e293b;
  --solid-ink: #ffffff;
  --c-fef2f2: #fef2f2;
  --c-fee2e2: #fee2e2;
  --c-fecaca: #fecaca;
  --c-d1fae5: #d1fae5;
  --c-a7f3d0: #a7f3d0;
  --c-f0fdf4: #f0fdf4;
  --c-bbf7d0: #bbf7d0;
  --c-86efac: #86efac;
  --c-dbeafe: #dbeafe;
  --c-eff6ff: #eff6ff;
  --c-bfdbfe: #bfdbfe;
  --c-93c5fd: #93c5fd;
  --c-e0e7ff: #e0e7ff;
  --c-f5f3ff: #f5f3ff;
  --c-c4b5fd: #c4b5fd;
  --c-fffbeb: #fffbeb;
  --c-fed7aa: #fed7aa;
  --c-fcd34d: #fcd34d;
  --c-f0fdfa: #f0fdfa;
  --c-99f6e4: #99f6e4;
  --c-991b1b: #991b1b;
  --c-92400e: #92400e;
  --c-065f46: #065f46;
  --c-1e40af: #1e40af;
  --c-166534: #166534;
  --c-3730a3: #3730a3;
  --t-2563eb: #2563eb;
  --t-dc2626: #dc2626;
  --t-059669: #059669;
  --t-d97706: #d97706;
  --t-16a34a: #16a34a;
  --t-ea580c: #ea580c;
  --t-0f766e: #0f766e;

  --radius: 12px;

  /* Spacing scale (4px steps) */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-7: 32px;
  --space-8: 40px;

  /* Spacious density */
  --page-gutter: var(--space-8);
  --card-pad: 28px;
  --grid-gap: var(--space-6);
  --row-h: 56px;
}

/* Dark theme. Applied via <html data-theme="dark"> (see useTheme + the inline script in index.html).
   Neutrals invert the slate scale; pale status tints become translucent hues so they sit on dark
   surfaces; saturated status colors (green/blue/yellow/red) stay as-is for charts and bars, while
   their text variants (--t-*) are lightened to keep AA contrast. */
:root[data-theme="dark"] {
  color-scheme: dark;
  --sidebar-bg: #0b1220;
  --sidebar-ink: #cbd5e1;
  --sidebar-muted: #94a3b8;
  --nav-active-bg: #1e293b;
  --nav-active-ink: #5eead4;
  --nav-active-shadow: 0 1px 2px rgba(0, 0, 0, 0.4);
  --accent: #14b8a6;
  --accent-ink: #2dd4bf;
  --accent-soft: rgba(20, 184, 166, 0.14);
  --accent-border: rgba(20, 184, 166, 0.4);
  --canvas: #0f172a;
  --surface: #1e293b;
  --surface-muted: #19243a;
  --border: #334155;
  --border-soft: #283548;
  --ink: #f1f5f9;
  --ink-2: #cbd5e1;
  --muted: #94a3b8;
  --slate-800: #e2e8f0;
  --slate-600: #94a3b8;
  --slate-400: #64748b;
  --slate-300: #475569;
  --hover-bg: rgba(255, 255, 255, 0.07);
  --solid-bg: #e2e8f0;
  --solid-hover: #f1f5f9;
  --solid-ink: #0f172a;
  --c-fef2f2: rgba(239,68,68,.12);
  --c-fee2e2: rgba(239,68,68,.18);
  --c-fecaca: rgba(239,68,68,.28);
  --c-d1fae5: rgba(16,185,129,.18);
  --c-a7f3d0: rgba(16,185,129,.35);
  --c-f0fdf4: rgba(34,197,94,.12);
  --c-bbf7d0: rgba(34,197,94,.35);
  --c-86efac: rgba(34,197,94,.45);
  --c-dbeafe: rgba(59,130,246,.22);
  --c-eff6ff: rgba(59,130,246,.12);
  --c-bfdbfe: rgba(59,130,246,.35);
  --c-93c5fd: rgba(59,130,246,.5);
  --c-e0e7ff: rgba(99,102,241,.22);
  --c-f5f3ff: rgba(139,92,246,.14);
  --c-c4b5fd: rgba(139,92,246,.4);
  --c-fffbeb: rgba(245,158,11,.12);
  --c-fed7aa: rgba(249,115,22,.28);
  --c-fcd34d: rgba(245,158,11,.45);
  --c-f0fdfa: rgba(20,184,166,.14);
  --c-99f6e4: rgba(20,184,166,.4);
  --c-991b1b: #fca5a5;
  --c-92400e: #fcd34d;
  --c-065f46: #6ee7b7;
  --c-1e40af: #93c5fd;
  --c-166534: #86efac;
  --c-3730a3: #a5b4fc;
  --t-2563eb: #60a5fa;
  --t-dc2626: #f87171;
  --t-059669: #34d399;
  --t-d97706: #fbbf24;
  --t-16a34a: #4ade80;
  --t-ea580c: #fb923c;
  --t-0f766e: #2dd4bf;
}

/* Native form controls (sliders, scrollbars) follow the active theme */
input[type="range"] {
  accent-color: var(--accent);
}

* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

body {
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
  background: var(--canvas);
  color: var(--ink-2);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

/* Shell: sidebar + content column. --topbar-h is the height of the sticky mobile
   top bar (0 on desktop); the filter bar uses it as its sticky offset. */
.app {
  --topbar-h: 0px;
  display: grid;
  grid-template-columns: var(--sidebar-w) minmax(0, 1fr);
  min-height: 100vh;
  /* Content column reflows as --sidebar-w changes between expanded and rail widths */
  transition: grid-template-columns 0.2s ease;
}

/* Icon-only rail. Desktop only: the mobile drawer always shows the full sidebar. */
@media not all and (max-width: 900px) {
  .app.is-collapsed {
    --sidebar-w: var(--sidebar-w-collapsed);
  }
}

@media (prefers-reduced-motion: reduce) {
  .app {
    transition: none;
  }
}

.app-content {
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.mobile-topbar,
.sidebar-backdrop {
  display: none;
}

.main-content {
  flex: 1;
  width: 100%;
  max-width: 1440px;
  padding: var(--space-7) var(--page-gutter) var(--space-8);
}

@media (max-width: 900px) {
  .app {
    --topbar-h: 56px;
    grid-template-columns: minmax(0, 1fr);
    --page-gutter: var(--space-4);
    --card-pad: var(--space-5);
    --grid-gap: var(--space-4);
  }

  .mobile-topbar {
    position: sticky;
    top: 0;
    z-index: 100;
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: var(--topbar-h);
    padding: 0 var(--space-4);
    background: var(--sidebar-bg);
    border-bottom: 1px solid var(--border);
  }

  .mobile-logo {
    font-size: 1rem;
    font-weight: 600;
    color: var(--ink);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .menu-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    background: var(--nav-active-bg);
    border: 1px solid var(--border);
    border-radius: 999px;
    color: var(--sidebar-ink);
    cursor: pointer;
  }

  .sidebar-backdrop {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 150;
    background: rgba(15, 23, 42, 0.4);
  }

  .main-content {
    padding-top: var(--space-5);
    padding-bottom: var(--space-6);
  }
}

/* Page header */
.page-header {
  margin-bottom: var(--space-6);
}

.page-header h2 {
  font-size: 1.75rem;
  line-height: 1.25;
  font-weight: 600;
  color: var(--ink);
  letter-spacing: -0.02em;
}

.page-header p {
  margin-top: var(--space-1);
  color: var(--muted);
  font-size: 0.9375rem;
}

/* Stat cards */
.stats-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: var(--grid-gap);
  margin-bottom: var(--grid-gap);
}

.stat-card {
  background: var(--surface);
  padding: var(--card-pad);
  border-radius: var(--radius);
  border: 1px solid var(--border);
}

.stat-label {
  color: var(--muted);
  font-size: 0.8125rem;
  font-weight: 500;
  margin-bottom: var(--space-2);
}

.stat-value {
  font-size: 2rem;
  font-weight: 600;
  line-height: 1.2;
  color: var(--ink);
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}

.stat-card.warning .stat-value {
  color: var(--t-ea580c);
}

.stat-card.success .stat-value {
  color: var(--t-059669);
}

.stat-card.danger .stat-value {
  color: var(--t-dc2626);
}

.stat-card.info .stat-value {
  color: var(--t-2563eb);
}

/* Cards */
.card {
  background: var(--surface);
  border-radius: var(--radius);
  padding: var(--card-pad);
  border: 1px solid var(--border);
  margin-bottom: var(--grid-gap);
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-4);
  margin-bottom: var(--space-5);
  padding-bottom: var(--space-4);
  border-bottom: 1px solid var(--border);
}

.card-title {
  font-size: 1.125rem;
  font-weight: 600;
  color: var(--ink);
  letter-spacing: -0.01em;
}

/* Tables: ~56px rows, muted header, hairline dividers, tabular numbers */
.table-container {
  overflow-x: auto;
}

table {
  width: 100%;
  border-collapse: collapse;
  font-variant-numeric: tabular-nums;
}

thead {
  background: var(--surface-muted);
  border-top: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
}

th {
  text-align: left;
  height: 44px;
  padding: 0 var(--space-3);
  font-weight: 500;
  color: var(--muted);
  font-size: 0.8125rem;
  white-space: nowrap;
}

td {
  height: var(--row-h);
  padding: 0 var(--space-3);
  border-top: 1px solid var(--border-soft);
  color: var(--ink-2);
  font-size: 0.875rem;
}

/* Keep identifiers like SKUs and order IDs on one line */
td:first-child {
  white-space: nowrap;
}

tbody tr {
  transition: background-color 0.15s ease;
}

tbody tr:hover {
  background: var(--surface-muted);
}

/* Badges: soft pills. Colours are status colours only. */
.badge {
  display: inline-block;
  padding: var(--space-1) var(--space-3);
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 500;
  line-height: 1.4;
  white-space: nowrap;
}

.badge.success {
  background: var(--c-d1fae5);
  color: var(--c-065f46);
}

.badge.warning {
  background: var(--c-fed7aa);
  color: var(--c-92400e);
}

.badge.danger {
  background: var(--c-fecaca);
  color: var(--c-991b1b);
}

.badge.info {
  background: var(--c-dbeafe);
  color: var(--c-1e40af);
}

.badge.increasing {
  background: var(--c-d1fae5);
  color: var(--c-065f46);
}

.badge.decreasing {
  background: var(--c-fecaca);
  color: var(--c-991b1b);
}

.badge.stable {
  background: var(--c-e0e7ff);
  color: var(--c-3730a3);
}

.badge.high {
  background: var(--c-fecaca);
  color: var(--c-991b1b);
}

.badge.medium {
  background: var(--c-fed7aa);
  color: var(--c-92400e);
}

.badge.low {
  background: var(--c-dbeafe);
  color: var(--c-1e40af);
}

.loading {
  text-align: center;
  padding: var(--space-8);
  color: var(--muted);
  font-size: 0.9375rem;
}

.error {
  background: var(--c-fef2f2);
  border: 1px solid var(--c-fecaca);
  color: var(--c-991b1b);
  padding: var(--space-4) var(--space-5);
  border-radius: var(--radius);
  margin: var(--space-4) 0;
  font-size: 0.9375rem;
}
</style>

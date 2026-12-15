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
  color: #ea580c;
}

.stat-card.success .stat-value {
  color: #059669;
}

.stat-card.danger .stat-value {
  color: #dc2626;
}

.stat-card.info .stat-value {
  color: #2563eb;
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
  background: #d1fae5;
  color: #065f46;
}

.badge.warning {
  background: #fed7aa;
  color: #92400e;
}

.badge.danger {
  background: #fecaca;
  color: #991b1b;
}

.badge.info {
  background: #dbeafe;
  color: #1e40af;
}

.badge.increasing {
  background: #d1fae5;
  color: #065f46;
}

.badge.decreasing {
  background: #fecaca;
  color: #991b1b;
}

.badge.stable {
  background: #e0e7ff;
  color: #3730a3;
}

.badge.high {
  background: #fecaca;
  color: #991b1b;
}

.badge.medium {
  background: #fed7aa;
  color: #92400e;
}

.badge.low {
  background: #dbeafe;
  color: #1e40af;
}

.loading {
  text-align: center;
  padding: var(--space-8);
  color: var(--muted);
  font-size: 0.9375rem;
}

.error {
  background: #fef2f2;
  border: 1px solid #fecaca;
  color: #991b1b;
  padding: var(--space-4) var(--space-5);
  border-radius: var(--radius);
  margin: var(--space-4) 0;
  font-size: 0.9375rem;
}
</style>

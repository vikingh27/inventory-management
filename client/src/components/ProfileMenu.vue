<template>
  <div
    ref="root"
    class="profile-menu"
    :class="{ 'placement-up': placement === 'up', compact }"
    @focusout="onFocusOut"
    @keydown.esc="onEscape"
  >
    <button
      ref="trigger"
      type="button"
      class="profile-button"
      :title="compact ? currentUser.name : null"
      :aria-expanded="isDropdownOpen ? 'true' : 'false'"
      @click="toggleDropdown"
    >
      <div class="avatar">
        {{ getInitials(currentUser.name) }}
      </div>
      <span class="profile-name">{{ currentUser.name }}</span>
      <svg
        class="chevron"
        aria-hidden="true"
        :class="{ 'chevron-open': isDropdownOpen }"
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
      >
        <path d="M4 6L8 10L12 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
      </svg>
    </button>

    <!-- Disclosure pattern (button + aria-expanded), not role=menu: no arrow-key contract to honour.
         mousedown.prevent keeps focus on the trigger for mouse users so the menu
         is not closed by a blur before the click lands -->
    <div v-if="isDropdownOpen" class="dropdown-menu" @mousedown.prevent>
      <div class="dropdown-header">
        <div class="avatar-large">
          {{ getInitials(currentUser.name) }}
        </div>
        <div class="user-info">
          <div class="user-name">{{ currentUser.name }}</div>
          <div class="user-email">{{ currentUser.email }}</div>
        </div>
      </div>

      <div class="dropdown-divider"></div>

      <button
        type="button"
        class="dropdown-item"
        @click="showProfileDetails"
      >
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path d="M9 9C10.6569 9 12 7.65685 12 6C12 4.34315 10.6569 3 9 3C7.34315 3 6 4.34315 6 6C6 7.65685 7.34315 9 9 9Z" stroke="currentColor" stroke-width="1.5"/>
          <path d="M15 15C15 12.7909 12.3137 11 9 11C5.68629 11 3 12.7909 3 15" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        </svg>
        {{ t('profile.profileDetails') }}
      </button>

      <button
        type="button"
        class="dropdown-item"
        @click="showTasks"
      >
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path d="M15 3H3C2.44772 3 2 3.44772 2 4V14C2 14.5523 2.44772 15 3 15H15C15.5523 15 16 14.5523 16 14V4C16 3.44772 15.5523 3 15 3Z" stroke="currentColor" stroke-width="1.5"/>
          <path d="M6 7L8 9L12 5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        {{ t('profile.myTasks') }}
        <span v-if="pendingTaskCount > 0" class="task-badge">{{ pendingTaskCount }}</span>
      </button>

      <div class="dropdown-divider"></div>

      <button
        type="button"
        class="dropdown-item logout"
        @click="handleLogout"
      >
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path d="M7 15H4C3.44772 15 3 14.5523 3 14V4C3 3.44772 3.44772 3 4 3H7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          <path d="M11 12L15 9M15 9L11 6M15 9H7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        {{ t('profile.logout') }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue'
import { useAuth } from '../composables/useAuth'
import { useI18n } from '../composables/useI18n'

const { currentUser, logout, getInitials } = useAuth()
const { t } = useI18n()

// placement: 'down' (default) or 'up' (sidebar footer, so the menu stays on screen)
defineProps({
  placement: {
    type: String,
    default: 'down',
    validator: (value) => ['down', 'up'].includes(value)
  },
  // compact: icon/avatar-only trigger (collapsed sidebar rail)
  compact: {
    type: Boolean,
    default: false
  }
})

const isDropdownOpen = ref(false)
const root = ref(null)
const trigger = ref(null)
const emit = defineEmits(['show-profile-details', 'show-tasks'])

const pendingTaskCount = computed(() => {
  return currentUser.value.tasks.filter(task => task.status === 'pending').length
})

const toggleDropdown = () => {
  isDropdownOpen.value = !isDropdownOpen.value
  // Safari does not focus a button on click; focus it explicitly so focusout/Esc work
  if (trigger.value) trigger.value.focus()
}

// Safari-safe outside-click close: focusout alone misses clicks on non-focusable
// areas there. Listener exists only while the menu is open.
const onPointerDown = (event) => {
  if (root.value && !root.value.contains(event.target)) isDropdownOpen.value = false
}
watch(isDropdownOpen, (open) => {
  if (open) document.addEventListener('pointerdown', onPointerDown)
  else document.removeEventListener('pointerdown', onPointerDown)
})
onBeforeUnmount(() => document.removeEventListener('pointerdown', onPointerDown))

const focusTrigger = () => nextTick(() => trigger.value && trigger.value.focus())

// Close when focus leaves the whole widget, but not when it moves between the
// trigger and the menu's own items.
const onFocusOut = (event) => {
  if (root.value && !root.value.contains(event.relatedTarget)) {
    isDropdownOpen.value = false
  }
}

const onEscape = (event) => {
  if (!isDropdownOpen.value) return
  // Consume the key only when a menu was actually open, so an enclosing drawer or
  // modal does not also close (App's window handler ignores defaultPrevented events).
  event.preventDefault()
  event.stopPropagation()
  isDropdownOpen.value = false
  focusTrigger()
}

const showProfileDetails = () => {
  isDropdownOpen.value = false
  // No focus change here: the modal takes focus and App returns it on close
  emit('show-profile-details')
}

const showTasks = () => {
  isDropdownOpen.value = false
  emit('show-tasks')
}

const handleLogout = () => {
  isDropdownOpen.value = false
  logout()
  focusTrigger()
}
</script>

<style scoped>
.profile-menu {
  position: relative;
}

.profile-button {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  padding: 0.5rem 0.875rem;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  cursor: pointer;
  transition: all 0.2s ease;
  font-family: inherit;
}

.profile-button:hover {
  background: var(--surface-muted);
  border-color: var(--slate-300);
}

.avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--accent-ink);
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 600;
  font-size: 0.75rem;
  letter-spacing: 0.025em;
}

.profile-name {
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--ink);
}

.chevron {
  color: var(--muted);
  transition: transform 0.2s ease;
}

.chevron-open {
  transform: rotate(180deg);
}

.dropdown-menu {
  position: absolute;
  top: calc(100% + 0.5rem);
  right: 0;
  min-width: 280px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.1);
  z-index: 1000;
  overflow: hidden;
}

.dropdown-header {
  padding: 1rem;
  display: flex;
  gap: 0.875rem;
  align-items: center;
  background: var(--surface-muted);
}

.avatar-large {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: var(--accent-ink);
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: 1rem;
  letter-spacing: 0.025em;
  flex-shrink: 0;
}

.user-info {
  flex: 1;
  min-width: 0;
}

.user-name {
  font-weight: 600;
  color: var(--ink);
  font-size: 0.938rem;
  margin-bottom: 0.25rem;
}

.user-email {
  font-size: 0.813rem;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dropdown-divider {
  height: 1px;
  background: var(--border);
  margin: 0.5rem 0;
}

.dropdown-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem 1rem;
  background: none;
  border: none;
  text-align: left;
  cursor: pointer;
  transition: background 0.15s ease;
  font-family: inherit;
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--ink-2);
}

.dropdown-item:hover {
  background: var(--surface-muted);
}

.dropdown-item svg {
  color: var(--muted);
  flex-shrink: 0;
}

.dropdown-item.logout {
  color: var(--t-dc2626);
}

.dropdown-item.logout svg {
  color: var(--t-dc2626);
}

.dropdown-item.logout:hover {
  background: var(--c-fef2f2);
}

.task-badge {
  margin-left: auto;
  background: var(--accent-ink);
  color: white;
  font-size: 0.75rem;
  font-weight: 600;
  padding: 0.125rem 0.5rem;
  border-radius: 12px;
  min-width: 20px;
  text-align: center;
}

/* Sidebar footer variant: full-width trigger, menu opens upward */
.placement-up .profile-button {
  width: 100%;
}

.placement-up .profile-name {
  flex: 1;
  text-align: left;
}

.placement-up .dropdown-menu {
  top: auto;
  bottom: calc(100% + 0.5rem);
  left: 0;
  right: 0;
  min-width: 0;
}

/* Compact (collapsed rail): icon/avatar-only trigger, label kept for screen readers.
   The menu opens upward and may extend right over the content. */
.compact .profile-button {
  width: auto;
  justify-content: center;
  padding: var(--space-2);
}

.compact .profile-name {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.compact .chevron {
  display: none;
}

.compact .dropdown-menu {
  left: 0;
  right: auto;
  min-width: 260px;
}
</style>

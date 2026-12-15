<template>
  <div
    ref="root"
    class="language-switcher"
    :class="{ 'placement-up': placement === 'up', compact }"
    @focusout="onFocusOut"
    @keydown.esc="onEscape"
  >
    <button
      ref="trigger"
      type="button"
      class="language-button"
      :title="compact ? localeName : null"
      :aria-expanded="isDropdownOpen ? 'true' : 'false'"
      @click="toggleDropdown"
    >
      <svg
        width="20"
        height="20"
        viewBox="0 0 20 20"
        fill="none"
        class="globe-icon"
        aria-hidden="true"
      >
        <circle cx="10" cy="10" r="7.5" stroke="currentColor" stroke-width="1.5"/>
        <path d="M3 10H17" stroke="currentColor" stroke-width="1.5"/>
        <path d="M10 3C10 3 7.5 5.5 7.5 10C7.5 14.5 10 17 10 17" stroke="currentColor" stroke-width="1.5"/>
        <path d="M10 3C10 3 12.5 5.5 12.5 10C12.5 14.5 10 17 10 17" stroke="currentColor" stroke-width="1.5"/>
      </svg>
      <span class="language-label">{{ localeName }}</span>
      <svg
        class="chevron"
        :class="{ 'chevron-open': isDropdownOpen }"
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
      >
        <path d="M4 6L8 10L12 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
      </svg>
    </button>

    <!-- Disclosure pattern (button + aria-expanded), not role=menu: no arrow-key contract to honour.
         mousedown.prevent keeps focus on the trigger for mouse users so the menu
         is not closed by a blur before the click lands -->
    <div v-if="isDropdownOpen" class="dropdown-menu" @mousedown.prevent>
      <button
        v-for="locale in availableLocales"
        :key="locale"
        type="button"
        class="dropdown-item"
        :class="{ active: currentLocale === locale }"
        @click="selectLanguage(locale)"
      >
        <span class="language-name">{{ getLanguageName(locale) }}</span>
        <svg
          v-if="currentLocale === locale"
          width="18"
          height="18"
          viewBox="0 0 18 18"
          fill="none"
          class="check-icon"
          aria-hidden="true"
        >
          <path d="M4 9L7.5 12.5L14 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, nextTick, onBeforeUnmount } from 'vue'
import { useI18n } from '../composables/useI18n'

// placement: 'down' (default, header use) or 'up' (sidebar footer, where a
// downward menu would render below the viewport).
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

const { currentLocale, setLocale, availableLocales, localeName } = useI18n()

const isDropdownOpen = ref(false)
const root = ref(null)
const trigger = ref(null)

const languageNames = {
  en: 'English',
  ja: '日本語'
}

const getLanguageName = (locale) => {
  return languageNames[locale] || locale
}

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
  trigger.value && trigger.value.focus()
}

const selectLanguage = (locale) => {
  setLocale(locale)
  isDropdownOpen.value = false
  nextTick(() => trigger.value && trigger.value.focus())
}
</script>

<style scoped>
.language-switcher {
  position: relative;
}

.language-button {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 0.875rem;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  cursor: pointer;
  transition: all 0.2s ease;
  font-family: inherit;
  font-size: 0.875rem;
  color: var(--ink-2);
}

.language-button:hover {
  background: var(--surface-muted);
  border-color: var(--slate-300);
}

.globe-icon {
  color: var(--muted);
  flex-shrink: 0;
}

.language-label {
  font-weight: 500;
}

.chevron {
  color: var(--muted);
  transition: transform 0.2s ease;
  flex-shrink: 0;
}

.chevron-open {
  transform: rotate(180deg);
}

.dropdown-menu {
  position: absolute;
  top: calc(100% + 0.5rem);
  right: 0;
  min-width: 160px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.1);
  z-index: 1000;
  overflow: hidden;
}

.dropdown-item {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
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

.dropdown-item.active {
  background: var(--accent-soft);
  color: var(--accent-ink);
}

.language-name {
  flex: 1;
}

.check-icon {
  color: var(--accent-ink);
  flex-shrink: 0;
}

/* Sidebar footer variant: full-width trigger, menu opens upward */
.placement-up .language-button {
  width: 100%;
}

.placement-up .language-label {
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
.compact .language-button {
  width: auto;
  justify-content: center;
  padding: var(--space-2);
}

.compact .language-label {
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
  min-width: 160px;
}
</style>

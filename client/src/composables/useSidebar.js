import { ref, computed } from 'vue'

const STORAGE_KEY = 'sidebar-collapsed'

// localStorage can throw (private mode, blocked storage), so every access is wrapped.
const readStored = () => {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    if (value === 'true') return true
    if (value === 'false') return false
  } catch (err) {
    // Fall through to the width-based default
  }
  return null
}

// Precedence: an explicit user choice (stored) always wins. Only when nothing is
// stored do we fall back to the width default: collapsed rail below 1280px,
// expanded at 1280px and up. (At 900px and below the off-canvas drawer ignores this.)
const userChoice = ref(readStored())

// matchMedia is missing in some non-browser environments (SSR, test runners), and
// this module runs at import time, so every use is guarded.
const hasMatchMedia = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
const watchQuery = (query, target) => {
  if (!hasMatchMedia) return
  const mql = window.matchMedia(query)
  target.value = mql.matches
  mql.addEventListener('change', (event) => {
    target.value = event.matches
  })
}

const isWide = ref(false)
// Same single breakpoint as the CSS (max-width: 900px): the off-canvas drawer.
const isMobile = ref(false)
watchQuery('(min-width: 1280px)', isWide)
watchQuery('(max-width: 900px)', isMobile)

const collapsed = computed(() => {
  return userChoice.value !== null ? userChoice.value : !isWide.value
})

export function useSidebar() {
  const toggleCollapsed = () => {
    userChoice.value = !collapsed.value
    try {
      localStorage.setItem(STORAGE_KEY, String(userChoice.value))
    } catch (err) {
      // Choice still applies for this session
    }
  }

  return { collapsed, isMobile, toggleCollapsed }
}

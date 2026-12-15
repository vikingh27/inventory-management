import { ref, computed } from 'vue'

const STORAGE_KEY = 'theme'

// localStorage can throw (private mode, blocked storage), so access is wrapped.
const readStored = () => {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    return v === 'dark' || v === 'light' ? v : null
  } catch (err) {
    return null
  }
}

const mql = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  ? window.matchMedia('(prefers-color-scheme: dark)')
  : null

// An explicit user choice (stored) always wins; the OS preference is only the default.
const userChoice = ref(readStored())
const systemDark = ref(mql ? mql.matches : false)
const theme = computed(() => userChoice.value || (systemDark.value ? 'dark' : 'light'))

const apply = () => {
  if (typeof document !== 'undefined') document.documentElement.setAttribute('data-theme', theme.value)
}

// Follow live OS changes, but only while the user has not picked a theme explicitly.
if (mql) {
  mql.addEventListener('change', (e) => {
    systemDark.value = e.matches
    apply()
  })
}

apply()

export function useTheme() {
  const isDark = computed(() => theme.value === 'dark')
  const toggleTheme = () => {
    userChoice.value = isDark.value ? 'light' : 'dark'
    try { localStorage.setItem(STORAGE_KEY, userChoice.value) } catch (err) { /* ignore */ }
    apply()
  }
  return { theme, isDark, toggleTheme }
}

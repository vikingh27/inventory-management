import { onBeforeUnmount } from 'vue'

// Shared, counter-based body scroll lock. Each caller holds at most one lock, and
// the page only unlocks when every holder has released, so two drawers can never
// clobber each other's state.
let lockCount = 0
// Body overflow before the first lock, restored on the last release (not blindly '')
let previousOverflow = ''

export function useScrollLock() {
  let held = false

  const setLocked = (locked) => {
    if (locked === held) return
    held = locked
    if (locked && lockCount === 0) previousOverflow = document.body.style.overflow
    lockCount += locked ? 1 : -1
    document.body.style.overflow = lockCount > 0 ? 'hidden' : previousOverflow
  }

  // Never leave the page locked if the owner is destroyed while open
  onBeforeUnmount(() => setLocked(false))

  return { setLocked }
}

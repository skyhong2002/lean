import { useLayoutEffect, useRef } from 'react'

// The player owns this document. Only a depth marker goes into its history,
// never the open media, draft answers or the contents of a share card.
const layers: Array<() => void> = []
let returning = false

function depth(state: unknown) {
  const level = (state as { leanPlaySheet?: number } | null)?.leanPlaySheet
  // Home, board, sheet, selection and image inspection can all be open.
  return typeof level === 'number' && Number.isInteger(level) && level >= 1 && level <= 5 ? level : 0
}

function onBack(event: PopStateEvent) {
  if (returning) {
    // A button already closed this layer. A different sheet may have opened
    // while history.back() was pending.
    returning = false
    sync()
    return
  }
  const remaining = depth(event.state)
  while (layers.length > remaining) layers.pop()?.()
}

function sync() {
  if (returning) return
  try {
    const current = depth(history.state)
    if (layers.length || current) window.addEventListener('popstate', onBack)
    else window.removeEventListener('popstate', onBack)
    if (current > layers.length) {
      returning = true
      history.back()
    } else {
      for (let i = current + 1; i <= layers.length; i++) history.pushState({ leanPlaySheet: i }, '')
    }
  } catch {
    // Embedded file viewers may disallow session history. Keep native dialog controls.
    returning = false
  }
}

export function useSheetBack(open: boolean, close: () => void) {
  const latest = useRef(close)
  useLayoutEffect(() => {
    latest.current = close
  }, [close])
  useLayoutEffect(() => {
    if (!open) {
      sync() // Also unwind any leftover sheet marker on reload.
      return
    }
    const dismiss = () => latest.current()
    layers.push(dismiss)
    sync()
    return () => {
      const index = layers.indexOf(dismiss)
      if (index < 0) return
      layers.splice(index, 1)
      sync()
    }
  }, [open])
}

import { useCallback, useEffect, useState } from 'react'

/** Cycles 0..count-1 every `ms`. Picking one by hand restarts the timer. Off for reduced-motion users. */
export function useRotator(count: number, ms: number) {
  const [index, setIndex] = useState(0)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (count < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const id = window.setInterval(() => setIndex((i) => (i + 1) % count), ms)
    return () => window.clearInterval(id)
  }, [count, ms, tick])

  const go = useCallback((i: number) => {
    setIndex(i)
    setTick((t) => t + 1)
  }, [])

  return [index, go] as const
}

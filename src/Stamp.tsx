import { useEffect, useRef } from 'react'
import { stamp, type Cut } from './scene.ts'
import type { Item } from './things.ts'

/** A small picture of a finished cut. */
export function Stamp({ item, cut }: { item: Item; cut: Cut }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const draw = () => void stamp(canvas, item, cut)
    const watcher = new ResizeObserver(draw)
    watcher.observe(canvas)
    return () => watcher.disconnect()
  }, [item, cut])
  return <canvas ref={ref} aria-hidden="true" />
}

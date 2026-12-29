import { calm, eachFrame, fitCanvas } from './kit/frame.ts'
import { clamp, ease, lerp, smooth } from './kit/maths.ts'
import { halfway, halfwayThrough, halvingBoth, lineThrough, normal, pinPlace, SPAN, split, type Line, type Mask } from './cut.ts'
import { dashes, maskOf, napkin, part, picture, shade, sticker } from './paper.ts'
import type { Item } from './things.ts'

export interface Cut {
  line: Line
  /** How far the thing had turned when it was cut. */
  tilt: number
  /** The size of the smaller piece, from 0 to 1. */
  share: number
  /** How far that is from what was asked for, in percent, to one decimal. */
  off: number
}

export interface Tell {
  land: () => void
  /** The keyboard has put a line across it, or it's gone again. */
  laid: (on: boolean) => void
  /** A line was pulled out and pushed back in again. */
  folded: () => void
  /** The napkin slides over, and after the cut it's pulled away. */
  cover: (on: boolean) => void
  /** The scissors start moving along the line, for this many seconds. */
  snip: (seconds: number, pan: number) => void
  cut: (cut: Cut) => void
  missed: () => void
}

export interface Scene {
  /** Puts something new on the table, or clears it. */
  put: (item: Item | null) => void
  /** Cuts along the line that's there now, if there is one. */
  cut: () => void
  dispose: () => void
}

const INK = '#2b1233'
const SCRAPS = ['#ff7a5c', '#ffc53d', '#41b39c', '#76c8f2', '#ff9fc2', '#b9a8ff', '#ffffff']
const FONT = "800 %px 'Gabarito Variable', system-ui, sans-serif"

export const round1 = (percent: number) => Math.round(percent * 10) / 10

interface Half {
  paper: HTMLCanvasElement
  shadow: HTMLCanvasElement
  /** The middle of the piece, which it turns about. */
  middle: [number, number]
  /** Which way it moves off: 1 is along the line's normal. */
  way: number
  /** How much of the paper it is. The bigger piece hangs lower. */
  weight: number
  exact: HTMLCanvasElement | null
  /** How big it is, written on it. There are two of these when two things are cut at once. */
  tags: Array<{ at: [number, number]; percent: number }>
}

interface OnTable {
  item: Item
  /** One for each thing, and then all of it together. */
  masks: Mask[]
  mask: Mask
  /** The lines that halve both things, when there are two. */
  both: Line[]
  whole: HTMLCanvasElement
  shadow: HTMLCanvasElement
  scale: number
  pin: [number, number] | null
  /** The picture is reddish under the pin, so the pin needs another colour. */
  redHere: boolean
  age: number
  landed: boolean
  tilt: number
  napkin: { paper: HTMLCanvasElement; shadow: HTMLCanvasElement; wide: number } | null
  /** How far the napkin has come: 0 is off the table, 1 is on the thing. */
  covered: number
  line: Line | null
  halves: Half[] | null
  cutting: number
  apart: number
  speed: number
  counted: number
  leaving: number
  /** Where it was when it started to leave. */
  from: readonly [number, number] | null
}

interface Scrap {
  x: number
  y: number
  vx: number
  vy: number
  turn: number
  spin: number
  w: number
  h: number
  colour: string
  age: number
}

const SNIP = 0.62
/** How far a line sticks out past the paper at both ends. */
const PAST = 0.09
/** Pulled out less than this, a line folds up again when it's let go. */
const FOLD = 0.5

function reddish(paper: HTMLCanvasElement, at: readonly number[]) {
  const [x, y] = at.map((v) => Math.floor(((v + SPAN / 2) / SPAN) * paper.width))
  const [r, g, b] = paper.getContext('2d')!.getImageData(x, y, 1, 1).data
  return r > 150 && r > g * 1.35 && r > b * 1.2
}

export function createScene(canvas: HTMLCanvasElement, hole: HTMLElement, tell: Tell): Scene {
  const ctx = canvas.getContext('2d')!
  const still = calm()
  let [width, height, ratio] = [1, 1, 1]
  let space = { x: 0, y: 0, w: 1, h: 1 }
  let now: OnTable | null = null
  let gone: OnTable | null = null
  let scraps: Scrap[] = []
  let wanted = 0
  let dirty = true

  // A finger drawing a line, in pixels on the page. Letting go cuts.
  // Its id says nothing about whether it's there: on an iPhone it can be any number, below zero too.
  const drag = { on: false, id: 0, x: 0, y: 0, tx: 0, ty: 0, most: 0 }
  // The line the arrow keys move. It keeps still on the page, so a turning thing turns under it.
  // The point is measured from the middle of the table, in sizes of the picture.
  let laid: { angle: number; x: number; y: number } | null = null
  let shake = 0

  /** Things turn about the middle of their outline, which gives nothing away. */
  const pivot = ({ mask: { box: [l, t, r, b] } }: OnTable) => [(l + r) / 2, (t + b) / 2] as const
  /** Turns a point of the picture as the thing itself is turned. */
  const turned = (x: number, y: number, tilt: number) => [x * Math.cos(tilt) - y * Math.sin(tilt), x * Math.sin(tilt) + y * Math.cos(tilt)] as const
  /** Where the middle of the picture is on the page. */
  const centre = (thing: OnTable) => {
    if (thing.from) return thing.from
    const [x, y] = turned(...pivot(thing), thing.tilt)
    return [space.x + space.w / 2 - x * thing.scale, space.y + space.h / 2 - y * thing.scale] as const
  }
  const fitting = ({ box: [l, t, r, b] }: Mask, item: Item) => {
    // The napkin is a little bigger than what it covers.
    if (item.hide) return Math.min(Math.min(space.w, space.h) / (Math.max(r - l, b - t) + 0.16), 700) * (item.spin ? 0.78 : 0.94)
    const [w, h] = item.spin ? [Math.hypot(r - l, b - t) * 0.96, Math.hypot(r - l, b - t) * 0.96] : [r - l, b - t]
    return Math.min(space.w / w, space.h / h, 880) * 0.9
  }
  /** It can be cut once it has landed, and once the napkin is on. */
  const ready = (thing: OnTable) => thing.landed && !thing.line && (!thing.item.hide || thing.covered >= 1)

  function look() {
    const box = hole.getBoundingClientRect()
    const page = canvas.getBoundingClientRect()
    if (!box.width || !box.height) return
    space = { x: box.left - page.left, y: box.top - page.top, w: box.width, h: box.height }
    dirty = true
  }
  const unfit = fitCanvas(canvas, (w, h, r) => {
    ;[width, height, ratio] = [w, h, r]
    look()
    if (now) resize(now)
  })
  const watcher = new ResizeObserver(() => {
    look()
    if (now && Math.abs(fitting(now.mask, now.item) - now.scale) > 1) resize(now)
  })
  watcher.observe(hole)

  function cloth({ item, mask, scale }: { item: Item; mask: Mask; scale: number }) {
    if (!item.hide) return null
    const [l, t, r, b] = mask.box
    const wide = Math.max(r - l, b - t) + 0.1
    const paper = napkin(Math.min(1200, wide * scale * ratio), ['#e5233d', '#1f5eff', '#1d9a6c'][item.seed % 3])
    return { paper, shadow: shade(paper), wide }
  }

  /** Redraws the paper at a new size. */
  async function resize(thing: OnTable) {
    const images = await Promise.all(thing.item.parts.map(({ file }) => picture(file)))
    if (thing !== now) return
    thing.scale = fitting(thing.mask, thing.item)
    thing.whole = sticker(images, thing.item.parts, Math.min(1500, thing.scale * SPAN * ratio))
    thing.shadow = shade(thing.whole)
    thing.napkin = cloth(thing)
    if (thing.line && thing.halves) thing.halves = halve(thing, thing.line)
    dirty = true
  }

  async function put(item: Item | null) {
    const turn = ++wanted
    if (now) {
      gone = now
      gone.from = centre(now)
      gone.leaving = 0.0001
      now = null
    }
    lay(null)
    dirty = true
    if (!item) return
    const { parts } = item
    const images = await Promise.all(parts.map(({ file }) => picture(file)))
    if (turn !== wanted) return
    look()
    const mask = maskOf(images, parts)
    const masks = parts.length > 1 ? parts.map((one, i) => maskOf([images[i]], [one])) : [mask]
    // Finding the line that halves both takes a while, so it's done on a coarse grid.
    const [one, other] = parts.length > 1 ? parts.map((each, i) => maskOf([images[i]], [each], 220)) : []
    const scale = fitting(mask, item)
    const whole = sticker(images, parts, Math.min(1500, scale * SPAN * ratio))
    const pin = item.pin ? pinPlace(mask, item.seed) : null
    now = {
      item,
      masks,
      mask,
      both: other ? halvingBoth(one, other) : [],
      whole,
      shadow: shade(whole),
      scale,
      pin,
      redHere: pin !== null && reddish(whole, pin),
      age: 0,
      landed: false,
      tilt: 0,
      napkin: cloth({ item, mask, scale }),
      covered: 0,
      line: null,
      halves: null,
      cutting: 0,
      apart: 0,
      speed: 0,
      counted: 0,
      leaving: 0,
      from: null,
    }
    dirty = true
  }

  /** The cut nearest to this one that would have been right. */
  function exactly({ item, mask, both, pin }: OnTable, line: Line, share: number): Line {
    if (both.length) {
      const away = ({ angle }: Line) => Math.abs(Math.sin(angle - line.angle))
      return both.reduce((best, other) => (away(other) < away(best) ? other : best))
    }
    if (pin) return halfwayThrough(mask, ...pin, line.angle)
    return halfway(mask, line.angle, share <= 0.5 ? item.goal : 1 - item.goal)
  }

  function halve(thing: OnTable, line: Line): Half[] {
    const parts = thing.masks.map((mask) => split(mask, line))
    const { share, near, other } = split(thing.mask, line)
    const exact = judge(thing, line).off < 0.3 ? null : exactly(thing, line, share)
    return ([1, -1] as const).map((side) => {
      const paper = part(thing.whole, line, side)
      const tags = parts
        .map(({ share, near, other }) => ({ at: side > 0 ? near : other, percent: side > 0 ? round1(share * 100) : round1(100 - round1(share * 100)) }))
        .filter(({ percent }) => percent > 0)
      return { paper, shadow: shade(paper), middle: side > 0 ? near : other, way: -side, weight: side > 0 ? share : 1 - share, tags, exact: exact && dashes(paper, exact) }
    })
  }

  /** How big the smaller piece is, and how far that is from what was asked for. */
  function judge({ masks, item }: OnTable, line: Line) {
    const goal = round1(item.goal * 100)
    let worst = { share: 0, off: -1 }
    for (const mask of masks) {
      const first = round1(split(mask, line).share * 100)
      const small = Math.min(first, round1(100 - first))
      const off = round1(Math.abs(small - goal))
      if (off > worst.off) worst = { share: small / 100, off }
    }
    return worst
  }

  const middle = () => [space.x + space.w / 2, space.y + space.h / 2] as const
  const pinOnPage = (thing: OnTable) => {
    const [cx, cy] = centre(thing)
    const [x, y] = turned(...thing.pin!, thing.tilt)
    return [cx + x * thing.scale, cy + y * thing.scale] as const
  }

  /** Puts the keyboard's line down, moves it, or takes it away. */
  function lay(next: typeof laid) {
    const was = laid !== null
    laid = next
    dirty = true
    if (was !== (next !== null)) tell.laid(next !== null)
  }

  /** A line through a point on the page, as it's kept. */
  const through = (thing: OnTable, [x, y]: readonly [number, number], angle: number) => {
    const [mx, my] = middle()
    return { angle, x: (x - mx) / thing.scale, y: (y - my) / thing.scale }
  }

  /** Where the finger has the line now. Null until it has moved far enough to mean something. */
  function dragged(thing: OnTable): typeof laid {
    if (!drag.on) return null
    const [mx, my] = [drag.tx - drag.x, drag.ty - drag.y]
    if (Math.hypot(mx, my) < 14) return null
    // With a pin the line goes from the pin to the finger. It follows the way you drag.
    const from = thing.pin ? pinOnPage(thing) : ([drag.x, drag.y] as const)
    const [dx, dy] = [drag.tx - from[0], drag.ty - from[1]]
    return Math.hypot(dx, dy) < 4 ? null : through(thing, from, Math.atan2(dy, dx))
  }

  /** How far the line is pulled out, from 0 to 1. Going back to where the finger began folds it up again. */
  function pulled(thing: OnTable): number {
    if (!drag.on) return 1
    return clamp(Math.hypot(drag.tx - drag.x, drag.ty - drag.y) / clamp(thing.scale * 0.5, 80, 190))
  }

  /** The line as it stands, on the picture. */
  function aim(thing: OnTable): Line | null {
    if (!ready(thing)) return null
    const line = dragged(thing) ?? laid
    if (!line) return null
    const angle = line.angle - thing.tilt
    if (thing.pin) return lineThrough(...thing.pin, angle)
    const [mx, my] = middle()
    const [cx, cy] = centre(thing)
    return lineThrough(...turned(line.x + (mx - cx) / thing.scale, line.y + (my - cy) / thing.scale, -thing.tilt), angle)
  }

  /** Where the drawn line begins and ends, along itself. */
  function span(thing: OnTable, line: Line): [number, number] {
    const [from, to] = reach(thing, line)
    return from > to ? [-0.55, 0.55] : [from - PAST, to + PAST]
  }

  /** Both ends of a line on the page. */
  function endsOf(thing: OnTable, line: Line) {
    const [cx, cy] = centre(thing)
    const [nx, ny] = normal(line.angle)
    const at = (t: number) => {
      const [x, y] = turned(nx * line.far + Math.cos(line.angle) * t, ny * line.far + Math.sin(line.angle) * t, thing.tilt)
      return [cx + x * thing.scale, cy + y * thing.scale] as const
    }
    const [from, to] = span(thing, line)
    return [at(from), at(to)] as const
  }

  const bladeSize = (scale: number) => clamp(scale * 0.3, 72, 120)

  /** Where along the line the tip of the scissors goes, in pixels: at the beginning, or further in if that would push the handles off the page. */
  function blades(thing: OnTable, line: Line, a: number, b: number) {
    const [cx, cy] = centre(thing)
    const [nx, ny] = normal(line.angle)
    const long = bladeSize(thing.scale) * 1.16
    const [first, last] = [a * thing.scale + 4, b * thing.scale]
    for (let tip = first; tip < last; tip += 4) {
      const t = tip - long
      const [x, y] = turned(nx * line.far * thing.scale + Math.cos(line.angle) * t, ny * line.far * thing.scale + Math.sin(line.angle) * t, thing.tilt)
      if (cx + x > 14 && cx + x < width - 14 && cy + y > 14 && cy + y < height - 14) return tip
    }
    return first
  }

  /** Where along a line the picture begins and ends. */
  function reach({ mask }: OnTable, { angle, far }: Line): [number, number] {
    const [dx, dy] = [Math.cos(angle), Math.sin(angle)]
    const [nx, ny] = normal(angle)
    let [from, to] = [9, -9]
    for (let t = -1.1; t < 1.1; t += 0.01) {
      const [x, y] = [nx * far + dx * t, ny * far + dy * t]
      const [cx, cy] = [x, y].map((v) => Math.floor(((v + SPAN / 2) / SPAN) * mask.size))
      if (cx < 0 || cy < 0 || cx >= mask.size || cy >= mask.size || mask.alpha[cy * mask.size + cx] < 128) continue
      from = Math.min(from, t)
      to = Math.max(to, t)
    }
    return [from, to]
  }

  const crosses = (thing: OnTable, line: Line) => {
    const { share } = split(thing.mask, line)
    return share > 0.002 && share < 0.998
  }
  function miss() {
    shake = 1
    dirty = true
    tell.missed()
  }

  /** Starts the scissors along the line, wherever it is now. */
  function go() {
    const line = now && aim(now)
    // A finger that has hardly pulled anything out isn't cutting yet.
    if (!now || !line || pulled(now) < FOLD) return
    drag.on = false
    quiet(false)
    if (!crosses(now, line)) return miss()
    now.line = line
    now.cutting = 0.0001
    lay(null)
    const [cx] = centre(now)
    tell.snip(still ? 0.05 : SNIP, clamp(((cx / width) * 2 - 1) * 0.6, -1, 1))
  }

  function finish(thing: OnTable) {
    const line = thing.line!
    thing.halves = halve(thing, line)
    const { share, off } = judge(thing, line)
    if (thing.napkin) tell.cover(false)
    if (off < 1 && !still) {
      const [cx, cy] = centre(thing)
      const [from, to] = reach(thing, line)
      const along = line.angle + thing.tilt
      const [nx, ny] = normal(along)
      const count = off < 0.05 ? 170 : off < 0.35 ? 90 : 44
      for (let i = 0; i < count; i++) {
        const t = lerp(from, to, Math.random())
        const way = Math.random() < 0.5 ? 1 : -1
        const push = 120 + Math.random() * 420
        scraps.push({
          x: cx + (nx * line.far + Math.cos(along) * t) * thing.scale,
          y: cy + (ny * line.far + Math.sin(along) * t) * thing.scale,
          vx: nx * way * push + (Math.random() - 0.5) * 220,
          vy: ny * way * push - 240 - Math.random() * 380,
          turn: Math.random() * 6,
          spin: (Math.random() - 0.5) * 14,
          w: 7 + Math.random() * 11,
          h: 5 + Math.random() * 8,
          colour: SCRAPS[Math.floor(Math.random() * SCRAPS.length)],
          age: 0,
        })
      }
    }
    tell.cut({ line, tilt: thing.tilt, share, off })
  }

  /** The words step aside while a line is being drawn. */
  const quiet = (on: boolean) => hole.parentElement?.toggleAttribute('data-aiming', on)
  const spot = (event: PointerEvent) => {
    const page = canvas.getBoundingClientRect()
    return [event.clientX - page.left, event.clientY - page.top] as const
  }
  const down = (event: PointerEvent) => {
    if (event.button > 0 || drag.on || !now || now.line) return
    const [x, y] = spot(event)
    Object.assign(drag, { on: true, id: event.pointerId, x, y, tx: x, ty: y, most: 0 })
    canvas.setPointerCapture(event.pointerId)
    dirty = true
  }
  const move = (event: PointerEvent) => {
    if (!drag.on || event.pointerId !== drag.id) return
    ;[drag.tx, drag.ty] = spot(event)
    if (now && ready(now)) {
      drag.most = Math.max(drag.most, pulled(now))
      if (dragged(now)) quiet(true)
    }
    dirty = true
  }
  const up = (event: PointerEvent) => {
    if (!drag.on || event.pointerId !== drag.id) return
    ;[drag.tx, drag.ty] = spot(event)
    dirty = true
    if (now && ready(now) && event.type === 'pointerup') {
      // Pushed back in before letting go: nothing happened.
      if (pulled(now) < FOLD) {
        if (drag.most >= FOLD) tell.folded()
      } else if (dragged(now)) return go()
    }
    drag.on = false
    quiet(false)
  }
  const press = (event: KeyboardEvent) => {
    if (!now || now.line || event.metaKey || event.ctrlKey || event.altKey || document.querySelector('dialog[open]')) return
    const step = event.shiftKey ? 0.25 : 1
    const turns: Record<string, [number, number]> = { ArrowLeft: [-0.035, 0], ArrowRight: [0.035, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }
    const change = turns[event.key]
    if (change && !ready(now)) event.preventDefault()
    else if (change) {
      event.preventDefault()
      // The keys belong to the scissors now, so Enter shouldn't press the last button again.
      ;(document.activeElement as HTMLElement | null)?.blur()
      const line = aim(now)
      if (!laid || !line) return lay({ angle: 0.35, x: 0, y: 0 })
      // It turns about its own middle.
      const [[ax, ay], [bx, by]] = endsOf(now, line)
      const [nx, ny] = normal(laid.angle)
      const next = through(now, [(ax + bx) / 2, (ay + by) / 2], laid.angle + change[0] * step)
      next.x = clamp(next.x + nx * change[1] * step, -0.6, 0.6)
      next.y = clamp(next.y + ny * change[1] * step, -0.6, 0.6)
      lay(next)
    } else if (event.key === 'Escape' || event.key === 'Backspace' || event.key === 'Delete') {
      if (laid) lay(null)
    } else if ((event.key === 'Enter' || event.key === ' ') && laid && !(event.target as Element).closest?.('button, a')) {
      event.preventDefault()
      go()
    }
  }
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)
  addEventListener('keydown', press)

  function drawPaper(paper: HTMLCanvasElement, shadow: HTMLCanvasElement, scale: number, lift: number) {
    const size = scale * SPAN
    ctx.globalAlpha = 0.3
    ctx.drawImage(shadow, -size / 2 + scale * 0.012 * lift, -size / 2 + scale * 0.026 * lift, size, size)
    ctx.globalAlpha = 1
    ctx.drawImage(paper, -size / 2, -size / 2, size, size)
  }

  /** Scissors pointing right, with the tip of the closed blades at the origin. */
  function drawScissors(size: number, open: number) {
    const blade = (flip: number, light: string, dark: string) => {
      ctx.save()
      ctx.rotate(flip * open)
      ctx.scale(1, flip)
      ctx.fillStyle = light
      ctx.beginPath()
      ctx.moveTo(size * 0.6, 0)
      ctx.quadraticCurveTo(size * 0.3, -size * 0.1, -size * 0.06, -size * 0.075)
      ctx.lineTo(-size * 0.1, size * 0.045)
      ctx.lineTo(size * 0.05, size * 0.02)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = dark
      ctx.beginPath()
      ctx.moveTo(size * 0.6, 0)
      ctx.lineTo(size * 0.05, size * 0.02)
      ctx.lineTo(-size * 0.1, size * 0.045)
      ctx.lineTo(-size * 0.085, 0)
      ctx.closePath()
      ctx.fill()
      // The handle is on the other side of the pivot.
      ctx.strokeStyle = '#f0352f'
      ctx.lineWidth = size * 0.075
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(-size * 0.07, -size * 0.015)
      ctx.lineTo(-size * 0.25, -size * 0.085)
      ctx.stroke()
      ctx.beginPath()
      ctx.ellipse(-size * 0.385, -size * 0.135, size * 0.145, size * 0.095, 0.3, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }
    ctx.save()
    ctx.translate(-size * 0.6 * Math.cos(open), 0)
    blade(-1, '#c3c9d6', '#9aa2b4')
    blade(1, '#eef1f7', '#c8cedb')
    ctx.fillStyle = '#7c8498'
    ctx.beginPath()
    ctx.arc(-size * 0.01, 0, size * 0.028, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  function drawPin(thing: OnTable) {
    const [x, y] = thing.pin!.map((v) => v * thing.scale)
    const size = clamp(thing.scale * 0.034, 11, 17)
    // A ring goes out from it a few times, so it isn't missed.
    const pulse = (thing.age - 0.4) / 0.9
    if (!thing.line && pulse > 0 && pulse < 3 && !still) {
      ctx.strokeStyle = INK
      ctx.globalAlpha = 1 - (pulse % 1)
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(x, y, size * (1.3 + (pulse % 1) * 2.6), 0, Math.PI * 2)
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    ctx.fillStyle = 'rgb(43 18 51 / 0.3)'
    ctx.beginPath()
    ctx.ellipse(x + size * 0.5, y + size * 0.65, size * 0.95, size * 0.75, 0.5, 0, Math.PI * 2)
    ctx.fill()
    for (const [ring, colour] of [[1.42, INK], [1.24, '#fff'], [1, thing.redHere ? '#1f5eff' : '#e5233d']] as const) {
      ctx.fillStyle = colour
      ctx.beginPath()
      ctx.arc(x, y, size * ring, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = thing.redHere ? '#6f9bff' : '#ff6a76'
    ctx.beginPath()
    ctx.arc(x - size * 0.18, y - size * 0.22, size * 0.56, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgb(255 255 255 / 0.85)'
    ctx.beginPath()
    ctx.ellipse(x - size * 0.34, y - size * 0.42, size * 0.2, size * 0.13, -0.7, 0, Math.PI * 2)
    ctx.fill()
  }

  function drawLine(thing: OnTable, line: Line) {
    const { scale } = thing
    const [nx, ny] = normal(line.angle)
    let [a, b] = span(thing, line)
    const out = pulled(thing)
    if (out < 1) {
      // It stretches with the finger, like a tape, and snaps across once it's out far enough.
      const along = ([x, y]: readonly [number, number]) => {
        const [cx, cy] = centre(thing)
        const [dx, dy] = turned((x - cx) / scale, (y - cy) / scale, -thing.tilt)
        return dx * Math.cos(line.angle) + dy * Math.sin(line.angle)
      }
      const much = smooth(clamp((out - 0.3) / 0.7))
      const from = along(thing.pin ? pinOnPage(thing) : [drag.x, drag.y])
      const to = along([drag.tx, drag.ty])
      a = lerp(from, a, much)
      b = lerp(to, b, much)
    }
    ctx.save()
    if (out < FOLD) ctx.globalAlpha = 0.5
    ctx.translate(nx * line.far * scale, ny * line.far * scale)
    ctx.rotate(line.angle)
    ctx.lineCap = 'round'
    for (const [size, colour] of [[7, '#fff'], [3.5, INK]] as const) {
      ctx.strokeStyle = colour
      ctx.lineWidth = size
      ctx.setLineDash([11, 12])
      ctx.beginPath()
      ctx.moveTo(a * scale, 0)
      ctx.lineTo(b * scale, 0)
      ctx.stroke()
    }
    ctx.setLineDash([])
    // The arrow keys move the line alone, with no scissors in front of the words.
    if (!drag.on) return ctx.restore()
    ctx.translate(blades(thing, line, a, b), 0)
    drawScissors(bladeSize(scale), 0.34)
    ctx.restore()
  }

  /** Says what letting go would do, above the finger. */
  function drawUndo() {
    const size = 16
    ctx.save()
    ctx.font = FONT.replace('%', String(size))
    const text = 'Let go to undo'
    const w = ctx.measureText(text).width / 2 + 16
    const y = drag.ty < 90 ? drag.ty + 62 : drag.ty - 56
    ctx.translate(clamp(drag.tx, w + 10, width - w - 10), y)
    ctx.fillStyle = INK
    ctx.beginPath()
    ctx.moveTo(-w, -17)
    ctx.lineTo(w - 2, -19)
    ctx.lineTo(w, 17)
    ctx.lineTo(-w + 3, 19)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 0, 1)
    ctx.restore()
  }

  function drawTag(text: string, x: number, y: number, grow: number, size: number) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(grow, grow)
    ctx.font = FONT.replace('%', String(size))
    const w = ctx.measureText('88.8%').width / 2 + size * 0.5
    const h = size * 0.86
    const shape = (dx: number, dy: number) => {
      // Four snips, not quite square.
      ctx.beginPath()
      ctx.moveTo(-w + dx, -h * 0.94 + dy)
      ctx.lineTo(w * 0.98 + dx, -h + dy)
      ctx.lineTo(w + dx, h * 0.92 + dy)
      ctx.lineTo(-w * 0.97 + dx, h + dy)
      ctx.closePath()
      ctx.fill()
    }
    ctx.fillStyle = 'rgb(43 18 51 / 0.24)'
    shape(1.5, 4)
    ctx.fillStyle = '#fff'
    shape(0, 0)
    ctx.fillStyle = INK
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 0, size * 0.06)
    ctx.restore()
  }

  /** The napkin comes in from above and settles. After the cut it's whisked away. */
  function drawNapkin(thing: OnTable) {
    const { napkin, scale, covered } = thing
    if (!napkin || covered <= 0) return
    const [x, y] = pivot(thing)
    const wide = napkin.wide * scale
    const away = (1 - covered) ** 2
    const lift = 1 + away * 6
    ctx.save()
    ctx.translate(x * scale, y * scale)
    ctx.rotate(-thing.tilt)
    ctx.translate(away * (thing.halves ? 1 : -0.3) * height, -away * height * 0.9)
    ctx.rotate(thing.tilt + 0.06 - away * 0.7)
    ctx.globalAlpha = 0.28
    ctx.drawImage(napkin.shadow, -wide / 2 + scale * 0.012 * lift, -wide / 2 + scale * 0.03 * lift, wide, wide)
    ctx.globalAlpha = 1
    ctx.drawImage(napkin.paper, -wide / 2, -wide / 2, wide, wide)
    ctx.restore()
  }

  function drawThing(thing: OnTable, dt: number) {
    const { scale, line, halves, item } = thing
    if (!line) {
      thing.age += dt
      const t = still ? 1 : clamp(thing.age / 0.34)
      if (t >= 1 && !thing.landed) {
        thing.landed = true
        tell.land()
      }
      if (thing.landed) thing.tilt += item.spin * dt * smooth(clamp((thing.age - 0.34) / 0.8))
      if (item.hide && thing.age > item.hide + 0.34 && thing.covered < 1) {
        if (!thing.covered) tell.cover(true)
        thing.covered = still ? 1 : Math.min(1, thing.covered + dt / 0.5)
      }
      const [cx, cy] = centre(thing)
      // It comes down onto the table, and its shadow closes in underneath.
      const up = (1 - t) ** 2
      shake = Math.max(0, shake - dt * 2.4)
      ctx.save()
      ctx.globalAlpha = 1
      ctx.translate(cx + Math.sin(shake * 26) * shake * 9, cy)
      ctx.scale(1 + up * 0.22, 1 + up * 0.22)
      ctx.rotate(up * 0.12 + thing.tilt)
      if (thing.age > 0) drawPaper(thing.whole, thing.shadow, scale, 1 + up * 9)
      drawNapkin(thing)
      if (thing.pin && thing.landed) drawPin(thing)
      const guide = aim(thing)
      if (guide) drawLine(thing, guide)
      ctx.restore()
      if (drag.on && ready(thing) && drag.most >= FOLD && pulled(thing) < FOLD) drawUndo()
      return thing.age < (thing.pin ? 3.2 : 0.5) || shake > 0 || item.spin !== 0 || (item.hide > 0 && thing.covered < 1)
    }

    const [cx, cy] = centre(thing)
    if (!halves) {
      // The scissors run along the line. Behind them the paper is already open.
      const [nx, ny] = normal(line.angle)
      thing.cutting += dt / (still ? 0.05 : SNIP)
      const [from, to] = reach(thing, line)
      const at = lerp(from - 0.05, to + 0.06, smooth(clamp(thing.cutting)))
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(thing.tilt)
      drawPaper(thing.whole, thing.shadow, scale, 1)
      drawNapkin(thing)
      if (thing.pin) drawPin(thing)
      ctx.translate(nx * line.far * scale, ny * line.far * scale)
      ctx.rotate(line.angle)
      ctx.strokeStyle = INK
      ctx.lineWidth = 2.5
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(from * scale, 0)
      ctx.lineTo(clamp(at, from, to) * scale, 0)
      if (at > from) ctx.stroke()
      ctx.translate(at * scale, 0)
      drawScissors(bladeSize(scale), 0.05 + 0.3 * Math.abs(Math.cos(thing.cutting * Math.PI * 4)))
      ctx.restore()
      if (thing.cutting >= 1) finish(thing)
      return true
    }

    // The two parts spring away from each other, and the heavier one hangs lower.
    if (still) thing.apart = 1
    else {
      thing.speed += ((1 - thing.apart) * 190 - thing.speed * 17) * dt
      thing.apart += thing.speed * dt
    }
    thing.counted = still ? 1 : Math.min(1, thing.counted + dt / 0.6)
    if (thing.covered > 0) thing.covered = still ? 0 : Math.max(0, thing.covered - dt / 0.45)
    if (thing.leaving) thing.leaving = Math.min(1, thing.leaving + dt / (still ? 0.01 : 0.3))
    const off = thing.leaving ** 2
    const [nx, ny] = normal(line.angle + thing.tilt)
    const placed = halves.map((half) => {
      const gap = (thing.apart * 0.055 + off * 2.4) * scale
      const sink = clamp(half.weight - 0.5, -0.16, 0.16) * 0.42 * clamp(thing.apart, 0, 1.2) * scale
      return { half, x: cx + nx * half.way * gap, y: cy + ny * half.way * gap + sink, turn: half.way * 0.035 * thing.apart }
    })
    for (const { half, x, y, turn } of placed) {
      const [mx, my] = [half.middle[0] * scale, half.middle[1] * scale]
      const [px, py] = turned(mx, my, thing.tilt)
      ctx.save()
      ctx.translate(x + px, y + py)
      ctx.rotate(turn + thing.tilt)
      ctx.translate(-mx, -my)
      drawPaper(half.paper, half.shadow, scale, 1 + clamp(thing.apart) * 0.5)
      if (half.exact) {
        ctx.globalAlpha = clamp(thing.counted * 3 - 2)
        ctx.drawImage(half.exact, (-scale * SPAN) / 2, (-scale * SPAN) / 2, scale * SPAN, scale * SPAN)
        ctx.globalAlpha = 1
      }
      ctx.restore()
    }
    if (thing.covered > 0) {
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(thing.tilt)
      drawNapkin(thing)
      ctx.restore()
    }
    if (!thing.leaving) {
      // The labels sit on their own pieces, pushed apart if they would touch.
      const many = thing.masks.length > 1
      const size = clamp(Math.min(width, height) * (many ? 0.048 : 0.058), many ? 18 : 21, many ? 28 : 34)
      const [w, h] = [size * 1.95, size * 0.95]
      const labels = placed.flatMap(({ half, x, y }) =>
        half.tags.map(({ at, percent }) => {
          const [px, py] = turned(at[0] * scale, at[1] * scale, thing.tilt)
          return { x: x + px, y: y + py, percent }
        }),
      )
      for (let go = 0; go < 24; go++) {
        let moved = false
        labels.forEach((a, i) => {
          for (const b of labels.slice(i + 1)) {
            const [dx, dy] = [b.x - a.x, b.y - a.y]
            const [mx, my] = [w * 2 - Math.abs(dx), h * 2 - Math.abs(dy)]
            if (mx <= 0.5 || my <= 0.5) continue
            moved = true
            // Part them the shorter way.
            if (my <= mx || height > width) {
              a.y -= ((dy < 0 ? -1 : 1) * my) / 2
              b.y += ((dy < 0 ? -1 : 1) * my) / 2
            } else {
              a.x -= ((dx < 0 ? -1 : 1) * mx) / 2
              b.x += ((dx < 0 ? -1 : 1) * mx) / 2
            }
          }
        })
        if (!moved) break
      }
      const count = smooth(thing.counted)
      const pop = still ? 1 : clamp(thing.apart * 1.1)
      for (const { x, y, percent } of labels) drawTag(`${(percent * count).toFixed(1)}%`, clamp(x, w + 8, width - w - 8), clamp(y, h + 8, height - h - 8), Math.max(0.01, pop), size)
    }
    return Math.abs(1 - thing.apart) > 0.0005 || Math.abs(thing.speed) > 0.005 || thing.counted < 1 || thing.leaving > 0 || thing.covered > 0
  }

  const stop = eachFrame((dt) => {
    // Nothing is drawn while nothing changes.
    if (!dirty) return
    let busy = false
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, width, height)
    if (gone) {
      if (gone.halves) busy = drawThing(gone, dt)
      else gone.leaving = 1
      if (gone.leaving >= 1) gone = null
    }
    if (now) busy = drawThing(now, dt) || busy
    for (const bit of scraps) {
      bit.age += dt
      bit.vy = Math.min(bit.vy + 1100 * dt, 330)
      bit.vx = ease(bit.vx, Math.sin(bit.age * 5 + bit.turn) * 40, 1.6, dt)
      bit.x += bit.vx * dt
      bit.y += bit.vy * dt
      bit.turn += bit.spin * dt
      ctx.save()
      ctx.translate(bit.x, bit.y)
      ctx.rotate(bit.turn)
      ctx.scale(1, Math.cos(bit.age * 7 + bit.spin))
      ctx.fillStyle = bit.colour
      ctx.fillRect(-bit.w / 2, -bit.h / 2, bit.w, bit.h)
      ctx.restore()
    }
    scraps = scraps.filter(({ y }) => y < height + 20)
    dirty = busy || scraps.length > 0
  })

  return {
    put: (item) => void put(item),
    cut: go,
    dispose() {
      wanted++
      stop()
      unfit()
      watcher.disconnect()
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      removeEventListener('keydown', press)
    },
  }
}

/** A small picture of a finished cut, for the results. */
export async function stamp(canvas: HTMLCanvasElement, item: Item, { line, tilt }: Cut) {
  const images = await Promise.all(item.parts.map(({ file }) => picture(file)))
  const size = canvas.clientWidth
  if (!size) return
  const ratio = Math.min(2, devicePixelRatio || 1)
  canvas.width = canvas.height = Math.round(size * ratio)
  const ctx = canvas.getContext('2d')!
  const mask = maskOf(images, item.parts, 200)
  const [l, t, r, b] = mask.box
  const scale = Math.min(1 / (r - l), 1 / (b - t)) * size * (tilt ? 0.72 : 0.84)
  const whole = sticker(images, item.parts, scale * SPAN * ratio)
  const [nx, ny] = normal(line.angle)
  ctx.scale(ratio, ratio)
  ctx.translate(size / 2, size / 2)
  ctx.rotate(tilt)
  for (const side of [1, -1] as const) {
    const paper = part(whole, line, side)
    const [x, y] = [-((l + r) / 2) * scale - nx * side * size * 0.035, -((t + b) / 2) * scale - ny * side * size * 0.035]
    const wide = scale * SPAN
    ctx.globalAlpha = 0.3
    ctx.drawImage(shade(paper), x - wide / 2 + size * 0.01, y - wide / 2 + size * 0.025, wide, wide)
    ctx.globalAlpha = 1
    ctx.drawImage(paper, x - wide / 2, y - wide / 2, wide, wide)
  }
}

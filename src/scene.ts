import { calm, eachFrame, fitCanvas } from './kit/frame.ts'
import { clamp, ease, lerp, smooth } from './kit/maths.ts'
import { halfway, halfwayThrough, lineThrough, normal, pinPlace, SPAN, split, type Line, type Mask } from './cut.ts'
import { dashes, maskOf, part, picture, shade, sticker } from './paper.ts'
import type { Item } from './things.ts'

export interface Cut {
  line: Line
  /** The share on the near side of the line, from 0 to 1. */
  share: number
  /** How far the bigger part is over a half, in percent, to one decimal. */
  off: number
}

export interface Tell {
  land: () => void
  /** The scissors start moving along the line, for this many seconds. */
  snip: (seconds: number, pan: number) => void
  cut: (cut: Cut) => void
  missed: () => void
}

export interface Scene {
  /** Puts something new on the table, or clears it. */
  put: (item: Item | null) => void
  dispose: () => void
}

const INK = '#2b1233'
const SCRAPS = ['#ff7a5c', '#ffc53d', '#41b39c', '#76c8f2', '#ff9fc2', '#b9a8ff', '#ffffff']
const FONT = "800 %px 'Gabarito Variable', system-ui, sans-serif"

export const round1 = (percent: number) => Math.round(percent * 10) / 10

interface Half {
  paper: HTMLCanvasElement
  shadow: HTMLCanvasElement
  middle: [number, number]
  /** Which way it moves off: 1 is along the line's normal. */
  way: number
  percent: number
  exact: HTMLCanvasElement | null
}

interface OnTable {
  item: Item
  mask: Mask
  whole: HTMLCanvasElement
  shadow: HTMLCanvasElement
  scale: number
  pin: [number, number] | null
  /** The picture is reddish under the pin, so the pin needs another colour. */
  redHere: boolean
  age: number
  landed: boolean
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

  // A line being drawn, in pixels on the page.
  const drag = { id: -1, x: 0, y: 0, tx: 0, ty: 0 }
  // The same for the keyboard, relative to the picture's middle.
  const keyed = { on: false, angle: 0.3, far: 0 }
  let shake = 0

  const centre = (thing: OnTable) => {
    if (thing.from) return thing.from
    const [l, t, r, b] = thing.mask.box
    return [space.x + space.w / 2 - ((l + r) / 2) * thing.scale, space.y + space.h / 2 - ((t + b) / 2) * thing.scale] as const
  }
  const fitting = (mask: Mask) => {
    const [l, t, r, b] = mask.box
    return Math.min(space.w / (r - l), space.h / (b - t), 880) * 0.9
  }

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
    if (now && Math.abs(fitting(now.mask) - now.scale) > 1) resize(now)
  })
  watcher.observe(hole)

  /** Redraws the paper at a new size. */
  async function resize(thing: OnTable) {
    const image = await picture(thing.item.file)
    if (thing !== now) return
    thing.scale = fitting(thing.mask)
    thing.whole = sticker(image, thing.item.turn, Math.min(1500, thing.scale * SPAN * ratio))
    thing.shadow = shade(thing.whole)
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
    keyed.on = false
    dirty = true
    if (!item) return
    const image = await picture(item.file)
    if (turn !== wanted) return
    look()
    const mask = maskOf(image, item.turn)
    const scale = fitting(mask)
    const whole = sticker(image, item.turn, Math.min(1500, scale * SPAN * ratio))
    const pin = item.pin ? pinPlace(mask, item.seed) : null
    now = { item, mask, whole, shadow: shade(whole), scale, pin, redHere: pin !== null && reddish(whole, pin), age: 0, landed: false, line: null, halves: null, cutting: 0, apart: 0, speed: 0, counted: 0, leaving: 0, from: null }
    ;[keyed.angle, keyed.far] = [0.35, 0]
    dirty = true
  }

  function halve(thing: OnTable, line: Line): Half[] {
    const { share, near, other } = split(thing.mask, line)
    const first = round1(share * 100)
    const close = Math.abs(first - 50) < 0.3
    const exact = close ? null : thing.pin ? halfwayThrough(thing.mask, ...thing.pin, line.angle) : halfway(thing.mask, line.angle)
    return ([1, -1] as const).map((side) => {
      const paper = part(thing.whole, line, side)
      const percent = side > 0 ? first : round1(100 - first)
      return { paper, shadow: shade(paper), middle: side > 0 ? near : other, way: -side, percent, exact: exact && (thing.pin || percent > 50) ? dashes(paper, exact) : null }
    })
  }

  /** The line as it stands: from a finger, or from the keys. */
  function aim(thing: OnTable): Line | null {
    const [cx, cy] = centre(thing)
    if (drag.id >= 0) {
      const [ax, ay] = thing.pin ? [cx + thing.pin[0] * thing.scale, cy + thing.pin[1] * thing.scale] : [drag.x, drag.y]
      const [dx, dy] = [drag.tx - ax, drag.ty - ay]
      // With a pin the line goes from the pin to the finger. It follows the way you drag.
      if (Math.hypot(drag.tx - drag.x, drag.ty - drag.y) < 14 || Math.hypot(dx, dy) < 4) return null
      return lineThrough((ax - cx) / thing.scale, (ay - cy) / thing.scale, Math.atan2(dy, dx))
    }
    if (!keyed.on) return null
    if (thing.pin) return lineThrough(...thing.pin, keyed.angle)
    const [nx, ny] = normal(keyed.angle)
    const [mx, my] = thing.mask.middle
    return { angle: keyed.angle, far: nx * mx + ny * my + keyed.far }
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

  function go(line: Line | null) {
    if (!now || now.line || !now.landed || !line) return
    const { share } = split(now.mask, line)
    if (share < 0.002 || share > 0.998) {
      shake = 1
      tell.missed()
      return
    }
    now.line = line
    now.cutting = 0.0001
    keyed.on = false
    const [cx] = centre(now)
    tell.snip(still ? 0.05 : SNIP, clamp(((cx / width) * 2 - 1) * 0.6, -1, 1))
  }

  function finish(thing: OnTable) {
    const line = thing.line!
    thing.halves = halve(thing, line)
    const { share } = split(thing.mask, line)
    const off = round1(Math.abs(round1(share * 100) - 50))
    if (off < 1 && !still) {
      const [cx, cy] = centre(thing)
      const [from, to] = reach(thing, line)
      const [nx, ny] = normal(line.angle)
      const count = off < 0.05 ? 170 : off < 0.35 ? 90 : 44
      for (let i = 0; i < count; i++) {
        const t = lerp(from, to, Math.random())
        const way = Math.random() < 0.5 ? 1 : -1
        const push = 120 + Math.random() * 420
        scraps.push({
          x: cx + (nx * line.far + Math.cos(line.angle) * t) * thing.scale,
          y: cy + (ny * line.far + Math.sin(line.angle) * t) * thing.scale,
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
    tell.cut({ line, share, off })
  }

  const spot = (event: PointerEvent) => {
    const page = canvas.getBoundingClientRect()
    return [event.clientX - page.left, event.clientY - page.top] as const
  }
  const down = (event: PointerEvent) => {
    if (event.button > 0 || drag.id >= 0 || !now || now.line) return
    const [x, y] = spot(event)
    Object.assign(drag, { id: event.pointerId, x, y, tx: x, ty: y })
    keyed.on = false
    canvas.setPointerCapture(event.pointerId)
    dirty = true
  }
  const move = (event: PointerEvent) => {
    if (event.pointerId !== drag.id) return
    ;[drag.tx, drag.ty] = spot(event)
    dirty = true
  }
  const up = (event: PointerEvent) => {
    if (event.pointerId !== drag.id) return
    ;[drag.tx, drag.ty] = spot(event)
    const line = now && event.type === 'pointerup' ? aim(now) : null
    drag.id = -1
    dirty = true
    go(line)
  }
  const press = (event: KeyboardEvent) => {
    if (!now || now.line || event.metaKey || event.ctrlKey || event.altKey || document.querySelector('dialog[open]')) return
    const step = event.shiftKey ? 0.25 : 1
    const turns: Record<string, [number, number]> = { ArrowLeft: [-0.035, 0], ArrowRight: [0.035, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }
    const change = turns[event.key]
    if (change) {
      event.preventDefault()
      if (keyed.on) {
        keyed.angle += change[0] * step
        keyed.far = clamp(keyed.far + change[1] * step, -0.6, 0.6)
      }
      keyed.on = true
      dirty = true
    } else if ((event.key === 'Enter' || event.key === ' ') && keyed.on && !(event.target as Element).closest?.('button, a')) {
      event.preventDefault()
      go(aim(now))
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
    const [from, to] = reach(thing, line)
    const [nx, ny] = normal(line.angle)
    const [a, b] = from > to ? [-0.55, 0.55] : [from - 0.09, to + 0.09]
    ctx.save()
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
    ctx.translate(a * scale + 4, 0)
    drawScissors(clamp(scale * 0.3, 72, 120), 0.34)
    ctx.restore()
  }

  function drawTag(text: string, x: number, y: number, grow: number) {
    const size = clamp(Math.min(width, height) * 0.058, 21, 34)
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
    return [w, h] as const
  }

  function drawThing(thing: OnTable, dt: number) {
    const { scale, line, halves } = thing
    const [cx, cy] = centre(thing)
    if (!line) {
      thing.age += dt
      const t = still ? 1 : clamp(thing.age / 0.34)
      if (t >= 1 && !thing.landed) {
        thing.landed = true
        tell.land()
      }
      // It comes down onto the table, and its shadow closes in underneath.
      const up = (1 - t) ** 2
      shake = Math.max(0, shake - dt * 2.4)
      ctx.save()
      ctx.globalAlpha = 1
      ctx.translate(cx + Math.sin(shake * 26) * shake * 9, cy)
      ctx.scale(1 + up * 0.22, 1 + up * 0.22)
      ctx.rotate(up * 0.12)
      if (thing.age > 0) drawPaper(thing.whole, thing.shadow, scale, 1 + up * 9)
      if (thing.pin && thing.landed) drawPin(thing)
      const guide = thing.landed ? aim(thing) : null
      if (guide) drawLine(thing, guide)
      ctx.restore()
      return thing.age < (thing.pin ? 3.2 : 0.5) || shake > 0
    }

    const [nx, ny] = normal(line.angle)
    if (!halves) {
      // The scissors run along the line. Behind them the paper is already open.
      thing.cutting += dt / (still ? 0.05 : SNIP)
      const [from, to] = reach(thing, line)
      const at = lerp(from - 0.05, to + 0.06, smooth(clamp(thing.cutting)))
      ctx.save()
      ctx.translate(cx, cy)
      drawPaper(thing.whole, thing.shadow, scale, 1)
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
      drawScissors(clamp(scale * 0.3, 72, 120), 0.05 + 0.3 * Math.abs(Math.cos(thing.cutting * Math.PI * 4)))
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
    if (thing.leaving) thing.leaving = Math.min(1, thing.leaving + dt / (still ? 0.01 : 0.3))
    const off = thing.leaving ** 2
    const placed = halves.map((half) => {
      const gap = (thing.apart * 0.055 + off * 2.4) * scale
      const sink = clamp((half.percent - 50) / 100, -0.16, 0.16) * 0.42 * clamp(thing.apart, 0, 1.2) * scale
      return { half, x: cx + nx * half.way * gap, y: cy + ny * half.way * gap + sink, turn: half.way * 0.035 * thing.apart }
    })
    for (const { half, x, y, turn } of placed) {
      const [mx, my] = [half.middle[0] * scale, half.middle[1] * scale]
      ctx.save()
      ctx.translate(x + mx, y + my)
      ctx.rotate(turn)
      ctx.translate(-mx, -my)
      drawPaper(half.paper, half.shadow, scale, 1 + clamp(thing.apart) * 0.5)
      if (half.exact) {
        ctx.globalAlpha = clamp(thing.counted * 3 - 2)
        ctx.drawImage(half.exact, (-scale * SPAN) / 2, (-scale * SPAN) / 2, scale * SPAN, scale * SPAN)
        ctx.globalAlpha = 1
      }
      ctx.restore()
    }
    if (!thing.leaving) {
      // The labels sit on their own halves, pushed apart if they would touch.
      const size = clamp(Math.min(width, height) * 0.058, 21, 34)
      const [w, h] = [size * 1.95, size * 0.95]
      const [a, b] = placed.map(({ half, x, y }) => [x + half.middle[0] * scale, y + half.middle[1] * scale])
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
      if (Math.abs(dx) < w * 2 && Math.abs(dy) < h * 2) {
        // Part them the shorter way.
        const [mx, my] = [w * 2 - Math.abs(dx), h * 2 - Math.abs(dy)]
        if (my <= mx || height > width) for (const [spot, way] of [[a, -1], [b, 1]] as const) spot[1] += (way * (dy < 0 ? -1 : 1) * my) / 2
        else for (const [spot, way] of [[a, -1], [b, 1]] as const) spot[0] += (way * (dx < 0 ? -1 : 1) * mx) / 2
      }
      const count = smooth(thing.counted)
      placed.forEach(({ half }, i) => {
        const [x, y] = [clamp([a, b][i][0], w + 8, width - w - 8), clamp([a, b][i][1], h + 8, height - h - 8)]
        const pop = still ? 1 : clamp(thing.apart * 1.1)
        drawTag(`${(half.percent * count).toFixed(1)}%`, x, y, Math.max(0.01, pop))
      })
    }
    return Math.abs(1 - thing.apart) > 0.0005 || Math.abs(thing.speed) > 0.005 || thing.counted < 1 || thing.leaving > 0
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
export async function stamp(canvas: HTMLCanvasElement, item: Item, line: Line) {
  const image = await picture(item.file)
  const size = canvas.clientWidth
  if (!size) return
  const ratio = Math.min(2, devicePixelRatio || 1)
  canvas.width = canvas.height = Math.round(size * ratio)
  const ctx = canvas.getContext('2d')!
  const mask = maskOf(image, item.turn, 200)
  const [l, t, r, b] = mask.box
  const scale = Math.min(1 / (r - l), 1 / (b - t)) * size * 0.84
  const whole = sticker(image, item.turn, scale * SPAN * ratio)
  const [nx, ny] = normal(line.angle)
  ctx.scale(ratio, ratio)
  for (const side of [1, -1] as const) {
    const paper = part(whole, line, side)
    const [x, y] = [size / 2 - ((l + r) / 2) * scale - nx * side * size * 0.035, size / 2 - ((t + b) / 2) * scale - ny * side * size * 0.035]
    const wide = scale * SPAN
    ctx.globalAlpha = 0.3
    ctx.drawImage(shade(paper), x - wide / 2 + size * 0.01, y - wide / 2 + size * 0.025, wide, wide)
    ctx.globalAlpha = 1
    ctx.drawImage(paper, x - wide / 2, y - wide / 2, wide, wide)
  }
}

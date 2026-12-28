import { clamp, seeded } from './kit/maths.ts'

/** Pictures are one unit wide. The mask covers a bigger square, so a turned picture still fits. */
export const SPAN = 1.5

/** A straight cut: which way it runs, and how far it is from the middle of the picture. */
export interface Line {
  angle: number
  far: number
}

/** How solid the picture is at each point of a grid. Areas are worked out from this. */
export interface Mask {
  size: number
  alpha: Uint8Array
  total: number
  /** The edges of the picture: left, top, right, bottom. */
  box: [number, number, number, number]
  /** Its centre of mass. */
  middle: [number, number]
}

export const normal = (angle: number): [number, number] => [-Math.sin(angle), Math.cos(angle)]

export function lineThrough(x: number, y: number, angle: number): Line {
  const [nx, ny] = normal(angle)
  return { angle, far: nx * x + ny * y }
}

/** Reads a mask from the pixels of a square picture. */
export function measure(pixels: Uint8ClampedArray, size: number): Mask {
  const alpha = new Uint8Array(size * size)
  const unit = SPAN / size
  let [left, top, right, bottom] = [size, size, 0, 0]
  let [total, mx, my] = [0, 0, 0]
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const a = pixels[(y * size + x) * 4 + 3]
      if (!a) continue
      alpha[y * size + x] = a
      total += a
      mx += a * x
      my += a * y
      left = Math.min(left, x)
      right = Math.max(right, x + 1)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y + 1)
    }
  const at = (v: number) => v * unit - SPAN / 2
  return { size, alpha, total, box: [at(left), at(top), at(right), at(bottom)], middle: [at(mx / total + 0.5), at(my / total + 0.5)] }
}

/** Cuts along a line. Gives the share on the near side of it, and the centre of each part. */
export function split({ size, alpha, total, box }: Mask, { angle, far }: Line) {
  const [nx, ny] = normal(angle)
  const unit = SPAN / size
  const cell = (v: number) => Math.round((v + SPAN / 2) / unit)
  const [left, top, right, bottom] = box.map(cell)
  let near = 0
  const a = [0, 0]
  const b = [0, 0]
  for (let y = top; y < bottom; y++) {
    const py = (y + 0.5) * unit - SPAN / 2
    for (let x = left; x < right; x++) {
      const weight = alpha[y * size + x]
      if (!weight) continue
      const px = (x + 0.5) * unit - SPAN / 2
      // Squares the line passes through count for both sides, by how much of them is on each.
      const part = weight * clamp((far - nx * px - ny * py) / unit + 0.5)
      near += part
      a[0] += part * px
      a[1] += part * py
      b[0] += (weight - part) * px
      b[1] += (weight - part) * py
    }
  }
  const rest = total - near
  return { share: near / total, near: [a[0] / (near || 1), a[1] / (near || 1)] as [number, number], other: [b[0] / (rest || 1), b[1] / (rest || 1)] as [number, number] }
}

/** The line at this angle that leaves a given share on its near side. */
export function halfway(mask: Mask, angle: number, share = 0.5, steps = 16): Line {
  let [low, high] = [-1.1, 1.1]
  for (let i = 0; i < steps; i++) {
    const far = (low + high) / 2
    if (split(mask, { angle, far }).share < share) low = far
    else high = far
  }
  return { angle, far: (low + high) / 2 }
}

/** Every straight cut that halves two things at once. There's always at least one. */
export function halvingBoth(one: Mask, other: Mask): Line[] {
  const steps = 40
  const lineAt = (angle: number) => halfway(one, angle, 0.5, 12)
  const miss = (angle: number) => split(other, lineAt(angle)).share - 0.5
  const lines: Line[] = []
  let before = miss(0)
  for (let i = 1; i <= steps; i++) {
    let [near, far] = [((i - 1) * Math.PI) / steps, (i * Math.PI) / steps]
    const after = miss(far)
    if (before * after <= 0) {
      for (let k = 0; k < 7; k++) {
        const angle = (near + far) / 2
        if (before * miss(angle) > 0) near = angle
        else far = angle
      }
      lines.push(lineAt((near + far) / 2))
    }
    before = after
  }
  return lines
}

/** The nearest line through a point that cuts the picture exactly in half. There always is one. */
export function halfwayThrough(mask: Mask, x: number, y: number, angle: number): Line {
  const miss = (turn: number) => split(mask, lineThrough(x, y, angle + turn)).share - 0.5
  const from = miss(0)
  if (!from) return lineThrough(x, y, angle)
  for (let step = 1; step <= 90; step++)
    for (const way of [1, -1]) {
      let [near, far] = [((step - 1) * Math.PI) / 90, (step * Math.PI) / 90].map((turn) => turn * way)
      const side = miss(near)
      if (side * miss(far) > 0) continue
      for (let i = 0; i < 9; i++) {
        const turn = (near + far) / 2
        if (side * miss(turn) > 0) near = turn
        else far = turn
      }
      return lineThrough(x, y, angle + (near + far) / 2)
    }
  return lineThrough(x, y, angle)
}

/** A place for the drawing pin: on the picture, away from its edges and its middle. */
export function pinPlace({ size, alpha, box, middle }: Mask, seed: number): [number, number] {
  const random = seeded(seed)
  const solid = (x: number, y: number) => {
    const [cx, cy] = [x, y].map((v) => Math.floor(((v + SPAN / 2) / SPAN) * size))
    return alpha[cy * size + cx] > 250
  }
  for (let go = 0; go < 4000; go++) {
    const [x, y] = [box[0] + random() * (box[2] - box[0]), box[1] + random() * (box[3] - box[1])]
    const far = Math.hypot(x - middle[0], y - middle[1])
    // Fussy at first, then less so for thin shapes.
    const edge = go < 1500 ? 0.05 : go < 3000 ? 0.025 : 0
    if (far > (go < 3000 ? 0.13 : 0.05) && [[0, 0], [edge, 0], [-edge, 0], [0, edge], [0, -edge]].every(([dx, dy]) => solid(x + dx, y + dy))) return [x, y]
  }
  return middle
}

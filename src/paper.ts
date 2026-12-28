import { measure, normal, SPAN, type Line, type Mask } from './cut.ts'
import type { Part } from './things.ts'

/** Turns a flat picture into a paper sticker, and cuts it up. */

const pictures = new Map<string, Promise<HTMLImageElement | null>>()

export function picture(file: string): Promise<HTMLImageElement | null> {
  let known = pictures.get(file)
  if (!known) {
    known = new Promise((done) => {
      const image = new Image()
      image.onload = () => done(image)
      image.onerror = () => {
        // Try again next time. Until then a plain disc stands in for it.
        pictures.delete(file)
        done(null)
      }
      image.src = `${import.meta.env.BASE_URL}things/${file}.webp`
    })
    pictures.set(file, known)
  }
  return known
}

export function sheet(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = Math.max(1, Math.round(size))
  return [canvas, canvas.getContext('2d')!]
}

const grains = new Map<number, HTMLCanvasElement>()
/** The faint unevenness of paper, with a few longer fibres in it. */
export function paperGrain(strength = 26) {
  const made = grains.get(strength)
  if (made) return made
  const [canvas, ctx] = sheet(160)
  const dots = ctx.createImageData(160, 160)
  for (let i = 0; i < dots.data.length; i += 4) {
    const dark = Math.random() < 0.5
    dots.data[i] = dots.data[i + 1] = dots.data[i + 2] = dark ? 40 : 255
    dots.data[i + 3] = Math.random() * strength
  }
  ctx.putImageData(dots, 0, 0)
  for (let i = 0; i < 46; i++) {
    const [x, y, way] = [Math.random() * 160, Math.random() * 160, Math.random() * Math.PI]
    ctx.strokeStyle = i % 2 ? 'rgb(255 255 255 / 0.13)' : 'rgb(43 18 51 / 0.07)'
    ctx.lineWidth = 0.7
    // Drawn again on the far side, so the tiles meet.
    for (const [dx, dy] of [[0, 0], [160, 0], [-160, 0], [0, 160], [0, -160]]) {
      ctx.beginPath()
      ctx.moveTo(x + dx, y + dy)
      ctx.quadraticCurveTo(x + dx + Math.cos(way) * 7, y + dy + Math.sin(way) * 7, x + dx + Math.cos(way + 0.5) * 13, y + dy + Math.sin(way + 0.5) * 13)
      ctx.stroke()
    }
  }
  grains.set(strength, canvas)
  return canvas
}

type Picture = HTMLImageElement | null

function lay(images: Picture[], parts: Part[], px: number): HTMLCanvasElement {
  const unit = px / SPAN
  const [flat, ink] = sheet(px)
  parts.forEach(({ turn, x, y, size }, i) => {
    const image = images[i]
    ink.setTransform(1, 0, 0, 1, flat.width / 2 + x * unit, flat.height / 2 + y * unit)
    ink.rotate(turn)
    const wide = unit * size
    if (image) ink.drawImage(image, -wide / 2, -wide / 2, wide, wide)
    else {
      ink.fillStyle = '#ffd166'
      ink.beginPath()
      ink.arc(0, 0, wide * 0.42, 0, Math.PI * 2)
      ink.fill()
    }
  })
  return flat
}

/** The pictures with a white paper edge round them, `px` wide, covering SPAN units. */
export function sticker(images: Picture[], parts: Part[], px: number, texture = true): HTMLCanvasElement {
  const unit = px / SPAN
  const flat = lay(images, parts, px)
  const [shape, white] = sheet(px)
  white.drawImage(flat, 0, 0)
  white.globalCompositeOperation = 'source-in'
  white.fillStyle = '#fff'
  white.fillRect(0, 0, shape.width, shape.height)

  const [out, ctx] = sheet(px)
  const edge = unit * (parts.length > 1 ? 0.016 : 0.022)
  for (let i = 0; i < 20; i++) ctx.drawImage(shape, Math.cos((i / 20) * Math.PI * 2) * edge, Math.sin((i / 20) * Math.PI * 2) * edge)
  ctx.drawImage(flat, 0, 0)
  if (texture) {
    ctx.globalCompositeOperation = 'source-atop'
    ctx.fillStyle = ctx.createPattern(paperGrain(), 'repeat')!
    ctx.fillRect(0, 0, out.width, out.height)
  }
  return out
}

export function maskOf(images: Picture[], parts: Part[], size = 480): Mask {
  const small = sticker(images, parts, size, false)
  return measure(small.getContext('2d')!.getImageData(0, 0, size, size).data, size)
}

/** A folded paper napkin with a checked pattern, `px` wide. */
export function napkin(px: number, colour: string): HTMLCanvasElement {
  const [out, ctx] = sheet(px)
  const w = out.width
  const bumps = 13
  const step = w / (bumps + 0.5)
  // Scalloped all the way round, as paper napkins are.
  ctx.fillStyle = '#fff'
  ctx.fillRect(step * 0.5, step * 0.5, w - step, w - step)
  for (let i = 0; i < bumps; i++)
    for (const [x, y] of [[i, 0], [i, bumps - 1], [0, i], [bumps - 1, i]]) {
      ctx.beginPath()
      ctx.arc((x + 0.75) * step, (y + 0.75) * step, step * 0.56, 0, Math.PI * 2)
      ctx.fill()
    }
  ctx.globalCompositeOperation = 'source-atop'
  ctx.fillStyle = colour
  ctx.globalAlpha = 0.42
  for (let i = 1; i < bumps - 1; i += 2) {
    ctx.fillRect((i + 0.25) * step, step * 1.1, step, w - step * 2.2)
    ctx.fillRect(step * 1.1, (i + 0.25) * step, w - step * 2.2, step)
  }
  ctx.globalAlpha = 1
  // The folds: each quarter catches the light differently.
  const half = w / 2
  for (const [x, y, light] of [[0, 0, 0.1], [half, 0, -0.03], [0, half, 0], [half, half, -0.07]]) {
    ctx.fillStyle = light > 0 ? `rgb(255 255 255 / ${light})` : `rgb(43 18 51 / ${-light})`
    ctx.fillRect(x, y, half, half)
  }
  for (const [dx, colour] of [[0, 'rgb(43 18 51 / 0.13)'], [w * 0.005, 'rgb(255 255 255 / 0.75)']] as const) {
    ctx.fillStyle = colour
    ctx.fillRect(half + dx, 0, w * 0.005, w)
    ctx.fillRect(0, half + dx, w, w * 0.005)
  }
  ctx.fillStyle = ctx.createPattern(paperGrain(), 'repeat')!
  ctx.fillRect(0, 0, w, w)
  return out
}

/** The part of a sticker on one side of a line. `side` is 1 for the near side and -1 for the other. */
export function part(of: HTMLCanvasElement, { angle, far }: Line, side: 1 | -1): HTMLCanvasElement {
  const px = of.width
  const unit = px / SPAN
  const [out, ctx] = sheet(px)
  const [nx, ny] = normal(angle)
  const [x, y] = [px / 2 + nx * far * unit, px / 2 + ny * far * unit]
  const [dx, dy] = [Math.cos(angle) * px * 2, Math.sin(angle) * px * 2]
  const [ox, oy] = [-nx * px * 2 * side, -ny * px * 2 * side]
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(x - dx, y - dy)
  ctx.lineTo(x + dx, y + dy)
  ctx.lineTo(x + dx + ox, y + dy + oy)
  ctx.lineTo(x - dx + ox, y - dy + oy)
  ctx.clip()
  ctx.drawImage(of, 0, 0)
  ctx.restore()
  // Fresh paper shows along the cut.
  ctx.globalCompositeOperation = 'source-atop'
  ctx.strokeStyle = 'rgb(255 255 255 / 0.92)'
  ctx.lineWidth = unit * 0.016
  ctx.beginPath()
  ctx.moveTo(x - dx, y - dy)
  ctx.lineTo(x + dx, y + dy)
  ctx.stroke()
  return out
}

/** Dashes along a line, only where there's paper. */
export function dashes(on: HTMLCanvasElement, { angle, far }: Line): HTMLCanvasElement {
  const px = on.width
  const unit = px / SPAN
  const [out, ctx] = sheet(px)
  const [nx, ny] = normal(angle)
  const [x, y] = [px / 2 + nx * far * unit, px / 2 + ny * far * unit]
  const [dx, dy] = [Math.cos(angle) * px, Math.sin(angle) * px]
  for (const [width, colour] of [[0.018, '#fff'], [0.009, '#2b1233']] as const) {
    ctx.strokeStyle = colour
    ctx.lineWidth = unit * width
    ctx.lineCap = 'round'
    ctx.setLineDash([unit * 0.03, unit * 0.035])
    ctx.beginPath()
    ctx.moveTo(x - dx, y - dy)
    ctx.lineTo(x + dx, y + dy)
    ctx.stroke()
  }
  ctx.globalCompositeOperation = 'destination-in'
  ctx.drawImage(on, 0, 0)
  return out
}

/** A soft shadow in the shape of something, small because blur needs no detail. */
export function shade(of: HTMLCanvasElement): HTMLCanvasElement {
  const [small, ctx] = sheet(of.width / 4)
  const w = small.width
  ctx.shadowColor = '#2b1233'
  ctx.shadowBlur = w * 0.02
  ctx.shadowOffsetX = w * 2
  ctx.drawImage(of, -w * 2, 0, w, w)
  return small
}

import { measure, normal, SPAN, type Line, type Mask } from './cut.ts'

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
      image.src = `${import.meta.env.BASE_URL}things/${file}.svg`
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

let grain: HTMLCanvasElement | null = null
/** The faint unevenness of paper. */
function paperGrain() {
  if (grain) return grain
  const [canvas, ctx] = sheet(160)
  const dots = ctx.createImageData(160, 160)
  for (let i = 0; i < dots.data.length; i += 4) {
    const dark = Math.random() < 0.5
    dots.data[i] = dots.data[i + 1] = dots.data[i + 2] = dark ? 40 : 255
    dots.data[i + 3] = Math.random() * 26
  }
  ctx.putImageData(dots, 0, 0)
  return (grain = canvas)
}

/** The picture with a white paper edge round it, `px` wide, covering SPAN units. */
export function sticker(image: HTMLImageElement | null, turn: number, px: number, texture = true): HTMLCanvasElement {
  const unit = px / SPAN
  const [flat, ink] = sheet(px)
  ink.translate(flat.width / 2, flat.height / 2)
  ink.rotate(turn)
  if (image) ink.drawImage(image, -unit / 2, -unit / 2, unit, unit)
  else {
    ink.fillStyle = '#ffd166'
    ink.beginPath()
    ink.arc(0, 0, unit * 0.42, 0, Math.PI * 2)
    ink.fill()
  }

  const [shape, white] = sheet(px)
  white.drawImage(flat, 0, 0)
  white.globalCompositeOperation = 'source-in'
  white.fillStyle = '#fff'
  white.fillRect(0, 0, shape.width, shape.height)

  const [out, ctx] = sheet(px)
  const edge = unit * 0.022
  for (let i = 0; i < 20; i++) ctx.drawImage(shape, Math.cos((i / 20) * Math.PI * 2) * edge, Math.sin((i / 20) * Math.PI * 2) * edge)
  ctx.drawImage(flat, 0, 0)
  if (texture) {
    ctx.globalCompositeOperation = 'source-atop'
    ctx.fillStyle = ctx.createPattern(paperGrain(), 'repeat')!
    ctx.fillRect(0, 0, out.width, out.height)
  }
  return out
}

export function maskOf(image: HTMLImageElement | null, turn: number, size = 480): Mask {
  const small = sticker(image, turn, size, false)
  return measure(small.getContext('2d')!.getImageData(0, 0, size, size).data, size)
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

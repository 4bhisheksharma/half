import { degree, major5, mellow, semitone, tick } from './kit/instruments.ts'
import { clamp } from './kit/maths.ts'
import { breathe, soothe } from './kit/music.ts'
import { hiss, place, play, setUpSound, tone, whenSoundStarts, type Desk } from './kit/sound.ts'

setUpSound({ tail: 3.4, brightness: 0.24 })

const ROOT = -4

export const press = () => play((desk) => tick(desk))

/** Paper meeting the table. */
export function land() {
  play((desk) => {
    hiss(desk, { colour: 'pink', filter: 'lowpass', freq: 1500, to: 380, gain: 0.34, attack: 0.003, decay: 0.09, room: 0.12 })
    tone(desk, { freq: 150, to: 88, gain: 0.13, attack: 0.002, decay: 0.07 })
  })
}

/** The napkin sliding over the table, or being pulled away. */
export function cover(on: boolean) {
  play((desk) => {
    hiss(desk, { colour: 'pink', filter: 'bandpass', freq: on ? 2600 : 900, to: on ? 700 : 2800, q: 0.7, gain: 0.2, attack: 0.16, decay: 0.24, room: 0.2 })
    if (on) hiss(desk, { colour: 'pink', filter: 'lowpass', freq: 700, to: 260, gain: 0.2, attack: 0.02, decay: 0.12, when: desk.ctx.currentTime + 0.4, room: 0.12 })
  })
}

/** Four snips along the line. Each is a scrape of the blades, then the click as they meet. */
export function snip(seconds: number, pan: number) {
  play((desk) => {
    const start = desk.ctx.currentTime + 0.01
    for (let i = 0; i < 4; i++) {
      const when = start + (i * seconds) / 4
      const move = pan + (i - 1.5) * 0.12
      hiss(desk, { colour: 'pink', filter: 'bandpass', freq: 1700 + i * 120, to: 3000, q: 1, gain: 0.16, attack: 0.05, decay: 0.06, when, pan: move, room: 0.1 })
      hiss(desk, { colour: 'pink', freq: 2700, q: 0.8, gain: 0.15, attack: 0.004, decay: 0.03, when: when + 0.1, pan: move, room: 0.14 })
      tone(desk, { freq: 1480 + i * 60, gain: 0.014, attack: 0.004, decay: 0.09, when: when + 0.1, pan: move, room: 0.2 })
    }
  })
}

/** A steady note with a slow fade, so two of them can be heard rubbing against each other. */
function hold(desk: Desk, freq: number, when: number, pan: number) {
  const { ctx } = desk
  const env = ctx.createGain()
  env.gain.setValueAtTime(0, when)
  env.gain.linearRampToValueAtTime(0.13, when + 0.07)
  env.gain.exponentialRampToValueAtTime(0.0001, when + 2.6)
  for (const [ratio, level] of [[1, 1], [2, 0.2], [3, 0.05]]) {
    const osc = ctx.createOscillator()
    osc.frequency.value = freq * ratio
    const share = ctx.createGain()
    share.gain.value = level
    osc.connect(share).connect(env)
    osc.start(when)
    osc.stop(when + 2.65)
  }
  place(desk, env, { pan, room: 0.4 })
}

/**
 * Each part plays its own note, like two pieces of one string. A right cut is in tune.
 * `share` is 0.5 when it's right.
 */
export function verdict(share: number, off: number) {
  play((desk) => {
    const now = desk.ctx.currentTime + 0.02
    hiss(desk, { colour: 'pink', freq: 700, to: 1500, q: 0.6, gain: 0.1, attack: 0.04, decay: 0.2, when: now, room: 0.2 })
    const base = semitone(ROOT)
    ;[share, 1 - share].forEach((part, i) => hold(desk, clamp(base * (0.5 / part), base / 2, base * 4), now + 0.05, i ? 0.35 : -0.35))
    if (off < 0.05) [0, 4, 7, 12, 16, 19].forEach((n, i) => mellow(desk, { freq: semitone(ROOT + n), gain: 0.08, when: now + 0.6 + i * 0.13, pan: (i - 2.5) * 0.2, room: 0.7 }, 2.2))
    else if (off < 1) [4, 7, 12].forEach((n, i) => mellow(desk, { freq: semitone(ROOT + n), gain: 0.07, when: now + 0.6 + i * 0.15, room: 0.6 }, 1.8))
    else if (off > 12) {
      // A wobbly slide down, for the really lopsided ones.
      tone(desk, { freq: semitone(ROOT - 9), to: semitone(ROOT - 14), gain: 0.14, attack: 0.05, decay: 0.5, when: now + 0.6, room: 0.4 })
      tone(desk, { freq: semitone(ROOT - 12), to: semitone(ROOT - 19), gain: 0.14, attack: 0.05, decay: 0.8, when: now + 1.1, room: 0.4 })
    }
  })
}

/** Through to the next level: a soft chord opening upwards. */
export function passed() {
  play((desk) => {
    const now = desk.ctx.currentTime + 0.9
    ;[0, 7, 12, 16].forEach((step, i) => breathe(desk, { freq: semitone(ROOT + step), when: now + i * 0.14, length: 3.4, gain: 0.045, pan: (i - 1.5) * 0.25, room: 0.6 }, 0.24))
  })
}

export function folded() {
  play((desk) => {
    // A tape running back into its case.
    const now = desk.ctx.currentTime
    hiss(desk, { colour: 'pink', freq: 900, to: 2600, q: 1.1, gain: 0.12, attack: 0.03, decay: 0.12, room: 0.1 })
    tone(desk, { freq: 392, to: 294, gain: 0.07, attack: 0.012, decay: 0.14, when: now + 0.09, room: 0.2 })
  })
}

export function missed() {
  play((desk) => {
    hiss(desk, { colour: 'pink', freq: 2400, gain: 0.1, attack: 0.004, decay: 0.03 })
    tone(desk, { freq: 186, to: 156, gain: 0.12, attack: 0.012, decay: 0.2 })
  })
}

export function finale(off: number) {
  play((desk) => {
    const now = desk.ctx.currentTime + 0.05
    const run = off < 2 ? [0, 2, 4, 5, 7, 9] : [0, 1, 2, 4, 5]
    run.forEach((n, i) => mellow(desk, { freq: degree(ROOT, major5, n), gain: 0.09, when: now + i * 0.17, pan: (i - 2) * 0.18, room: 0.7 }, 2))
    ;[-12, -5, 4, 7].forEach((step, i) => breathe(desk, { freq: semitone(ROOT + step), when: now + 0.2 + i * 0.12, length: 7, gain: 0.05, room: 0.6 }, 0.22))
  })
}

/** An unhurried afternoon at a table by the window. */
export function startMusic() {
  return whenSoundStarts((desk) => {
    const music = soothe(desk, {
      root: ROOT - 12,
      chords: [
        [0, 7, 11, 16],
        [-3, 4, 12, 14],
        [-7, 5, 9, 16],
        [-5, 2, 9, 14],
      ],
      slow: 8.5,
      gain: 0.046,
      hum: 0.036,
      air: 0.014,
      glow: { gain: 0.02, rest: [1.6, 4.4], lift: 12 },
      open: 0.56,
    })
    return () => music.stop()
  })
}

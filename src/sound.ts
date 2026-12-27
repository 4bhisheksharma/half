import { compose, type Tune } from './kit/compose.ts'
import { bell, degree, major5, pluck, semitone, tick } from './kit/instruments.ts'
import { clamp, seeded } from './kit/maths.ts'
import { everyBeat, hiss, place, play, setUpSound, tone, whenSoundStarts, type Desk } from './kit/sound.ts'

// A small bright room.
setUpSound({ tail: 1.1, brightness: 0.55 })

const ROOT = -4

export const press = () => play((desk) => tick(desk))

/** Paper meeting the table. */
export function land() {
  play((desk) => {
    hiss(desk, { colour: 'pink', filter: 'lowpass', freq: 1500, to: 380, gain: 0.34, attack: 0.003, decay: 0.09, room: 0.12 })
    tone(desk, { freq: 150, to: 88, gain: 0.13, attack: 0.002, decay: 0.07 })
  })
}

/** Four snips along the line. Each is a scrape of the blades, then the click as they meet. */
export function snip(seconds: number, pan: number) {
  play((desk) => {
    const start = desk.ctx.currentTime + 0.01
    for (let i = 0; i < 4; i++) {
      const when = start + (i * seconds) / 4
      const move = pan + (i - 1.5) * 0.12
      hiss(desk, { filter: 'bandpass', freq: 3400 + i * 240, to: 6800, q: 1.6, gain: 0.16, attack: 0.05, decay: 0.05, when, pan: move, room: 0.1 })
      hiss(desk, { filter: 'highpass', freq: 5200, gain: 0.15, attack: 0.001, decay: 0.02, when: when + 0.1, pan: move, room: 0.14 })
      tone(desk, { freq: 3150 + i * 130, gain: 0.03, attack: 0.001, decay: 0.07, when: when + 0.1, pan: move, room: 0.2 })
      tone(desk, { freq: 5230 + i * 90, gain: 0.016, attack: 0.001, decay: 0.05, when: when + 0.1, pan: move })
    }
  })
}

/** A steady note with a slow fade, so two of them can be heard rubbing against each other. */
function hold(desk: Desk, freq: number, when: number, pan: number) {
  const { ctx } = desk
  const env = ctx.createGain()
  env.gain.setValueAtTime(0, when)
  env.gain.linearRampToValueAtTime(0.13, when + 0.02)
  env.gain.exponentialRampToValueAtTime(0.0001, when + 1.9)
  for (const [ratio, level] of [[1, 1], [2, 0.34], [3, 0.12]]) {
    const osc = ctx.createOscillator()
    osc.frequency.value = freq * ratio
    const share = ctx.createGain()
    share.gain.value = level
    osc.connect(share).connect(env)
    osc.start(when)
    osc.stop(when + 1.95)
  }
  place(desk, env, { pan, room: 0.25 })
}

/** Each part plays its own note, like two pieces of one string. Equal halves are in tune. */
export function verdict(share: number, off: number) {
  play((desk) => {
    const now = desk.ctx.currentTime + 0.02
    hiss(desk, { colour: 'pink', freq: 1300, to: 3600, q: 0.7, gain: 0.1, attack: 0.02, decay: 0.14, when: now, room: 0.15 })
    const base = semitone(ROOT + 12)
    ;[share, 1 - share].forEach((part, i) => {
      const freq = clamp(base * (0.5 / part), base / 2, base * 4)
      pluck(desk, { freq, gain: 0.3, when: now + 0.05 + i * 0.012, pan: i ? 0.35 : -0.35, room: 0.2 }, 0.997, 0.6)
      hold(desk, freq, now + 0.05, i ? 0.3 : -0.3)
    })
    if (off < 0.05) [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => bell(desk, { freq: semitone(ROOT + 12 + n), gain: 0.09, when: now + 0.5 + i * 0.075, pan: (i - 3) * 0.2, room: 0.4 }, 1.7, [1, 2.01, 3.2]))
    else if (off < 1) [12, 16, 19].forEach((n, i) => bell(desk, { freq: semitone(ROOT + 12 + n), gain: 0.07, when: now + 0.5 + i * 0.09, room: 0.35 }, 1.2, [1, 2.01, 3.2]))
    else if (off > 12) {
      // A wobbly slide down, for the really lopsided ones.
      tone(desk, { type: 'triangle', freq: semitone(ROOT + 3), to: semitone(ROOT - 4), gain: 0.16, attack: 0.03, decay: 0.5, when: now + 0.55, room: 0.2 })
      tone(desk, { type: 'triangle', freq: semitone(ROOT - 1), to: semitone(ROOT - 9), gain: 0.16, attack: 0.03, decay: 0.7, when: now + 1.05, room: 0.2 })
    }
  })
}

export function missed() {
  play((desk) => {
    hiss(desk, { filter: 'highpass', freq: 5200, gain: 0.12, attack: 0.001, decay: 0.02 })
    tone(desk, { type: 'triangle', freq: 196, to: 165, gain: 0.12, attack: 0.004, decay: 0.16 })
  })
}

export function finale(off: number) {
  play((desk) => {
    const now = desk.ctx.currentTime + 0.05
    const run = off < 2 ? [0, 2, 4, 5, 7, 10] : [0, 1, 2, 4, 5]
    run.forEach((n, i) => {
      const freq = degree(ROOT + 12, major5, n)
      pluck(desk, { freq, gain: 0.26, when: now + i * 0.1, pan: (i - 2) * 0.18, room: 0.3 }, 0.996, 0.7)
      if (i === run.length - 1) for (const add of [0, 4, 7, 12]) bell(desk, { freq: semitone(ROOT + 12 + add), gain: 0.06, when: now + i * 0.1 + 0.12, room: 0.4 }, 2, [1, 2.01, 3.2])
    })
  })
}

/** Plucked strings, a soft bass and a paper shuffle for a beat. */
export function startMusic() {
  return whenSoundStarts((desk) => {
    const out = desk.ctx.createGain()
    out.gain.value = 1.35
    out.connect(desk.bed)
    let tune: Tune = []
    let verse = 0
    const chords = [0, 0, 3, 4, 0, 2, 3, 0]
    const swing = [0.31, 0.25]
    let count = 0
    const stop = everyBeat(
      desk,
      () => swing[count % 2],
      (when, beat) => {
        count = beat
        const step = beat % 32
        if (step === 0) {
          tune = compose(seeded(verse * 17 + 5), 8, 0.62, 2, 9)
          verse = (verse + 1) % 6
        }
        const chord = chords[Math.floor(step / 4)]
        const note = tune[step]
        if (note !== null && note !== undefined) pluck(desk, { freq: degree(ROOT + 12, major5, note), gain: 0.15, when, pan: 0.22, room: 0.2, out }, 0.983, 0.62)
        if (step % 4 === 0) pluck(desk, { freq: degree(ROOT - 12, major5, chord), gain: 0.27, when, pan: -0.1, room: 0.08, out }, 0.988, 0.24)
        if (step % 4 === 2) for (const add of [2, 4]) pluck(desk, { freq: degree(ROOT, major5, chord + add), gain: 0.085, when: when + add * 0.004, pan: -0.32, room: 0.15, out }, 0.972, 0.5)
        hiss(desk, { filter: 'highpass', freq: beat % 2 ? 7200 : 5600, gain: beat % 4 === 2 ? 0.032 : 0.014, attack: 0.006, decay: beat % 4 === 2 ? 0.07 : 0.035, when, pan: 0.12, out })
      },
      0.45,
    )
    return () => {
      stop()
      out.disconnect()
    }
  })
}

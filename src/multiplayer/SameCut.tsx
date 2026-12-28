import { useEffect, useMemo, useRef, useState } from 'react'
import { clamp } from '../kit/maths.ts'
import { paperGrain, picture } from '../paper.ts'
import { createScene, round1, type Cut, type Scene } from '../scene.ts'
import * as sound from '../sound.ts'
import { Stamp } from '../Stamp.tsx'
import { itemOf } from '../things.ts'
import { ask, rule, TABLES } from '../words.ts'
import { beginsAt, type Playing } from './rooms/game.ts'
import { facing, type Seat } from './rooms/room.ts'
import { useHands, type Hands } from './rooms/useHands.ts'
import { useNow } from './rooms/useNow.ts'

/** The rules of each cut, by the level they come from: one plain, one awkward, a quarter, one that turns, and two at once. */
const LEVELS = [2, 5, 7, 12, 16]
const STEPS = LEVELS.length
/** How long there is for a cut, and how long to look at both afterwards, in milliseconds. */
const LIMIT = 20000
const LOOK = 5000
/** Somebody who ran out of time. */
const LATE = '-'

const write = ({ line: { angle, far }, tilt, share, off }: Cut) => JSON.stringify([angle, far, tilt, share, off].map((n) => Number(n.toFixed(4))))
function read(what: string): Cut | null {
  if (what === LATE) return null
  const [angle, far, tilt, share, off] = JSON.parse(what) as number[]
  return { line: { angle, far }, tilt, share, off }
}

/** Points for both, and how far off each of them was altogether. Being late counts as cutting nothing off. */
function count(hands: readonly Hands[]) {
  const total = { a: 0, b: 0 }
  const points = { a: 0, b: 0 }
  for (const hand of hands) {
    const cuts = { a: read(hand.a), b: read(hand.b) }
    const off = { a: cuts.a?.off ?? 50, b: cuts.b?.off ?? 50 }
    for (const seat of ['a', 'b'] as const) {
      total[seat] += off[seat]
      // The same to the decimal is a point for both.
      if (cuts[seat] && off[seat] <= off[facing(seat)]) points[seat]++
    }
  }
  return { total, points }
}

const sayOff = (cut: Cut | null) => (cut ? `off by ${cut.off.toFixed(1)}%` : 'out of time')

export function SameCut({ room, state, round, over, other }: Playing) {
  const { me } = room
  const { step, match, seed } = round
  const them = facing(me)
  const canvas = useRef<HTMLCanvasElement>(null)
  const hole = useRef<HTMLDivElement>(null)
  const scene = useRef<Scene>(null)
  const item = useMemo(() => itemOf(LEVELS[step - 1], seed), [step, seed])
  const hands = useHands(room, state, round)
  const now = useNow(room)
  // What this player has done in the step that's on now.
  const [own, setOwn] = useState<{ step: number; cut: Cut | null }>({ step: 0, cut: null })
  const [missed, setMissed] = useState(0)
  const [covered, setCovered] = useState(false)
  const [laid, setLaid] = useState(false)

  const key = match * 100 + step
  const played = own.step === step || (state.people[me]?.played ?? 0) >= key
  const shown = hands.length >= step
  const left = beginsAt(round) + LIMIT + 800 - now
  const begun = now >= beginsAt(round)
  const table = TABLES[(seed + step) % TABLES.length]
  const { points } = count(hands)

  const live = useRef({ step, played })
  useEffect(() => {
    live.current = { step, played }
  }, [step, played])

  useEffect(() => {
    const made = createScene(canvas.current!, hole.current!, {
      land: sound.land,
      snip: sound.snip,
      laid(on) {
        setLaid(on)
        if (on) setMissed(0)
      },
      cover(on) {
        sound.cover(on)
        setCovered(on)
      },
      missed() {
        sound.missed()
        setMissed((n) => n + 1)
      },
      cut(result) {
        const { step, played } = live.current
        if (played) return
        live.current.played = true
        const item = itemOf(LEVELS[step - 1], seed)
        sound.verdict(0.5 + (item.parts.length > 1 ? result.off / 100 : result.share - item.goal), result.off)
        setOwn({ step, cut: result })
        room.play(write(result))
      },
    })
    scene.current = made
    document.documentElement.style.setProperty('--grain', `url(${paperGrain(12).toDataURL()})`)
    return () => {
      scene.current = null
      made.dispose()
    }
  }, [room, seed])

  // Nothing is on the table until it's time.
  const ended = over !== null
  useEffect(() => {
    // After a reload, a cut that's been made can't be made again.
    const there = begun && !ended && !(live.current.played && live.current.step === step)
    scene.current?.put(there ? item : null)
    const next = step < STEPS && itemOf(LEVELS[step], seed)
    if (next) for (const { file } of next.parts) void picture(file)
  }, [item, begun, ended, step, seed])

  // Out of time: a line that's lying there is cut, and otherwise there's nothing to show.
  const late = begun && left <= 0 && !played && !ended
  useEffect(() => {
    if (!late) return
    scene.current?.cut()
    const timer = setTimeout(() => {
      if (live.current.played || live.current.step !== step) return
      live.current.played = true
      setOwn({ step, cut: null })
      scene.current?.put(null)
      sound.missed()
      room.play(LATE)
    }, 1300)
    return () => clearTimeout(timer)
  }, [late, step, room])

  // Both have cut. Look at them for a moment, then go on.
  useEffect(() => {
    if (!shown || ended) return
    const timer = setTimeout(() => {
      if (step < STEPS) return room.next(step + 1)
      const { points, total } = count(hands)
      const lead = points.a - points.b || total.b - total.a
      const won: Seat | 'draw' = lead > 0 ? 'a' : lead < 0 ? 'b' : 'draw'
      room.finish(won, [points.a, points.b, round1(total.a / STEPS), round1(total.b / STEPS)].join(' '))
    }, LOOK)
    return () => clearTimeout(timer)
  }, [shown, ended, step, hands, room])

  useEffect(() => {
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', table)
  }, [table])

  const both = shown ? hands[step - 1] : null
  const mine = both ? read(both[me]) : own.step === step ? own.cut : null
  const theirs = both ? read(both[them]) : null
  let title = ask(item)
  let note = missed ? 'That missed it. Drag all the way across.' : rule(item, covered) || 'Drag a line across it, then cut.'
  if (both) {
    const lead = (theirs?.off ?? 50) - (mine?.off ?? 50)
    title = lead > 0 ? 'You were closer' : lead < 0 ? `${other} was closer` : mine ? 'Exactly the same' : 'Too slow, both of you'
    note = `You were ${sayOff(mine)}. ${other} was ${sayOff(theirs)}.`
  } else if (played) {
    title = mine ? `Off by ${mine.off.toFixed(1)}%` : own.step === step ? 'Out of time' : 'You’ve made your cut'
    note = `Waiting for ${other}.`
  }

  return (
    <>
      <div className="cloth" style={{ backgroundColor: table }} />
      <canvas ref={canvas} className="view" aria-hidden="true" />
      <div className="game" hidden={ended || !begun}>
        <div className="words" aria-live="polite">
          <h2 key={title}>{title}</h2>
          <p key={note}>{note}</p>
        </div>
        <div className="hole" ref={hole}>
          {theirs && (
            <figure className="theirs">
              <Stamp item={item} cut={theirs} />
              <figcaption>{other}</figcaption>
            </figure>
          )}
        </div>
        <div className="fuse" hidden={played} role="timer" aria-label={`${Math.ceil(clamp(left, 0, LIMIT) / 1000)} seconds left`}>
          <i style={{ transform: `scaleX(${clamp(left / LIMIT)})` }} />
        </div>
        <div className="below" data-laid={(laid && !played) || undefined}>
          <p className="tally">
            <span className="hush">{`Cut ${step} of ${STEPS}. `}</span>
            You <b>{points[me]}</b> {other} <b>{points[them]}</b>
          </p>
          {laid && !played ? (
            <div className="choose">
              <button type="button" className="press plain" onClick={() => (sound.press(), scene.current?.clear())}>
                Remove
              </button>
              <button type="button" className="press" onClick={() => scene.current?.cut()}>
                Cut
              </button>
            </div>
          ) : (
            <p className="nth" aria-hidden="true">
              {step} of {STEPS}
            </p>
          )}
        </div>
      </div>
    </>
  )
}

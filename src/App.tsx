import { useEffect, useRef, useState } from 'react'
import { Bar } from './kit/Bar.tsx'
import { Icon } from './kit/Icon.tsx'
import { recall, remember } from './kit/memory.ts'
import { share } from './kit/share.ts'
import { Sheet } from './kit/Sheet.tsx'
import { paperGrain, picture } from './paper.ts'
import { createScene, round1, stamp, type Cut, type Scene } from './scene.ts'
import * as sound from './sound.ts'
import { itemOf, limitOf, round, type Item } from './things.ts'

const TABLES = ['#ff7f61', '#ffc742', '#4dbda6', '#7accf3', '#ffa5c5', '#bcaeff']

/** Today, where the visitor is. */
const today = () => {
  const now = new Date()
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}

interface Play {
  mode: 'today' | 'levels'
  /** Today's five. */
  day: string
  five: Item[]
  done: Cut[]
  /** Which of the five is on the table. Five means the results. */
  at: number
  level: number
  tries: number
  item: Item
  cut: Cut | null
}

interface Saved {
  day: string
  done: Cut[]
}

const levelled = (level: number, tries: number) => ({ level, tries, item: itemOf(level, tries), cut: null })

function begin(): Play {
  const day = today()
  const saved = recall<Saved | null>('five', null)
  const done = saved?.day === day ? saved.done.slice(0, 5) : []
  return { mode: 'today', day, five: round(day), done, at: done.length, ...levelled(recall('level', 1), 0) }
}

const average = (done: Cut[]) => round1(done.reduce((sum, { off }) => sum + off, 0) / (done.length || 1))

const verdicts: Array<[number, string[]]> = [
  [0.05, ['You can stop there. Nobody will ever beat that.', 'Exactly right. Scales would agree.']],
  [0.35, ['Nobody could tell the difference.', 'That’s a crumb’s difference.']],
  [1, ['You’d need scales to see it.', 'Close enough for any brother and sister.']],
  [3, ['Fair enough to share.', 'Whoever picks first wins, just about.']],
  [7, ['Someone will notice.', 'Offer them the other one, quickly.']],
  [15, ['That’s a big piece and a small piece.', 'You cut, they choose. They’ve chosen.']],
  [101, ['One of you is still hungry.', 'Hide the evidence.']],
]
const verdict = (off: number, n: number) => {
  const [, lines] = verdicts.find(([under]) => off < under)!
  return lines[n % lines.length]
}

function overall(off: number) {
  if (off < 0.8) return 'You could cut diamonds for a living.'
  if (off < 2) return 'A very steady hand.'
  if (off < 4) return 'People would trust you with the cake.'
  if (off < 8) return 'Not bad. Let someone else choose first.'
  return 'Maybe tear it next time.'
}

const PARTS: Array<[number, string]> = [
  [0.1, 'a tenth'],
  [0.2, 'a fifth'],
  [0.25, 'a quarter'],
  [1 / 3, 'a third'],
]
const partOf = (goal: number) => PARTS.find(([share]) => Math.abs(share - goal) < 0.01)?.[1]

function ask({ parts, goal, name }: Item) {
  if (parts.length > 1) return 'Cut both in half at once'
  const part = partOf(goal)
  return part ? `Cut ${part} off ${name}` : `Cut ${name} in half`
}

/** What's different about this one, if anything is. */
function rule({ parts, goal, pin, spin, hide }: Item, covered: boolean) {
  const says: string[] = []
  if (parts.length > 1) says.push('One straight cut. There’s always a way.')
  else if (partOf(goal)) says.push(`One piece should be ${partOf(goal)} of it.`)
  if (hide) says.push(covered ? 'Now cut it from memory.' : 'Look closely before it’s covered.')
  if (pin) says.push('Cut through the pin.')
  if (spin) says.push('It won’t keep still.')
  return says.join(' ')
}

function Stamp({ item, cut }: { item: Item; cut: Cut }) {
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

export default function App() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const hole = useRef<HTMLDivElement>(null)
  const scene = useRef<Scene>(null)
  const [play, setPlay] = useState(begin)
  // The same again, for the scene to look at when something is cut.
  const live = useRef(play)
  const [missed, setMissed] = useState(0)
  const [covered, setCovered] = useState(false)
  // The scissors are on the table, waiting.
  const [laid, setLaid] = useState(false)
  const [sheet, setSheet] = useState<'about' | 'levels' | null>(null)
  const [shared, setShared] = useState('')
  const [best, setBest] = useState(() => recall<number | null>('best', null))
  // How far the ladder has been climbed, and the closest cut on each rung.
  const [reached, setReached] = useState(() => recall('reached', 1))
  const [closest, setClosest] = useState(() => recall<Record<string, number>>('closest', {}))
  const [touch] = useState(() => matchMedia('(pointer: coarse)').matches)

  const { mode, five, done, at, level } = play
  const climbing = mode === 'levels'
  const item: Item | undefined = climbing ? play.item : five[at]
  const cut: Cut | null = climbing ? play.cut : (done[at] ?? null)
  const limit = limitOf(level)
  const passed = climbing && cut !== null && cut.off <= limit
  const mean = average(done)
  const table = TABLES[(climbing ? level + 2 : at + five[0].seed) % TABLES.length]

  useEffect(() => sound.startMusic(), [])

  useEffect(() => {
    live.current = play
  }, [play])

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
        const { mode, level, five, at, day } = live.current
        const item = mode === 'levels' ? live.current.item : five[at]
        sound.verdict(0.5 + (item.parts.length > 1 ? result.off / 100 : result.share - item.goal), result.off)
        setMissed(0)
        if (mode === 'today') {
          const done = [...live.current.done, result]
          remember('five', { day, done })
          setPlay((play) => ({ ...play, done }))
          return
        }
        setPlay((play) => ({ ...play, cut: result }))
        if (result.off > limitOf(level)) return
        // Close enough: the next level is open.
        sound.passed()
        const far = Math.max(recall('reached', 1), level + 1)
        const all = recall<Record<string, number>>('closest', {})
        const now = { ...all, [level]: Math.min(result.off, all[level] ?? 100) }
        remember('reached', far)
        remember('closest', now)
        setReached(far)
        setClosest(now)
      },
    })
    scene.current = made
    document.documentElement.style.setProperty('--grain', `url(${paperGrain(12).toDataURL()})`)
    return () => {
      scene.current = null
      made.dispose()
    }
  }, [])

  useEffect(() => {
    scene.current?.put(item ?? null)
    const next = mode === 'today' && five[at + 1]
    if (next) for (const { file } of next.parts) void picture(file)
  }, [item, five, at, mode])

  useEffect(() => {
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', table)
  }, [table])

  function next() {
    sound.press()
    setCovered(false)
    setPlay({ ...play, at: at + 1 })
    if (at === 4) {
      sound.finale(mean)
      if (best === null || mean < best) {
        setBest(mean)
        remember('best', mean)
      }
    }
  }

  function climb(to: number, tries = 0) {
    sound.press()
    setMissed(0)
    setCovered(false)
    setSheet(null)
    setShared('')
    remember('level', to)
    setPlay({ ...play, mode: 'levels', ...levelled(to, tries) })
  }

  function daily() {
    sound.press()
    setMissed(0)
    setCovered(false)
    setPlay({ ...play, mode: 'today' })
  }

  async function send(text: string) {
    const how = await share(text, location.href.split('#')[0])
    setShared(how === 'copied' ? 'Copied' : how === 'shared' ? 'Shared' : '')
  }
  const sendFive = () => {
    const top = done.reduce((low, { off }, i) => (off < done[low].off ? i : low), 0)
    return send(`I cut today’s five things on Half and was off by ${mean.toFixed(1)}% on average. My best was ${five[top].name}, off by ${done[top].off.toFixed(1)}%.`)
  }

  let note = ''
  if (item && !cut) {
    if (missed) note = 'That missed it. Drag all the way across.'
    else note = [rule(item, covered), climbing && `Stay within ${limit}%.`].filter(Boolean).join(' ') || 'Drag a line across it. You can move it before you cut.'
  } else if (cut && item) note = climbing ? (passed ? `${verdict(cut.off, item.seed)} You’re through.` : `It had to be within ${limit}%. Here’s where it should have gone.`) : verdict(cut.off, item.seed)

  return (
    <div className="page" style={{ backgroundColor: table }}>
      <canvas ref={canvas} className="view" aria-hidden="true" />
      <Bar name="Half">
        <button type="button" className="mode" onClick={() => (climbing ? daily() : climb(level, play.tries))}>
          {climbing ? (
            <>
              Today<span className="wide">’s five</span>
            </>
          ) : (
            'Levels'
          )}
        </button>
        <button type="button" className="tool" aria-label="About" title="About" onClick={() => setSheet('about')}>
          <Icon name="help" />
        </button>
      </Bar>

      <main className="game" hidden={!item}>
        <div className="words" aria-live="polite">
          <h2 key={`${mode} ${at} ${level} ${play.tries} ${Boolean(cut)}`}>{cut ? (cut.off < 0.05 ? 'Perfect' : `Off by ${cut.off.toFixed(1)}%`) : item && ask(item)}</h2>
          <p key={note}>{note}</p>
        </div>
        <div className="hole" ref={hole} />
        <div className="below" data-laid={laid || undefined}>
          {climbing ? (
            <button type="button" className="rung" onClick={() => (sound.press(), setSheet('levels'))}>
              Level {level}
            </button>
          ) : (
            <ol className="score" aria-label="Your cuts so far">
              {five.map((one, i) => (
                <li key={one.name} className={done[i] ? 'done' : i === at ? 'now' : ''} aria-label={done[i] ? `${one.name}, off by ${done[i].off.toFixed(1)}%` : 'Not cut yet'}>
                  {done[i]?.off.toFixed(1)}
                </li>
              ))}
            </ol>
          )}
          {laid && !cut && (
            <div className="choose">
              <button type="button" className="press plain" onClick={() => (sound.press(), scene.current?.clear())}>
                Remove
              </button>
              <button type="button" className="press" onClick={() => scene.current?.cut()}>
                Cut
              </button>
            </div>
          )}
          {cut && (
            <button type="button" className="press" autoFocus={!touch} onClick={() => (climbing ? (passed ? climb(level + 1) : climb(level, play.tries + 1)) : next())}>
              {climbing ? (passed ? 'Next level' : 'Try again') : at === 4 ? 'See all five' : 'Next'}
            </button>
          )}
        </div>
      </main>

      {!item && (
        <section className="results">
          <div className="words" aria-live="polite">
            <h2>Off by {mean.toFixed(1)}%</h2>
            <p>
              That’s your average. {overall(mean)} {best !== null && (mean <= best ? 'It’s your best day so far.' : `Your best day is ${best.toFixed(1)}%.`)}
            </p>
          </div>
          <ol className="five">
            {five.map((one, i) => (
              <li key={one.name}>
                <Stamp item={one} cut={done[i]} />
                <b>{done[i].off.toFixed(1)}%</b>
              </li>
            ))}
          </ol>
          <div className="buttons">
            <button type="button" className="press" autoFocus={!touch} onClick={() => climb(level, play.tries)}>
              {level > 1 ? `Go on to level ${level}` : 'Play the levels'}
            </button>
            <button type="button" className="press plain" onClick={sendFive}>
              {shared || 'Share'}
            </button>
          </div>
          <p className="later">Everyone gets the same five each day. There’ll be five new ones tomorrow.</p>
        </section>
      )}

      <Sheet open={sheet === 'about'} title="How it works" onClose={() => setSheet(null)}>
        <p>Drag a line across the thing on the table. Move it by either end or slide it along, then press Cut. If you didn’t mean to put it there, press Remove. The pieces don’t have to match, they only have to be the right size.</p>
        <p>The score is how far you were from the size you were asked for, measured from about 40,000 tiny squares of paper. The dashes show where the cut should have been.</p>
        <p>There are five things to cut each day, the same for everyone. The levels go on for as long as you do. They bring in quarters and tenths, a pin to cut through, things that turn while you aim, a napkin that hides them, and two things to halve with one cut. How close you have to be gets tighter all the way.</p>
        <p>Halving two things with one straight cut sounds like luck, but there’s always a line that does it. Mathematicians call it the ham sandwich theorem.</p>
        <p>Listen to the cut as well. Each piece plays a note, and the closer you are, the closer they are in tune.</p>
        <p>On a keyboard, use the arrow keys to turn and move the line, Enter to cut and Escape to put the scissors away.</p>
      </Sheet>

      <Sheet open={sheet === 'levels'} title="Levels" onClose={() => setSheet(null)}>
        <ol className="levels">
          {Array.from({ length: Math.max(reached, level) }, (_, i) => i + 1).map((n) => (
            <li key={n}>
              <button type="button" aria-current={n === level} aria-label={`Level ${n}, within ${limitOf(n)}%${closest[n] === undefined ? '' : `, your closest ${closest[n].toFixed(1)}%`}`} onClick={() => climb(n)}>
                <b>{n}</b>
                <small>{closest[n] === undefined ? 'New' : `${closest[n].toFixed(1)}%`}</small>
              </button>
            </li>
          ))}
        </ol>
        <button type="button" className="press" onClick={() => send(`I’m on level ${Math.max(reached, level)} of Half, where you cut things to size by eye. It wants me within ${limitOf(Math.max(reached, level))}%.`)}>
          {shared || 'Share how far you are'}
        </button>
      </Sheet>
    </div>
  )
}

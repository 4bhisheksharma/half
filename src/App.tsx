import { useEffect, useRef, useState } from 'react'
import { Bar } from './kit/Bar.tsx'
import { Icon } from './kit/Icon.tsx'
import { recall, remember } from './kit/memory.ts'
import { share } from './kit/share.ts'
import { Sheet } from './kit/Sheet.tsx'
import type { Line } from './cut.ts'
import { picture } from './paper.ts'
import { createScene, round1, stamp, type Cut, type Scene } from './scene.ts'
import * as sound from './sound.ts'
import { round, type Item } from './things.ts'

const TABLES = ['#ff7f61', '#ffc742', '#4dbda6', '#7accf3', '#ffa5c5', '#bcaeff']

/** Today, where the visitor is. */
const today = () => {
  const now = new Date()
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}

interface Round {
  /** The date for today's five, or null for extra ones. */
  day: string | null
  items: Item[]
  done: Cut[]
}

interface Saved {
  day: string
  done: Cut[]
}

function begin(): Round {
  const day = today()
  const saved = recall<Saved | null>('today', null)
  return { day, items: round(day), done: saved?.day === day ? saved.done.slice(0, 5) : [] }
}

const average = (done: Cut[]) => round1(done.reduce((sum, { off }) => sum + off, 0) / (done.length || 1))

const verdicts: Array<[number, string[]]> = [
  [0.05, ['You can stop there. Nobody will ever beat that.', 'Exactly half. Scales would agree.']],
  [0.35, ['Nobody could tell which is bigger.', 'That’s a crumb’s difference.']],
  [1, ['You’d need scales to see it.', 'Close enough for any brother and sister.']],
  [3, ['Fair enough to share.', 'Whoever picks first wins, just about.']],
  [7, ['Someone will notice.', 'Offer them the other one, quickly.']],
  [15, ['That’s a big half and a small half.', 'You cut, they choose. They’ve chosen.']],
  [51, ['That’s a slice, not a half.', 'One of you is still hungry.']],
]
const verdict = (off: number, n: number) => {
  const [, lines] = verdicts.find(([under]) => off < under)!
  return lines[n % lines.length]
}

function overall(off: number) {
  if (off < 0.5) return 'You could cut diamonds for a living.'
  if (off < 1.5) return 'A very steady hand.'
  if (off < 3) return 'People would trust you with the cake.'
  if (off < 6) return 'Not bad. Let someone else choose first.'
  return 'Maybe tear it next time.'
}

function Stamp({ item, line }: { item: Item; line: Line }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const draw = () => void stamp(canvas, item, line)
    const watcher = new ResizeObserver(draw)
    watcher.observe(canvas)
    return () => watcher.disconnect()
  }, [item, line])
  return <canvas ref={ref} aria-hidden="true" />
}

export default function App() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const hole = useRef<HTMLDivElement>(null)
  const scene = useRef<Scene>(null)
  const [game, setGame] = useState(begin)
  // Which of the five is on the table. Five means the results.
  const [at, setAt] = useState(() => game.done.length)
  const [missed, setMissed] = useState(0)
  const [about, setAbout] = useState(false)
  const [shared, setShared] = useState('')
  const [best, setBest] = useState(() => recall<number | null>('best', null))
  const [touch] = useState(() => matchMedia('(pointer: coarse)').matches)

  const item = game.items[at] as Item | undefined
  const cut = game.done[at] as Cut | undefined
  const mean = average(game.done)
  const table = TABLES[(game.items.slice(0, at).length + game.items[0].seed) % TABLES.length]

  useEffect(() => sound.startMusic(), [])

  useEffect(() => {
    const made = createScene(canvas.current!, hole.current!, {
      land: sound.land,
      snip: sound.snip,
      missed() {
        sound.missed()
        setMissed((n) => n + 1)
      },
      cut(result) {
        sound.verdict(result.share, result.off)
        setMissed(0)
        setGame((game) => {
          const done = [...game.done, result]
          if (game.day) remember('today', { day: game.day, done })
          return { ...game, done }
        })
      },
    })
    scene.current = made
    return () => {
      scene.current = null
      made.dispose()
    }
  }, [])

  useEffect(() => {
    scene.current?.put(item ?? null)
    const next = game.items[at + 1]
    if (next) void picture(next.file)
  }, [item, game.items, at])

  useEffect(() => {
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', table)
  }, [table])

  function next() {
    sound.press()
    setAt(at + 1)
    if (at === 4) {
      sound.finale(mean)
      if (best === null || mean < best) {
        setBest(mean)
        remember('best', mean)
      }
    }
  }

  function more() {
    sound.press()
    setShared('')
    setGame({ day: null, items: round(String(Math.random())), done: [] })
    setAt(0)
  }

  async function send() {
    const top = game.done.reduce((low, { off }, i) => (off < game.done[low].off ? i : low), 0)
    const text = `I cut ${game.day ? 'today’s five things' : 'five things'} in half and was off by ${mean.toFixed(1)}% on average. My best was ${game.items[top].name}, off by ${game.done[top].off.toFixed(1)}%.`
    const how = await share(text, location.href.split('#')[0])
    setShared(how === 'copied' ? 'Copied' : how === 'shared' ? 'Shared' : '')
  }

  let note = ''
  if (item && !cut) {
    if (missed) note = 'You missed it. Drag all the way across, then let go.'
    else if (item.pin) note = 'This time the cut has to go through the pin.'
    else if (at === 0) note = 'Drag a line across it, then let go.'
  } else if (cut) note = verdict(cut.off, at + (item?.seed ?? 0))

  return (
    <div className="page" style={{ backgroundColor: table }}>
      <canvas ref={canvas} className="view" aria-hidden="true" />
      <Bar name="Half">
        <button type="button" className="tool" aria-label="About" title="About" onClick={() => setAbout(true)}>
          <Icon name="help" />
        </button>
      </Bar>

      <main className="game" hidden={!item}>
        <div className="words" aria-live="polite">
          <h2 key={`${at} ${Boolean(cut)}`}>{cut ? cut.off < 0.05 ? 'Perfect' : `Off by ${cut.off.toFixed(1)}%` : `Cut ${item?.name} in half`}</h2>
          <p key={note}>{note}</p>
        </div>
        <div className="hole" ref={hole} />
        <div className="below">
          <ol className="score" aria-label="Your cuts so far">
            {game.items.map((one, i) => (
              <li key={one.file} className={game.done[i] ? 'done' : i === at ? 'now' : ''} aria-label={game.done[i] ? `${one.name}, off by ${game.done[i].off.toFixed(1)}%` : 'Not cut yet'}>
                {game.done[i]?.off.toFixed(1)}
              </li>
            ))}
          </ol>
          {cut && (
            <button type="button" className="press" autoFocus={!touch} onClick={next}>
              {at === 4 ? 'See all five' : 'Next'}
            </button>
          )}
        </div>
      </main>

      {!item && (
        <section className="results">
          <div className="words" aria-live="polite">
            <h2>Off by {mean.toFixed(1)}%</h2>
            <p>
              That’s your average. {overall(mean)} {best !== null && (mean <= best ? 'It’s your best round so far.' : `Your best round is ${best.toFixed(1)}%.`)}
            </p>
          </div>
          <ol className="five">
            {game.items.map((one, i) => (
              <li key={one.file}>
                <Stamp item={one} line={game.done[i].line} />
                <b>{game.done[i].off.toFixed(1)}%</b>
              </li>
            ))}
          </ol>
          <div className="buttons">
            <button type="button" className="press" autoFocus={!touch} onClick={more}>
              Cut five more
            </button>
            <button type="button" className="press plain" onClick={send}>
              {shared || 'Share'}
            </button>
          </div>
          <p className="later">{game.day ? 'Everyone gets the same five each day. There’ll be five new ones tomorrow.' : 'These were extras. Today’s five are the same for everyone.'}</p>
        </section>
      )}

      <Sheet open={about} title="How it works" onClose={() => setAbout(false)}>
        <p>Drag a line across the thing on the table and let go. The two halves don’t have to match, they only have to be the same size.</p>
        <p>The score is how far the bigger piece is over 50%, measured from about 40,000 tiny squares of paper. The dashes show where half would have been.</p>
        <p>Listen to the cut as well. Each piece plays a note, and the closer they are in size, the closer they are in tune.</p>
        <p>There are five things to cut each day. The last two have a pin in them, and the cut has to go through it. There’s always a way to do it.</p>
        <p>On a keyboard, use the arrow keys to turn and move the line, and Enter to cut.</p>
      </Sheet>
    </div>
  )
}

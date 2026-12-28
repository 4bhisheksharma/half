import { between, pick, seeded, type Random } from './kit/maths.ts'

/** The picture's file name, what to call it, and how awkward it is to halve, from 1 to 3. */
const things: ReadonlyArray<readonly [string, string, 1 | 2 | 3]> = [
  ['cookie', 'the biscuit', 1],
  ['dumpling', 'the momo', 1],
  ['watermelon', 'the watermelon', 1],
  ['peach', 'the peach', 1],
  ['red-apple', 'the apple', 1],
  ['star', 'the star', 1],
  ['mushroom', 'the toadstool', 1],
  ['hamburger', 'the burger', 1],
  ['doughnut', 'the doughnut', 1],
  ['pretzel', 'the pretzel', 1],
  ['crown', 'the crown', 1],
  ['waffle', 'the waffle', 1],
  ['cupcake', 'the cupcake', 1],
  ['gem-stone', 'the diamond', 1],
  ['bell', 'the bell', 1],
  ['t-shirt', 'the T-shirt', 1],
  ['onion', 'the onion', 1],
  ['strawberry', 'the strawberry', 1],
  ['pancakes', 'the pancakes', 1],
  ['sandwich', 'the sandwich', 1],
  ['pizza', 'the pizza', 2],
  ['pear', 'the pear', 2],
  ['avocado', 'the avocado', 2],
  ['croissant', 'the croissant', 2],
  ['teapot', 'the teapot', 2],
  ['eggplant', 'the aubergine', 2],
  ['cheese-wedge', 'the cheese', 2],
  ['hiking-boot', 'the boot', 2],
  ['soft-ice-cream', 'the ice cream', 2],
  ['bread', 'the bread', 2],
  ['cactus', 'the cactus', 2],
  ['light-bulb', 'the light bulb', 2],
  ['tent', 'the tent', 2],
  ['top-hat', 'the hat', 2],
  ['billed-cap', 'the cap', 2],
  ['broccoli', 'the broccoli', 2],
  ['carrot', 'the carrot', 2],
  ['umbrella', 'the umbrella', 2],
  ['lollipop', 'the lollipop', 2],
  ['taco', 'the taco', 2],
  ['sailboat', 'the boat', 2],
  ['puzzle-piece', 'the puzzle piece', 2],
  ['anchor', 'the anchor', 2],
  ['backpack', 'the backpack', 2],
  ['hot-beverage', 'the cup of tea', 2],
  ['shortcake', 'the slice of cake', 2],
  ['mango', 'the mango', 2],
  ['jeans', 'the jeans', 2],
  ['banana', 'the banana', 3],
  ['guitar', 'the guitar', 3],
  ['hot-pepper', 'the chilli', 3],
  ['saxophone', 'the saxophone', 3],
  ['violin', 'the violin', 3],
  ['trumpet', 'the trumpet', 3],
  ['key', 'the key', 3],
  ['kite', 'the kite', 3],
  ['boomerang', 'the boomerang', 3],
  ['crescent-moon', 'the moon', 3],
  ['axe', 'the axe', 3],
  ['banjo', 'the banjo', 3],
  ['running-shoe', 'the shoe', 3],
  ['cherries', 'the cherries', 3],
  ['grapes', 'the grapes', 3],
  ['telephone-receiver', 'the phone', 3],
  ['rocket', 'the rocket', 3],
  ['magnet', 'the magnet', 3],
  ['scissors', 'the scissors', 3],
  ['roller-skate', 'the roller skate', 3],
  ['cooking', 'the frying pan', 3],
  ['postal-horn', 'the horn', 3],
  ['spiral-shell', 'the shell', 3],
  ['yo-yo', 'the yo-yo', 3],
]

export interface Part {
  file: string
  /** How far it's turned, in radians. */
  turn: number
  /** Where its middle is, and how big it is. One unit is the whole picture. */
  x: number
  y: number
  size: number
}

export interface Item {
  /** One thing, or two that have to be halved with the same cut. */
  parts: Part[]
  /** What to call it. */
  name: string
  /** The share to cut off. It's a half, unless something else is asked for. */
  goal: number
  /** Whether the cut has to go through a drawing pin. */
  pin: boolean
  /** How fast it turns while you aim, in radians a second. */
  spin: number
  /** After how many seconds a napkin covers it. Nothing covers it if this is 0. */
  hide: number
  /** Decides where the pin goes. */
  seed: number
}

type Awkward = 1 | 2 | 3

interface Rule {
  /** How awkward the thing is, or both things. */
  kind: Awkward
  goal?: number
  pin?: boolean
  spin?: number
  hide?: number
  pair?: boolean
}

function lay(random: Random, rule: Rule, used = new Set<string>()): Item {
  const take = () => {
    const [file, name] = pick(random, things.filter(([other, , k]) => k === rule.kind && !used.has(other)))
    used.add(file)
    return { file, name, turn: between(random, -0.45, 0.45) }
  }
  const one = take()
  const rest = { goal: rule.goal ?? 0.5, pin: rule.pin ?? false, spin: (rule.spin ?? 0) * (random() < 0.5 ? -1 : 1), hide: rule.hide ?? 0, seed: Math.floor(random() * 1e9) }
  if (!rule.pair) return { ...rest, parts: [{ file: one.file, turn: one.turn, x: 0, y: 0, size: 1 }], name: one.name }
  // Side by side, one a little higher than the other.
  const other = take()
  const lean = between(random, 0.55, 0.95) * (random() < 0.5 ? -1 : 1)
  const [x, y] = [Math.cos(lean) * 0.33, Math.sin(lean) * 0.33]
  return {
    ...rest,
    parts: [
      { file: one.file, turn: one.turn, x: -x, y: -y, size: 0.58 },
      { file: other.file, turn: other.turn, x, y, size: 0.58 },
    ],
    name: `${one.name} and ${other.name}`,
  }
}

/** Five things to cut, each one harder than the last. The same day always gives the same five. */
export function round(day: string): Item[] {
  const random = seeded(day)
  const used = new Set<string>()
  const surprise = pick<Rule>(random, [
    { kind: 1, goal: 0.25 },
    { kind: 2, goal: 1 / 3 },
    { kind: 2, spin: 0.35 },
    { kind: 2, hide: 2.2 },
  ])
  return ([{ kind: 1 }, { kind: 3 }, { kind: 2, pin: true }, surprise, { kind: 1, pair: true }] as const).map((rule) => lay(random, rule, used))
}

/** The first levels bring in one new rule at a time. */
const LADDER: Rule[] = [
  { kind: 1 },
  { kind: 1 },
  { kind: 2 },
  { kind: 1, pin: true },
  { kind: 3 },
  { kind: 2, pin: true },
  { kind: 1, goal: 0.25 },
  { kind: 2, goal: 1 / 3 },
  { kind: 3 },
  { kind: 1, spin: 0.3 },
  { kind: 3, pin: true },
  { kind: 2, spin: 0.45 },
  { kind: 1, hide: 2.2 },
  { kind: 2, goal: 0.2 },
  { kind: 2, hide: 1.8 },
  { kind: 1, pair: true },
  { kind: 1, goal: 1 / 3, spin: 0.35 },
  { kind: 2, pair: true },
  { kind: 2, hide: 1.6, pin: true },
  { kind: 3, spin: 0.7 },
  { kind: 3, pair: true },
  { kind: 2, goal: 0.1 },
  { kind: 2, hide: 1.6, spin: 0.35 },
  { kind: 2, pair: true, spin: 0.3 },
]

/** After those, every level mixes two rules, and they get faster. */
const MIXES: Rule[] = [
  { kind: 3, goal: 0.25, spin: 0.5 },
  { kind: 3, hide: 1.5, pin: true },
  { kind: 3, pair: true, spin: 0.35 },
  { kind: 3, hide: 1.4, goal: 1 / 3 },
  { kind: 3, pin: true, spin: 0.6 },
  { kind: 3, pair: true, hide: 1.8 },
  { kind: 3, goal: 0.2, spin: 0.6 },
  { kind: 3, hide: 1.4, spin: 0.5 },
]

function ruleOf(level: number): Rule {
  if (level <= LADDER.length) return LADDER[level - 1]
  const past = level - LADDER.length - 1
  const mix = MIXES[past % MIXES.length]
  const haste = 1 + past * 0.02
  return { ...mix, spin: mix.spin && Math.min(1.6, mix.spin * haste), hide: mix.hide && Math.max(0.7, mix.hide / haste) }
}

/** Something to cut on a level. Every try gives something else, so nobody can learn the answer. */
export const itemOf = (level: number, tries: number) => lay(seeded(`level ${level} try ${tries}`), ruleOf(level))

/** How far off a cut may be, in percent. */
export function limitOf(level: number): number {
  const { goal = 0.5, pair, hide, spin } = ruleOf(level)
  const base = (3 + 9 * Math.exp((1 - level) / 9)) * 0.985 ** Math.max(0, level - LADDER.length)
  const eased = base * (0.35 + 1.3 * goal) * (pair ? 1.3 : 1) * (hide ? 1.2 : 1) * (spin ? 1.1 : 1)
  return Math.max(1, Math.round(eased * 2) / 2)
}

export const files = things.map(([file]) => file)

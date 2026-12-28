import type { Item } from './things.ts'

/** The colours of the table. */
export const TABLES = ['#ff7f61', '#ffc742', '#4dbda6', '#7accf3', '#ffa5c5', '#bcaeff']

const PARTS: Array<[number, string]> = [
  [0.1, 'a tenth'],
  [0.2, 'a fifth'],
  [0.25, 'a quarter'],
  [1 / 3, 'a third'],
]
const partOf = (goal: number) => PARTS.find(([share]) => Math.abs(share - goal) < 0.01)?.[1]

/** What to do with the thing on the table. */
export function ask({ parts, goal, name }: Item) {
  if (parts.length > 1) return 'Cut both in half at once'
  const part = partOf(goal)
  return part ? `Cut ${part} off ${name}` : `Cut ${name} in half`
}

/** What's different about this one, if anything is. */
export function rule({ parts, goal, pin, spin, hide }: Item, covered: boolean) {
  const says: string[] = []
  if (parts.length > 1) says.push('One straight cut. There’s always a way.')
  else if (partOf(goal)) says.push(`One piece should be ${partOf(goal)} of it.`)
  if (hide) says.push(covered ? 'Now cut it from memory.' : 'Look closely before it’s covered.')
  if (pin) says.push('Cut through the pin.')
  if (spin) says.push('It won’t keep still.')
  return says.join(' ')
}

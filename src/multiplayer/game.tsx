import * as sound from '../sound.ts'
import type { Versus } from './rooms/game.ts'
import { SameCut } from './SameCut.tsx'

export const game: Versus = {
  id: 'half',
  name: 'Half',
  title: 'Whose cut is closer?',
  says: 'You both cut the same thing, and see each other’s cut afterwards.',
  how: (
    <>
      <p>There are five things to cut. You both get the same one at the same time, and you have 20 seconds for each.</p>
      <p>Drag a line across it and let go to cut. To undo, pull it back before you let go. If time runs out, it’s cut where your line is.</p>
      <p>Whoever is closer to the right size gets the point. The same to the decimal is a point for both. If you’re level after five, the steadier hand wins.</p>
      <p>Neither of you can see the other’s cut until you’ve both made one.</p>
    </>
  ),
  ending({ how, won }, _, me, other) {
    if (how === 'gone') return { title: 'Stopped halfway', text: `${other} lost the connection, so nobody won.` }
    const [a, b, offA, offB] = how.split(' ').map(Number)
    const [mine, theirs, off, offTheirs] = me === 'a' ? [a, b, offA, offB] : [b, a, offB, offA]
    const text = `You were off by ${off.toFixed(1)}% on average, and ${other} by ${offTheirs.toFixed(1)}%.`
    if (won === 'draw') return { title: `${mine}–${theirs}, nothing in it`, text }
    return { title: won === me ? `You won ${mine}–${theirs}` : `${other} won ${theirs}–${mine}`, text }
  },
  Play: SameCut,
  press: sound.press,
  start: sound.startMusic,
}

import { Steps } from '../kit/Help.tsx'
import * as sound from '../sound.ts'
import type { Versus } from './rooms/game.ts'
import { SameCut } from './SameCut.tsx'

export const game: Versus = {
  id: 'half',
  name: 'Half',
  title: 'Whose cut is closer?',
  says: 'You both cut the same thing, and see each other’s cut afterwards.',
  how: (
    <Steps
      steps={[
        ['Cut', 'Drag a line across the shape and let go. Pull it back first to undo.'],
        ['Be quick', 'You both get the same five shapes, with 20 seconds for each.'],
        ['Win', 'Whoever is closer to the right size gets the point.'],
        ['No peeking', 'You see each other’s cut once you’ve both made one.'],
      ]}
    />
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

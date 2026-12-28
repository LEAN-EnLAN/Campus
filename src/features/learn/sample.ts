import type { Verdict } from '@/domain/lesson'

/**
 * One lesson written by hand, to try how it feels before choosing who teaches. It is a
 * script, and the screen says so: what each option gets back is already here.
 */
export const SAMPLE_TOPIC = 'Límites que dan 0/0'

interface Scene {
  ask: string
  /** Per option: how right it is and what it is told. */
  replies: [Verdict, string][]
  hint: string
  /** Which one of the plan it asks about. The exercise at the end of it uses them all. */
  idea: number | null
  /** What to go over when this one is missed. */
  review: string
}

const SCENES: Scene[] = [
  {
    ask: [
      'Mirá esta función cerca de $x = 2$:',
      '',
      '$$f(x) = \\frac{x^2 - 4}{x - 2}$$',
      '',
      'PREGUNTA: Si reemplazás $x$ por 2, ¿qué te queda?',
      'A) 0',
      'B) $\\frac{0}{0}$',
      'C) 4',
    ].join('\n'),
    replies: [
      ['casi', 'Arriba sí da 0. Pero abajo también, $2 - 2 = 0$, y dividir por 0 no se puede.'],
      ['bien', 'Eso. En $x = 2$ justo la función no existe.'],
      [
        'casi',
        '4 es a donde se acerca, ya vas a ver por qué. En 2 justo queda $\\frac{0}{0}$.',
      ],
    ],
    hint: 'Hacé la cuenta de arriba y la de abajo por separado: $2^2 - 4$ y $2 - 2$.',
    idea: 1,
    review: 'Reconocer un 0/0',
  },
  {
    ask: [
      'El límite no pregunta qué pasa **en** 2: pregunta qué pasa **cerca**. Para verlo conviene escribir lo de arriba como un producto.',
      '',
      'PREGUNTA: ¿Cuál de estos productos es $x^2 - 4$?',
      'A) $(x - 2)(x - 2)$',
      'B) $(x - 4)(x + 1)$',
      'C) $(x - 2)(x + 2)$',
    ].join('\n'),
    replies: [
      [
        'mal',
        'Multiplicalo: $(x-2)(x-2) = x^2 - 4x + 4$. Sobra el $-4x$. Con $(x-2)(x+2)$ las $x$ del medio se cancelan.',
      ],
      [
        'mal',
        'Multiplicalo: $(x-4)(x+1) = x^2 - 3x - 4$. Sobra el $-3x$. Es una diferencia de cuadrados: $(x-2)(x+2)$.',
      ],
      ['bien', 'Diferencia de cuadrados: $a^2 - b^2 = (a - b)(a + b)$.'],
    ],
    hint: 'Es una resta de dos cuadrados: $x^2$ y $2^2$.',
    idea: 2,
    review: 'Diferencia de cuadrados',
  },
  {
    ask: [
      'Entonces, para todo $x$ que no sea 2:',
      '',
      '$$\\frac{(x - 2)(x + 2)}{x - 2} = x + 2$$',
      '',
      'PREGUNTA: Cuando $x$ se acerca a 2, ¿a cuánto se acerca $f(x)$?',
      'A) A 4',
      'B) A 2',
      'C) No tiene límite',
    ].join('\n'),
    replies: [
      ['bien', 'Eso: $2 + 2 = 4$. En el gráfico es una recta con un agujero en $(2, 4)$.'],
      ['casi', 'A 2 se acerca $x$. La función vale $x + 2$, así que se acerca a $2 + 2 = 4$.'],
      [
        'mal',
        'No existe *en* 2, pero sí tiene límite: cerca de 2 vale $x + 2$, que se acerca a 4.',
      ],
    ],
    hint: 'Ya no hay nada que dividir: reemplazá $x$ por 2 en $x + 2$.',
    idea: 3,
    review: 'Función y límite no son lo mismo',
  },
  {
    ask: [
      'Ahora vos, de cero.',
      '',
      '$$\\lim_{x \\to 3} \\frac{x^2 - 9}{x - 3}$$',
      '',
      'PREGUNTA: ¿Cuánto da?',
      'A) 0',
      'B) 3',
      'C) 6',
    ].join('\n'),
    replies: [
      [
        'mal',
        'Da $\\frac{0}{0}$ solo al reemplazar. Factorizá: $(x-3)(x+3)$, se va $x - 3$ y queda $3 + 3 = 6$.',
      ],
      [
        'casi',
        'Casi: 3 es a donde va $x$. Al simplificar queda $x + 3$, que va a $3 + 3 = 6$.',
      ],
      ['bien', 'Perfecto. $(x-3)(x+3)$, se simplifica, y $3 + 3 = 6$.'],
    ],
    hint: '$x^2 - 9$ también es una diferencia de cuadrados: $x^2 - 3^2$.',
    idea: null,
    review: 'Factorizar y simplificar',
  },
  {
    ask: [
      'Una más, la que toman para ver si se entendió.',
      '',
      'PREGUNTA: ¿Por qué se puede simplificar $x - 2$, si en $x = 2$ vale 0?',
      'A) Porque $\\frac{0}{0}$ es 1',
      'B) Porque el límite nunca usa $x = 2$, solo los valores cercanos',
      'C) Porque el error es muy chico',
    ].join('\n'),
    replies: [
      [
        'mal',
        '$\\frac{0}{0}$ no es ningún número. Se puede porque el límite mira valores cercanos a 2, y ahí $x - 2$ no es 0.',
      ],
      ['bien', 'Exacto. Cerca de 2, $x - 2$ es chiquito pero no es 0, y se puede dividir.'],
      [
        'casi',
        'No hay error: es una igualdad exacta para todo $x \\neq 2$, y el límite nunca usa $x = 2$.',
      ],
    ],
    hint: '¿El límite se fija en lo que pasa en 2 o en lo que pasa al lado?',
    idea: 4,
    review: 'Por qué vale simplificar',
  },
]
const PLAN = ['Reconocer un 0/0', 'Factorizar', 'Acercarse', 'Por qué vale']
/** What the exercise shows that they can do, when it comes out right. */
const ALL = 'Resolver un 0/0 factorizando'

/** The steps of the lesson so far, from what was answered: option numbers, null for a hint. */
export function sampleStep(answers: readonly (number | null)[]): string {
  let scene = 0
  const known: string[] = []
  const missed: string[] = []
  let said = ''
  for (const answer of answers) {
    const now = SCENES[scene]
    if (!now) break
    if (answer === null) {
      said = now.hint
      if (!missed.includes(now.review)) missed.push(now.review)
      continue
    }
    const [verdict, words] = now.replies[answer] ?? now.replies[0]!
    said = `RESULTADO: ${verdict}\n${words}`
    if (verdict !== 'bien' && !missed.includes(now.review)) missed.push(now.review)
    // Right after a hint is on its way, not known.
    if (!missed.includes(now.review)) known.push(now.idea ? PLAN[now.idea - 1]! : ALL)
    scene++
  }
  const next = SCENES[scene]
  const list = (items: string[]) => items.join('; ') || 'nada'
  if (!next) return `${said}\n\nFIN\nSABÉS: ${list(known)}\nREPASÁ: ${list(missed)}`
  // A hint asks the same question again, without telling the whole story twice.
  const whole = next.ask.indexOf('PREGUNTA:')
  const mark = next.idea ? `IDEA: ${next.idea}\n` : ''
  const ask = `${answers.at(-1) === null ? '' : next.ask.slice(0, whole)}${mark}${next.ask.slice(whole)}`
  return said ? `${said}\n\n${ask}` : `PLAN: ${PLAN.join('; ')}\n${ask}`
}

export const SAMPLE_LENGTH = SCENES.length

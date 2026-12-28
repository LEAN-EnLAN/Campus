import { expect, it } from 'vitest'

import { sayMath } from './say-math'

it.each([
  ['$0$', '0'],
  ['$\\frac{1}{2}$', '1 sobre 2'],
  ['$\\sqrt{\\frac{a}{b}}$', 'raíz de a sobre b'],
  ['$x^2 - 4$', 'x a la 2 menos 4'],
  ['$x^{n+1}$', 'x a la n+1'],
  ['$\\lim_{x \\to 0} f(x)$', 'límite x tiende a 0 f(x)'],
  ['$\\infty$', 'infinito'],
  ['Vale $\\frac{1}{4}$, siempre', 'Vale 1 sobre 4, siempre'],
  ['Sin fórmulas', 'Sin fórmulas'],
  ['Sale $500 y $600', 'Sale $500 y $600'],
  ['$\\int_0^1 x$', 'integral de 0 a 1 de x'],
  ['$\\sum_{i=1}^{n} i$', 'suma de i igual a 1 a n de i'],
  ['$\\sqrt[3]{x}$', 'raíz 3 de x'],
  ['\\(x\\) **o** `y`', 'x o y'],
])('%s is said "%s"', (text, said) => {
  expect(sayMath(text)).toBe(said)
})

const WORDS: readonly (readonly [RegExp, string])[] = [
  [/\\(?:left|right|,|;|!|quad|displaystyle)(?![a-zA-Z])/g, ' '],
  [/\\(?:infty)(?![a-zA-Z])/g, ' infinito '],
  [/\\(?:cdot|times)(?![a-zA-Z])/g, ' por '],
  [/\\(?:to|rightarrow)(?![a-zA-Z])/g, ' tiende a '],
  [/\\(?:leq?)(?![a-zA-Z])/g, ' menor o igual a '],
  [/\\(?:geq?)(?![a-zA-Z])/g, ' mayor o igual a '],
  [/\\(?:neq?)(?![a-zA-Z])/g, ' distinto de '],
  [/\\(?:pm)(?![a-zA-Z])/g, ' más menos '],
  [/\\lim(?![a-zA-Z])/g, ' límite '],
  [/\\int(?![a-zA-Z])/g, ' integral '],
  [/\\sum(?![a-zA-Z])/g, ' suma '],
  [/\\approx(?![a-zA-Z])/g, ' aproximadamente '],
  [/\\in(?![a-zA-Z])/g, ' pertenece a '],
  [/\\(?:operatorname|mathrm|mathbb|mathbf|text)(?![a-zA-Z])/g, ' '],
  [/=/g, ' igual a '],
  [/\^/g, ' a la '],
]

/** A `$` against a space, or before an amount, is money. */
const MATH = /\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/g

/**
 * A line with formulas, as someone would say it: "$\frac{1}{2}$" is "1 sobre 2". A button's
 * name leaves MathML out, so an answer that is only a formula would have none.
 */
export function sayMath(text: string): string {
  return text
    .replace(/\$\$([^$]+)\$\$|\\[([](.+?)\\[)\]]/g, (_, block?: string, round?: string) =>
      sayTex(block ?? round ?? ''),
    )
    .replace(MATH, (_, tex: string) => sayTex(tex))
    .replace(/\*\*([^*]+)\*\*|`([^`]+)`/g, '$1$2')
    .trim()
}

function sayTex(tex: string): string {
  // The ends of a sum are not a subindex and a power.
  let said = tex.replace(
    /\\(int|sum)(?![a-z])(?:\\limits)?_(?:\{([^{}]*)\}|(\w))\^(?:\{([^{}]*)\}|(\\?\w+))/g,
    (_, sign: string, a?: string, b?: string, c?: string, d?: string) =>
      `\\${sign} de ${a ?? b} a ${c ?? d} de `,
  )
  // From the inside out, so a fraction within a root is said whole.
  for (let before = ''; before !== said;) {
    before = said
    said = said
      .replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, ' $1 sobre $2 ')
      .replace(/\\sqrt\[(\w+)\]\{([^{}]*)\}/g, ' raíz $1 de $2 ')
      .replace(/\\sqrt\{([^{}]*)\}/g, ' raíz de $1 ')
      .replace(/\\(?:text|mathrm|operatorname)\{([^{}]*)\}/g, ' $1 ')
      .replace(/\^(?:\{([^{}]*)\}|(\\?\w+))/g, (_, group?: string, one?: string) => {
        return ` a la ${group ?? one} `
      })
      .replace(/_(?:\{([^{}]*)\}|(\w))/g, (_, group?: string, one?: string) => {
        return ` ${group ?? one} `
      })
  }
  for (const [sign, word] of WORDS) said = said.replace(sign, word)
  return said
    .replace(/-/g, ' menos ')
    .replace(/[\\{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

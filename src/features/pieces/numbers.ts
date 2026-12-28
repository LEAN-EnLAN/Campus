const format = (options: Intl.NumberFormatOptions) => {
  const numbers = new Intl.NumberFormat('es-AR', options)
  return (value: number) => numbers.format(Object.is(value, -0) ? 0 : value).replace('-', '−')
}
const exact = format({ maximumSignificantDigits: 12 })
const brief = format({ maximumSignificantDigits: 4 })
const compact = format({ notation: 'compact', maximumSignificantDigits: 4 })

const RAISED = '⁰¹²³⁴⁵⁶⁷⁸⁹'
/** `4,5·10⁻⁷`: with all its zeros it would not be read, nor fit. */
function power(value: number): string {
  const [digits, exponent] = value.toExponential(3).split('e') as [string, string]
  const raised = [...exponent.replace('+', '')].map((c) =>
    c === '-' ? '⁻' : RAISED[Number(c)],
  )
  return `${brief(Number(digits))}·10${raised.join('')}`
}
const tiny = (value: number) => value !== 0 && Math.abs(value) < 1e-4
const enormous = (value: number) => Math.abs(value) >= 1e12

/** An amount somebody gave: all of it. */
export const amount = (value: number): string =>
  tiny(value) || Math.abs(value) >= 1e15 ? power(value) : exact(value)

/** A value that was worked out: as much of it as is worth reading. */
export const show = (value: number): string =>
  tiny(value) || Math.abs(value) >= 1e6 ? power(value) : brief(value)

/** The numbers of one axis: short, unless two of them would then be written the same. */
export function axis(values: readonly number[]): string[] {
  const most = Math.max(...values.map(Math.abs), 0)
  const short = values.map((value) =>
    value === 0
      ? '0'
      : enormous(most) || most < 1e-3
        ? power(value)
        : most >= 1e6
          ? compact(value)
          : exact(value),
  )
  return new Set(short).size === values.length ? short : values.map(amount)
}

/** `12 h`, `40 %`, and `$ 40`; money has two decimals or none. */
export function withUnit(value: string, unit: string): string {
  if (!unit) return value
  if (!/^(US|U)?\$$|^€$/.test(unit)) return `${value} ${unit}`
  return `${unit} ${/,\d$/.test(value) ? `${value}0` : value}`
}

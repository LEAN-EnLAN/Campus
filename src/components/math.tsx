import { memo, useEffect, useState } from 'react'

import { drawFormula, formulasLoaded, loadFormulas } from '@/lib/formula'

/**
 * A formula, from TeX to MathML: the browser's own, so it is read aloud, selected and
 * inked like text. What cannot be read as TeX is shown as it was written.
 */
export const Formula = memo(function Formula({
  tex,
  block = false,
}: {
  tex: string
  block?: boolean
}) {
  const [, arrived] = useState(formulasLoaded())
  useEffect(() => {
    if (!formulasLoaded()) void loadFormulas().then(() => arrived(formulasLoaded()))
  }, [])
  const html = drawFormula(tex, block)
  const Tag = block ? 'div' : 'span'
  if (html === null) return <Tag className="formula">{tex}</Tag>
  return <Tag className="formula" dangerouslySetInnerHTML={{ __html: html }} />
})

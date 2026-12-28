import './quiet'

import { Renderer, type ParseResult } from '@openuidev/react-lang'
import { Component, useState, type ReactNode } from 'react'

import { piecesCode } from '@/domain/piece-code'

import { arrivingLibrary, Failed, wholeLibrary } from './library'

/** One piece that cannot be drawn does not take the answer with it. */
class Safe extends Component<{ code: string; children: ReactNode }, { failed: string | null }> {
  override state = { failed: null }
  static getDerivedStateFromError() {
    return { failed: '' }
  }
  /** What came next may well be drawn. */
  static getDerivedStateFromProps(
    { code }: { code: string },
    { failed }: { failed: string | null },
  ) {
    if (failed === '') return { failed: code }
    return failed !== null && failed !== code ? { failed: null } : null
  }
  override render() {
    return this.state.failed === null ? this.props.children : <Failed />
  }
}

/** What a model drew, as its lines arrive. */
export default function Pieces({ code, arriving }: { code: string; arriving: boolean }) {
  const [empty, setEmpty] = useState(false)
  return (
    <div className="pieces-box">
      <Safe code={code}>
        <Renderer
          response={piecesCode(code, arriving)}
          library={arriving ? arrivingLibrary : wholeLibrary}
          isStreaming={arriving}
          publishObservability={false}
          onParseResult={(result: ParseResult | null) => setEmpty(!result?.root)}
          // The student can do nothing about them, and what did arrive is on the screen.
          onError={() => undefined}
        />
        {empty && !arriving ? <Failed /> : null}
      </Safe>
    </div>
  )
}

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

/** The room of a table. When it is wider than that, it is moved from the keyboard too. */
export function Wide({
  className = '',
  label,
  children,
}: {
  className?: string
  label: string
  children: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const [wide, setWide] = useState(false)
  useLayoutEffect(() => {
    const element = box.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() =>
      setWide(element.scrollWidth > element.clientWidth + 1),
    )
    observer.observe(element)
    // A column that arrives makes the table wider, not its room.
    if (element.firstElementChild) observer.observe(element.firstElementChild)
    return () => observer.disconnect()
  }, [])
  return (
    <div
      ref={box}
      className={`piece-table ${className}`.trim()}
      {...(wide ? { tabIndex: 0, role: 'region', 'aria-label': label } : {})}
    >
      {children}
    </div>
  )
}

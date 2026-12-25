/** "¿Y si…?": the path you are on, and the one you have not taken yet. */
export function ForkIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="4" cy="10" r="2.1" fill="currentColor" stroke="none" />
      <path d="M6.5 10c4.2 0 3.6-5 7.4-5" />
      <circle cx="16" cy="5" r="2.1" fill="currentColor" stroke="none" />
      <path d="M8.6 11.2c2 1.4 2.2 3.8 5 3.8" strokeDasharray="0.1 2.9" />
      <circle cx="16" cy="15" r="1.75" strokeWidth="1.5" />
    </svg>
  )
}

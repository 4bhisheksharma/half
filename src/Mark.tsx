/** The site's mark, the same shape as public/favicon.svg. */
export function Mark() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <path fill="currentColor" d="M30 4V52A24 24 0 0 1 30 4Z"/>
      <path fill="var(--mark, #fff)" d="M34 12a24 24 0 0 1 0 48Z"/>
    </svg>
  )
}

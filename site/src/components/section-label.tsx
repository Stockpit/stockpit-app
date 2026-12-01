export function SectionLabel({ children, className = '' }: { children: string; className?: string }) {
  return (
    <p className={`section-label ${className}`}>
      <span aria-hidden="true">(</span>
      {children}
      <span aria-hidden="true">)</span>
    </p>
  )
}

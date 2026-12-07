import type { ReactNode } from 'react'
import { FadeUp } from '@/components/fade-up'
import { SectionLabel } from '@/components/section-label'
import { SplitTextReveal } from '@/components/split-text-reveal'

// The label, then a huge uppercase headline whose last line is a serif italic in the accent colour, then the lead.
export function SectionHeading({ label, title, accent, children }: { label: string; title: string; accent: string; children?: ReactNode }) {
  return (
    <div className="section-head">
      <SectionLabel>{label}</SectionLabel>
      <h2 className="display" aria-label={`${title} ${accent}`}>
        <SplitTextReveal text={title} />
        <SplitTextReveal text={accent} className="is-serif" unitClassName="accent-text" delay={0.18} />
      </h2>
      {children && (
        <FadeUp delay={0.3} className="lead">
          {children}
        </FadeUp>
      )}
    </div>
  )
}

import { useEffect, useState } from 'react'

// The docs page's "On this page" menu: a column beside the sections on wide screens that stays in view while you
// scroll and marks the section you are reading; a row you can swipe above the sections on phones.

export type DocsSection = { id: string; label: string }

/** The id of the section whose heading last passed under the header, or the first one before any has. */
function useCurrentSection(ids: string[]) {
  const [current, setCurrent] = useState(ids[0])
  const key = ids.join(' ')
  useEffect(() => {
    const ids = key.split(' ')
    const headings = ids.map((id) => document.getElementById(id)).filter((h): h is HTMLElement => h !== null)
    const pick = () => {
      // A heading counts as reached once its top is within the header's height (plus a little) of the top.
      // At the very bottom the last sections can be too short to reach that line, so the last one counts.
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2
      const reached = atBottom ? headings : headings.filter((h) => h.getBoundingClientRect().top <= 140)
      setCurrent(reached.length ? reached[reached.length - 1].id : ids[0])
    }
    pick()
    window.addEventListener('scroll', pick, { passive: true })
    window.addEventListener('resize', pick)
    return () => {
      window.removeEventListener('scroll', pick)
      window.removeEventListener('resize', pick)
    }
  }, [key])
  return current
}

export function DocsSideMenu({ sections }: { sections: DocsSection[] }) {
  const current = useCurrentSection(sections.map((s) => s.id))
  return (
    <nav aria-label="On this page" className="docs-side">
      <p className="docs-side-title">On this page</p>
      {sections.map(({ id, label }) => (
        <a key={id} href={`#${id}`} className={id === current ? 'is-on' : undefined} aria-current={id === current ? 'location' : undefined}>
          {label}
        </a>
      ))}
    </nav>
  )
}

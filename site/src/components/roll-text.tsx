import { Fragment, type CSSProperties } from 'react'

// Hover the closest `.roll-host`: every letter rolls up and a copy rolls in from below.
export function RollText({ text }: { text: string }) {
  let i = 0
  return (
    // aria-label on a plain span is ignored, so the readable name is a visually hidden copy of the text.
    <span className="roll">
      <span className="sr-only">{text}</span>
      {text.split(' ').map((word, w) => (
        <Fragment key={w}>
          {w > 0 && ' '}
          <span className="roll-word" aria-hidden="true">
            {Array.from(word).map((char) => (
              <span key={i} className="roll-char" style={{ '--i': i++ } as CSSProperties}>
                <span>{char}</span>
                {/* the rolling copy is drawn by CSS so the page text reads once */}
                <span data-char={char} />
              </span>
            ))}
          </span>
        </Fragment>
      ))}
    </span>
  )
}

import { REPO_URL, X_URL } from '@/data/agent-connect'

// Stockpit on X and GitHub as their official marks only (Simple Icons, same files as Escorpio's site). The marks carry
// no alt text; the link name is the hidden label beside each one.
const LINKS = [
  { href: X_URL, logo: '/logos/x.svg', label: 'Stockpit on X' },
  { href: REPO_URL, logo: '/logos/github.svg', label: 'Stockpit on GitHub' },
]

export function SocialLinks({ className = '' }: { className?: string }) {
  return (
    <ul className={`social-links ${className}`}>
      {LINKS.map((l) => (
        <li key={l.href}>
          <a href={l.href} target="_blank" rel="noreferrer">
            <img src={l.logo} alt="" width={18} height={18} />
            <span className="sr-only">{l.label}</span>
          </a>
        </li>
      ))}
    </ul>
  )
}

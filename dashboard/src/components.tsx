import type { ReactNode } from 'react'
import { STATUS_HELP, STATUS_LABELS, humanize, type BadgeKind } from './catalog'
import type { Capability } from './types'

const BADGE_STYLES: Record<BadgeKind, string> = {
  generally_available: 'bg-ok-soft text-ok border-ok',
  public_preview: 'bg-violet-soft text-violet border-violet',
  phased_rollout: 'bg-info-soft text-info border-info',
  planned: 'bg-sunken text-ink border-control',
  // Neutral and dashed on purpose: an open question, not a failure.
  not_publicly_confirmed: 'bg-surface text-muted border-control border-dashed',
  deprecated: 'bg-sunken text-muted border-control',
  requires_review: 'bg-warn-soft text-warn border-warn',
}

const BADGE_ICONS: Record<BadgeKind, string> = {
  generally_available: 'M3 8.5l3.2 3L13 4.5',
  public_preview: 'M8 3v5l3.5 2',
  phased_rollout: 'M3 12h2.5V9H3zM7 12h2.5V6H7zM11 12h2.5V3H11z',
  planned: 'M3 8h10M9.5 4.5L13 8l-3.5 3.5',
  not_publicly_confirmed: 'M5.5 6a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.7-.9 1.4M8 12.4v.1',
  deprecated: 'M4 8h8',
  requires_review: 'M8 3.5v5.5M8 12v.1',
}

function Icon({ path, className = '' }: { path: string; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={`size-4 shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={path} />
    </svg>
  )
}

export function Badge({ kind }: { kind: BadgeKind }) {
  return (
    <span title={STATUS_HELP[kind]} className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded border px-2 py-0.5 text-sm font-medium ${BADGE_STYLES[kind]}`}>
      <Icon path={BADGE_ICONS[kind]} />
      {STATUS_LABELS[kind]}
    </span>
  )
}

const SCOPE = [
  { key: 'supported', label: 'Covered', icon: 'M3 8.5l3.2 3L13 4.5', style: 'bg-ok-soft text-ok' },
  { key: 'not_covered', label: 'Not covered', icon: 'M4 8h8', style: 'bg-sunken text-ink' },
  { key: 'not_verified', label: 'Not verified', icon: BADGE_ICONS.not_publicly_confirmed, style: 'bg-surface text-muted ring-1 ring-inset ring-control' },
] as const

/** One row per connection. Each hop is stated separately because each one negotiates separately. */
export function ConnectionScope({ capability }: { capability: Capability }) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {SCOPE.flatMap(({ key, label, icon, style }) =>
        capability.connection_scope[key].map(({ connection, detail }) => (
          <li key={connection} className="grid gap-x-5 gap-y-1.5 py-3 sm:grid-cols-[8.5rem_1fr]">
            <span className={`inline-flex h-7 w-fit items-center gap-1.5 rounded px-2 text-sm font-medium ${style}`}>
              <Icon path={icon} />
              {label}
            </span>
            <div>
              <Hop connection={connection} />
              <p className="mt-0.5 text-muted">{detail}</p>
            </div>
          </li>
        )),
      )}
    </ul>
  )
}

/** "client_to_edge" as "Client → Edge", read aloud as "Client to Edge". */
export function Hop({ connection }: { connection: string }) {
  const [from = '', to = ''] = connection.split('_to_')
  return (
    <span className="font-medium">
      {humanize(from)}
      <span aria-hidden="true" className="px-1.5 text-muted">→</span>
      <span className="sr-only"> to </span>
      {humanize(to)}
    </span>
  )
}

export function Algorithm({ name }: { name: string }) {
  return <code className="inline-block rounded bg-sunken px-1.5 py-0.5 font-mono text-[0.9em]">{name}</code>
}

export function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="max-w-prose list-disc space-y-1.5 pl-5 marker:text-control">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}

export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="link" href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  )
}

export function PageTitle({ children }: { children: ReactNode }) {
  return (
    <h1 tabIndex={-1} className="text-3xl font-semibold tracking-tight sm:text-4xl">
      {children}
    </h1>
  )
}

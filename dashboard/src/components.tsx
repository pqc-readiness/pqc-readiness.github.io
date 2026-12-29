import { useState, type ReactNode } from 'react'
import { STATUS_HELP, badgeLabel, formatDate, humanize, isReviewOverdue, type BadgeKind } from './catalog'
import type { Capability, ServiceRecord } from './types'

export const CONTAINER = 'mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8'

const BADGE_STYLES: Record<BadgeKind, string> = {
  generally_available: 'bg-ok-soft text-ok',
  public_preview: 'bg-violet-soft text-violet',
  phased_rollout: 'bg-info-soft text-info',
  planned: 'bg-sunken text-ink',
  // Neutral on purpose: an open question, not a failure.
  not_publicly_confirmed: 'bg-sunken text-muted',
  documented_unsupported: 'bg-ink text-page',
  deprecated: 'bg-sunken text-muted',
  conflicting_evidence: 'bg-warn-soft text-warn',
  partially_confirmed: 'bg-warn-soft text-warn',
}

const BADGE_ICONS: Record<BadgeKind, string> = {
  generally_available: 'M3 8.5l3.2 3L13 4.5',
  public_preview: 'M8 3v5l3.5 2',
  phased_rollout: 'M3 12h2.5V9H3zM7 12h2.5V6H7zM11 12h2.5V3H11z',
  planned: 'M3 8h10M9.5 4.5L13 8l-3.5 3.5',
  not_publicly_confirmed: 'M5.5 6a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.7-.9 1.4M8 12.4v.1',
  documented_unsupported: 'M4.5 4.5l7 7M11.5 4.5l-7 7',
  deprecated: 'M4 8h8',
  conflicting_evidence: 'M8 3.5v5.5M8 12v.1',
  partially_confirmed: 'M8 3.5v5.5M8 12v.1',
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
    <span title={STATUS_HELP[kind]} className="inline-flex items-center gap-2 font-medium">
      <span className={`grid size-6 shrink-0 place-items-center rounded-full ${BADGE_STYLES[kind]}`}><Icon path={BADGE_ICONS[kind]} /></span>
      {badgeLabel(kind)}
    </span>
  )
}

/** Whether a person has checked the record. Always shown next to the date the pages were read, so the date cannot pass for a review. */
export function ReviewState({ record }: { record: ServiceRecord }) {
  const { reviewed_by, reviewed_on } = record.verification
  if (!reviewed_by) return <span>Pending human review</span>
  return <span><ExternalLink href={`https://github.com/${reviewed_by}`}>{`Reviewed by ${reviewed_by}`}</ExternalLink> on {formatDate(reviewed_on)}{isReviewOverdue(record) && <span className="text-warn"> (review overdue)</span>}</span>
}

export type ScopeState = keyof Capability['connection_scope']
export const SCOPE: { key: ScopeState; label: string; help: string }[] = [
  { key: 'supported', label: 'Covered', help: 'Documented as using hybrid PQC' },
  { key: 'not_covered', label: 'Not covered', help: 'Documented without it, or outside its scope' },
  { key: 'not_verified', label: 'Not publicly confirmed', help: 'Public pages do not settle it' },
]
/** Hybrid key exchange only. The connection line means "hybrid PQC", so no other capability may be drawn with it. */
export const scopeRows = (capability: Capability) =>
  SCOPE.flatMap(({ key, label }) => capability.connection_scope[key].map((item) => ({ ...item, state: key, label })))

/** "client_to_edge" as "Client to edge". */
export const hopName = (connection: string) => humanize(connection)

export function Strand({ state, className = 'w-14' }: { state: ScopeState | 'failed'; className?: string }) {
  return <span aria-hidden="true" className={`strand strand-${state} ${className}`} />
}

/** The two ends of one connection, joined by a line that shows its state. */
export function Hop({ connection, state, label, showLabel }: { connection: string; state: ScopeState; label: string; showLabel?: boolean }) {
  const [from = '', to] = connection.split('_to_')
  return (
    <span className={`grid items-center gap-x-2.5 leading-snug ${showLabel ? 'grid-cols-[6.5rem_auto_1fr] lg:grid-cols-[6.5rem_auto_1fr_11rem]' : 'grid-cols-[6.5rem_auto_1fr]'}`}>
      <span aria-hidden="true" className="text-right">{to ? humanize(from) : 'Inside'}</span>
      <Strand state={state} />
      <span aria-hidden="true">{humanize(to ?? from)}</span>
      {showLabel && <span aria-hidden="true" className={`max-lg:hidden ${state === 'supported' ? 'font-medium text-ok' : 'text-muted'}`}>{label}</span>}
      <span className="sr-only">{hopName(connection)}: {label}</span>
    </span>
  )
}

export function Hops({ capability, labels }: { capability: Capability; labels?: boolean }) {
  return <div className="space-y-2">{scopeRows(capability).map(({ connection, state, label }) => <Hop key={connection} connection={connection} state={state} label={label} showLabel={labels} />)}</div>
}

type Row = ReturnType<typeof scopeRows>[number]

/**
 * Connections of one service that meet at the same point, such as client to edge and edge to origin.
 * Only the provider's side of a connection can join two of them. Clients, sites and other services never do:
 * two connections from "client" are two different clients.
 */
export function connectionPaths(rows: Row[]): { nodes: string[]; hops: Row[] }[] {
  const outside = new Set(['client', 'site', 'service'])
  const left = [...rows]
  const paths: { nodes: string[]; hops: Row[] }[] = []
  while (left.length) {
    const first = left.shift()!
    const [from = '', to] = first.connection.split('_to_')
    const path = { nodes: to ? [from, to] : ['', from], hops: [first] }
    for (let index = 0; index < left.length; index++) {
      const row = left[index]!
      const [a = '', b] = row.connection.split('_to_')
      if (!b || a === b || outside.has(a)) continue
      if (a === path.nodes.at(-1)) (path.nodes.push(b), path.hops.push(row))
      else if (a === path.nodes[0]) (path.nodes.unshift(b), path.hops.unshift(row))
      else continue
      left.splice(index, 1)
      index = -1
    }
    paths.push(path)
  }
  return paths
}

/** The connections of one service, drawn in the order they meet. The rows below it say the same in words. */
export function ConnectionPath({ capability }: { capability: Capability }) {
  const name = (node: string) => (node ? humanize(node) : 'Inside')
  return (
    <figure className="panel px-5 py-6 sm:px-7">
      <div aria-hidden="true" className="space-y-7">
        {connectionPaths(scopeRows(capability)).map(({ nodes, hops }) => (
          <div key={hops[0]!.connection} className="path">
            <span className="font-semibold">{name(nodes[0]!)}</span>
            {hops.map((hop, index) => (
              <div key={hop.connection} className="path-step">
                <span className="path-hop">
                  <Strand state={hop.state} className="path-line" />
                  <span className={`text-sm ${hop.state === 'supported' ? 'font-semibold text-ok' : 'text-muted'}`}>{hop.label}</span>
                </span>
                <span className="font-semibold">{name(nodes[index + 1]!)}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
      <figcaption className="mt-6 max-w-prose border-t border-line pt-4 text-sm text-muted">
        Every line is a separate connection with its own keys. A covered one says nothing about the next, and this is not a claim about the whole path.
      </figcaption>
    </figure>
  )
}

/** Hybrid key exchange, one connection per row, in words. */
export function ConnectionRows({ rows, href }: { rows: Row[]; href: (connection: string) => string }) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {rows.map(({ connection, detail, state, label }) => (
        <li key={connection} id={`connection-${connection}`} tabIndex={-1} className="grid scroll-mt-6 grid-cols-[1fr_auto] gap-x-6 gap-y-1 py-4 lg:grid-cols-[14rem_1fr_auto]">
          <p className="font-semibold">{hopName(connection)}</p>
          <div className="max-lg:order-last max-lg:col-span-2">
            <p className={`font-semibold ${state === 'supported' ? 'text-ok' : ''}`}>{label}</p>
            <p className="mt-0.5 max-w-prose text-muted">{detail}</p>
          </div>
          <CopyLink href={href(connection)} name={hopName(connection)} />
        </li>
      ))}
    </ul>
  )
}

/** Copy text and say so. Without clipboard access, the text appears where it can be selected. */
export function CopyButton({ text, label, name }: { text: string; label: string; name: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
    } catch {
      setState('failed')
    }
  }
  return (
    <span className="print:hidden">
      <button type="button" className="min-h-6 cursor-pointer text-sm text-muted underline decoration-control underline-offset-4 hover:text-ink" onClick={copy} onBlur={() => setState('idle')}>
        {state === 'copied' ? 'Copied' : label} <span className="sr-only">{name}</span>
      </button>
      <span role="status" className="sr-only">{state === 'copied' ? 'Copied' : ''}</span>
      {state === 'failed' && <span className="block text-sm break-all">Copying is blocked here. Select this: {text}</span>}
    </span>
  )
}

export const CopyLink = ({ href, name }: { href: string; name: string }) => <CopyButton text={`${window.location.href.split('#')[0]}${href}`} label="Copy link" name={`to ${name}`} />

/** Where a capability other than hybrid key exchange applies. Plain text on purpose: the line, the green and "Covered" are for hybrid PQC. */
export function PlainScope({ capability }: { capability: Capability }) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {scopeRows(capability).map(({ connection, detail, state, label }) => (
        <li key={connection} className="grid gap-x-8 gap-y-1 py-4 lg:grid-cols-[14rem_1fr]">
          <p>{hopName(connection)}</p>
          <div>
            <p className="font-semibold">{state === 'supported' ? `${capability.name}: supported` : label}</p>
            <p className="mt-0.5 max-w-prose text-muted">{detail}</p>
          </div>
        </li>
      ))}
    </ul>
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

export function ExternalLink({ href, className = 'link', children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  )
}

export function PageTitle({ children, large }: { children: ReactNode; large?: boolean }) {
  return (
    <h1 tabIndex={-1} className={`font-semibold tracking-tight ${large ? 'max-w-[23ch] text-[clamp(2.375rem,5.6vw,4.5rem)] leading-[1.03]' : 'text-[clamp(2rem,4.5vw,3.5rem)] leading-[1.06]'}`}>
      {children}
    </h1>
  )
}

/** The dark opening of every page. */
export function PageHeader({ title, lead, before, children }: { title: ReactNode; lead?: ReactNode; before?: ReactNode; children?: ReactNode }) {
  return (
    <div className="on-band">
      <div className={`${CONTAINER} pt-10 pb-12 sm:pt-14 sm:pb-16`}>
        {before}
        <PageTitle>{title}</PageTitle>
        {lead && <p className="mt-5 max-w-[62ch] text-lg text-muted">{lead}</p>}
        {children}
      </div>
    </div>
  )
}

export function SectionTitle({ id, children }: { id?: string; children: ReactNode }) {
  return <h2 id={id} tabIndex={id ? -1 : undefined} className="scroll-mt-6 text-[clamp(1.5rem,2.6vw,2.125rem)] leading-tight font-semibold tracking-tight">{children}</h2>
}

/** Detail that waits until someone asks for it. The title says what is inside. */
export function Fold({ title, hint, open, children }: { title: string; hint?: ReactNode; open?: boolean; children: ReactNode }) {
  return (
    <details className="group border-b border-line" open={open}>
      <summary className="grid min-h-16 cursor-pointer list-none grid-cols-[1rem_1fr] items-center gap-x-4 py-4 hover:bg-sunken [&::-webkit-details-marker]:hidden">
        <svg viewBox="0 0 16 16" className="size-4 text-muted transition-transform group-open:rotate-90 motion-reduce:transition-none" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 3l5 5-5 5" /></svg>
        <span className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5">
          <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
          {hint && <span className="text-muted">{hint}</span>}
        </span>
      </summary>
      <div className="pt-2 pb-8 sm:pl-8">{children}</div>
    </details>
  )
}

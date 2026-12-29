import type { ReactNode } from 'react'
import { EVIDENCE_LABELS, STATUS_LABELS, formatDate, humanize } from '../catalog'
import { CONTAINER, ExternalLink, PageHeader, SectionTitle } from '../components'
import { commitUrl, repositoryUrl } from '../repository'
import type { EvidenceStatus, History, HistoryEvent, Status } from '../types'

// "Supported" rather than "Covered", because a change can be about TLS 1.3 or another capability.
const SCOPES: Record<string, string> = { supported: 'supported', not_covered: 'not covered', not_verified: 'not publicly confirmed' }
const answer = (value: unknown) => (value === true ? 'yes' : value === false ? 'no' : 'not known')

/** What changed, in neutral words. The catalog changed; whether the provider did is in the linked sources. */
export function describe(event: HistoryEvent): { text: string; added?: string[]; removed?: string[] } {
  const { kind, from, to, added, removed } = event
  const name = event.capability_name
  const status = (value: unknown) => STATUS_LABELS[value as Status] ?? String(value)
  switch (kind) {
    case 'service_added':
      return { text: `Added to the catalog. Hybrid key exchange: ${status(to)}` }
    case 'service_removed':
      return { text: 'Removed from the catalog' }
    case 'capability_added':
      return { text: `${name}: added as ${status(to)}` }
    case 'capability_removed':
      return { text: `${name}: removed` }
    case 'status':
      return { text: `${name}: status changed from ${status(from)} to ${status(to)}` }
    case 'evidence_status':
      return { text: `${name}: evidence changed from "${EVIDENCE_LABELS[from as EvidenceStatus]}" to "${EVIDENCE_LABELS[to as EvidenceStatus]}"` }
    case 'connection':
      return { text: `${name}, ${humanize(event.connection ?? '').toLowerCase()}: changed from ${SCOPES[String(from)] ?? 'not listed'} to ${SCOPES[String(to)] ?? 'not listed'}` }
    case 'algorithms':
      return { text: `${name}: algorithms changed`, added, removed }
    case 'requirements':
      return { text: `${name ? `${name}: requirements` : 'Prerequisites'} changed`, added, removed }
    case 'limitations':
      return { text: `${name}: known limitations changed`, added, removed }
    case 'customer_action_required':
      return { text: `Action needed from you: changed from ${answer(from)} to ${answer(to)}` }
    case 'configurable':
      return { text: `Can you change it: changed from ${answer(from)} to ${answer(to)}` }
    case 'sources':
      return { text: 'Sources changed', added, removed }
    case 'checked':
      return { text: `Documentation checked again on ${formatDate(String(to))}` }
    case 'review':
      return { text: to ? `Reviewed by ${to}` : 'Human review removed' }
    default:
      return { text: 'Record changed' }
  }
}

export function EventList({ events, showService }: { events: HistoryEvent[]; showService?: boolean }) {
  const repo = repositoryUrl()
  return (
    <ul className="divide-y divide-line border-y border-line">
      {events.map((event, index) => {
        const { text, added, removed } = describe(event)
        return (
          <li key={index} className="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[1fr_auto]">
            <div>
              {showService && <p className="font-semibold"><a className="quiet-link" href={`#/services/${event.service}`}>{event.service_name}</a></p>}
              <p className="max-w-prose">{text}</p>
              {added?.map((item) => <p key={item} className="mt-1 max-w-prose text-sm text-muted"><strong className="font-semibold">Added:</strong> {item}</p>)}
              {removed?.map((item) => <p key={item} className="mt-1 max-w-prose text-sm text-muted"><strong className="font-semibold">Removed:</strong> {item}</p>)}
            </div>
            <p className="text-sm text-muted sm:pt-0.5 sm:text-right">
              <time dateTime={event.date}>{formatDate(event.date)}</time>
              {repo && <span className="block"><ExternalLink href={commitUrl(repo, event.commit)}>See the change</ExternalLink></span>}
            </p>
          </li>
        )
      })}
    </ul>
  )
}

/** Without history, say so. An empty list would read as "nothing changed". */
export const Unavailable = (): ReactNode => <p className="max-w-prose text-muted">Change history is not available in this copy of the site.</p>

export function Changes({ history }: { history: History | null | undefined }) {
  const days = [...new Set(history?.events.map(({ date }) => date))]
  return (
    <>
      <PageHeader title="What's changed" lead="Changes to the records in this catalog, read from its version history. A change here can come from the provider or from a correction to a record. The linked sources show which." />
      <div className={`${CONTAINER} pb-20`}>
        {history === undefined ? (
          <p role="status" className="pt-12">Loading the changes…</p>
        ) : history === null ? (
          <div className="pt-12"><Unavailable /></div>
        ) : (
          days.map((day) => (
            <section key={day} aria-labelledby={`day-${day}`} className="grid gap-x-16 gap-y-4 pt-14 lg:grid-cols-[18rem_1fr]">
              <div><div className="lg:sticky lg:top-8"><SectionTitle id={`day-${day}`}>{formatDate(day)}</SectionTitle></div></div>
              <EventList events={history.events.filter(({ date }) => date === day)} showService />
            </section>
          ))
        )}
      </div>
    </>
  )
}

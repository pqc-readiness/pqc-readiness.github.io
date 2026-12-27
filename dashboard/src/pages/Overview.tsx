import { STATUS_HELP, STATUS_LABELS, formatDate, hybridCapability, type BadgeKind } from '../catalog'
import { Badge, Hop, PageTitle } from '../components'
import { servicesHref } from '../router'
import type { Catalog } from '../types'

const LEGEND: BadgeKind[] = ['generally_available', 'public_preview', 'phased_rollout', 'planned', 'not_publicly_confirmed', 'requires_review']

export function Overview({ catalog }: { catalog: Catalog }) {
  const { summary, services } = catalog
  const stats = [
    { label: 'Services tracked', value: summary.total_services, note: 'All catalog records', href: servicesHref() },
    { label: 'Confirmed hybrid PQC', value: summary.confirmed_hybrid_pqc, note: 'Includes phased rollouts', href: servicesHref({ status: 'confirmed_hybrid' }) },
    { label: 'Phased rollout', value: summary.phased_rollout, note: 'Not everywhere yet', href: servicesHref({ status: 'phased_rollout' }) },
    { label: 'Public preview', value: summary.public_preview, note: 'Hybrid PQC previews', href: servicesHref({ status: 'public_preview' }) },
    { label: 'Not publicly confirmed', value: summary.not_publicly_confirmed, note: 'Does not mean unsupported', href: servicesHref({ status: 'not_publicly_confirmed' }) },
  ]
  // Services with something to act on come first.
  const rows = [...services].sort((a, b) => Number(b.derived.confirmed_hybrid_pqc) - Number(a.derived.confirmed_hybrid_pqc) || a.service.name.localeCompare(b.service.name, 'en'))

  return (
    <>
      <PageTitle>Which Azure connections are documented as post-quantum ready?</PageTitle>
      <p className="mt-4 max-w-prose text-lg text-muted">
        This catalog tracks what Microsoft publicly documents about hybrid post-quantum key exchange, one connection at a time. It does not
        inspect your environment or prove what a real connection negotiated.
      </p>

      <section aria-labelledby="summary" className="mt-8">
        <h2 id="summary" className="sr-only">Summary</h2>
        <ul className="panel grid grid-cols-2 gap-px overflow-hidden bg-line md:grid-cols-5">
          {stats.map(({ label, value, note, href }) => (
            <li key={label} className="bg-surface first:max-md:col-span-2">
              <a href={href} className="block h-full p-4 hover:bg-sunken focus-visible:-outline-offset-4 sm:p-5">
                <span className="block text-4xl font-semibold tabular-nums">{value}</span>
                <span className="mt-1 block font-medium">{label}</span>
                <span className="block text-sm text-muted">{note}</span>
              </a>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-muted">
          Last catalog verification: <strong className="font-medium text-ink">{formatDate(summary.last_verified)}</strong>
          {summary.oldest_verified !== summary.last_verified && <> (oldest record: {formatDate(summary.oldest_verified)})</>}
          {summary.requires_review > 0 && (
            <>
              {' · '}
              <a className="link" href={servicesHref({ status: 'requires_review' })}>
                {summary.requires_review} {summary.requires_review === 1 ? 'service has' : 'services have'} a capability that requires review
              </a>
            </>
          )}
        </p>
      </section>

      <section aria-labelledby="coverage" className="mt-12">
        <h2 id="coverage" className="text-2xl font-semibold tracking-tight">Hybrid PQC coverage by connection</h2>
        <p className="mt-2 max-w-prose text-muted">Each connection negotiates its own keys, so protection on one says nothing about the next.</p>
        <div className="panel mt-5 overflow-hidden">
          <table className="w-full text-left max-md:block">
            <thead className="border-b border-line bg-sunken text-sm max-md:sr-only">
              <tr>
                <th scope="col" className="px-5 py-3 font-medium">Service</th>
                <th scope="col" className="px-5 py-3 font-medium">Hybrid PQC status</th>
                <th scope="col" className="px-5 py-3 font-medium">Covered connection</th>
                <th scope="col" className="px-5 py-3 font-medium">Not covered or not verified</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line max-md:block">
              {rows.map((record) => {
                const { supported, not_covered, not_verified } = hybridCapability(record).connection_scope
                const open = [...not_covered, ...not_verified]
                return (
                  <tr key={record.service.id} className="align-top max-md:block max-md:space-y-2 max-md:p-4 md:*:px-5 md:*:py-3.5">
                    <th scope="row" className="font-medium max-md:block">
                      <a className="link" href={`#/services/${record.service.id}`}>{record.service.name}</a>
                    </th>
                    <td className="max-md:block"><Badge kind={record.derived.hybrid_pqc_status} /></td>
                    <td className="max-md:block">
                      <span className="text-sm text-muted md:hidden">Covered: </span>
                      {supported.length ? supported.map(({ connection }) => <div key={connection} className="max-md:inline"><Hop connection={connection} /></div>) : <span className="text-muted">None documented</span>}
                    </td>
                    <td className="text-muted max-md:block">
                      <span className="text-sm md:hidden">Not covered or not verified: </span>
                      {open.length} {open.length === 1 ? 'connection' : 'connections'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="legend" className="mt-12">
        <h2 id="legend" className="text-2xl font-semibold tracking-tight">What the statuses mean</h2>
        <dl className="mt-5 grid gap-x-10 gap-y-4 md:grid-cols-2">
          {LEGEND.map((kind) => (
            <div key={kind} className="grid gap-1 sm:grid-cols-[13rem_1fr] sm:gap-4">
              <dt aria-label={STATUS_LABELS[kind]}><Badge kind={kind} /></dt>
              <dd className="text-muted">{STATUS_HELP[kind]}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  )
}

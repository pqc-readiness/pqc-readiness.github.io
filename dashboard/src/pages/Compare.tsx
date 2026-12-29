import type { ReactNode } from 'react'
import { EVIDENCE_LABELS, TYPE_LABELS, formatDate, humanize, hybridCapability, isCheckDue, minimumVersions } from '../catalog'
import { Algorithm, Badge, CONTAINER, Hops, PageHeader, ReviewState } from '../components'
import type { Capability, Catalog, ServiceRecord } from '../types'

export const MAX_COMPARED = 4

export const compareHref = (ids: string[]) => `#/compare${ids.length ? `?services=${ids.join(',')}` : ''}`

/** Services named in the address, in that order. Repeated, unknown and surplus ones are reported. */
export function readCompared(query: URLSearchParams, { services }: Catalog): { records: ServiceRecord[]; ignored: string[] } {
  const ids = [...new Set((query.get('services') ?? '').split(',').filter(Boolean))]
  const known = ids.flatMap((id) => services.find((record) => record.service.id === id) ?? [])
  const records = known.slice(0, MAX_COMPARED)
  return { records, ignored: ids.filter((id) => !records.some((record) => record.service.id === id)) }
}

/** Other capabilities, lined up only when both the type and the protocol are the same. */
export function comparableRows(records: ServiceRecord[]): { key: string; label: string; cells: Capability[][] }[] {
  const others = records.map((record) => record.capabilities.filter((cap) => cap !== hybridCapability(record)))
  const keyOf = (cap: Capability) => `${cap.type}|${cap.protocol ?? ''}`
  const all = new Map(others.flat().map((cap) => [keyOf(cap), cap]))
  return [...all]
    .map(([key, cap]) => ({ key, label: `${TYPE_LABELS[cap.type] ?? humanize(cap.type)}${cap.protocol ? `, ${cap.protocol}` : ''}`, cells: others.map((caps) => caps.filter((item) => keyOf(item) === key)) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'en'))
}

const yesNo = (value: boolean | null) => (value === null ? 'Not known' : value ? 'Yes' : 'No')
const protocolOf = ({ protocol, protocol_version }: Capability) => [protocol, protocol_version].filter(Boolean).join(' ') || 'Not stated'

export function Compare({ catalog, query }: { catalog: Catalog; query: URLSearchParams }) {
  const { records, ignored } = readCompared(query, catalog)
  const ids = records.map(({ service }) => service.id)
  const hybrids = records.map(hybridCapability)
  const providers = new Map(catalog.summary.providers.map(({ id, name }) => [id, name]))
  const go = (next: string[]) => (window.location.hash = compareHref(next))
  const differentProtocols = new Set(hybrids.map(({ protocol }) => protocol)).size > 1

  const rows: { label: string; cell: (record: ServiceRecord, hybrid: Capability) => ReactNode }[] = [
    { label: 'Provider', cell: ({ service }) => providers.get(service.provider) },
    { label: 'Hybrid key exchange', cell: (_, hybrid) => <Badge kind={hybrid.status} /> },
    { label: 'Connections', cell: (_, hybrid) => <Hops capability={hybrid} /> },
    { label: 'Protocol', cell: (_, hybrid) => protocolOf(hybrid) },
    { label: 'Algorithms', cell: (_, { algorithms }) => (algorithms.length ? <span className="flex flex-wrap gap-1.5">{algorithms.map(({ name }) => <Algorithm key={name} name={name} />)}</span> : <Muted>None stated in the reviewed pages</Muted>) },
    // Most services have no version to choose, so these rows appear only when one of the compared services does.
    ...(hybrids.some(({ applies_to }) => applies_to)
      ? [
          { label: 'Minimum version', cell: (_: ServiceRecord, hybrid: Capability) => minimumVersions(hybrid).join(', ') || <Muted>None recorded</Muted> },
          { label: 'Platforms', cell: (_: ServiceRecord, { applies_to }: Capability) => <Items items={applies_to?.platforms ?? []} /> },
        ]
      : []),
    { label: 'Action needed from you', cell: ({ configuration }) => yesNo(configuration.customer_action_required) },
    { label: 'Can you change it?', cell: ({ configuration }) => yesNo(configuration.configurable) },
    { label: 'Requirements', cell: ({ configuration }, { requirements }) => <Items items={[...new Set([...configuration.prerequisites, ...requirements])]} /> },
    { label: 'Fallback', cell: (_, { fallback }) => fallback.description },
    { label: 'Evidence', cell: (_, { evidence_status }) => EVIDENCE_LABELS[evidence_status] },
    { label: 'Documentation checked', cell: (record) => <>{formatDate(record.derived.evidence_checked)}{isCheckDue(record) && <span className="text-warn"> (check due)</span>}</> },
    { label: 'Human review', cell: (record) => <ReviewState record={record} /> },
  ]

  return (
    <>
      <PageHeader title="Compare services" lead="See what is documented for two to four services side by side. This is not a ranking: more documentation is not better protection.">
        <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 print:hidden">
          {[...ids, ...(ids.length < MAX_COMPARED ? [''] : [])].map((id, index) => (
            <label key={index}>
              <span className="mb-1.5 block text-sm font-medium">{id ? `Service ${index + 1}` : 'Add a service'}</span>
              <select className="control" value={id} onChange={(event) => go(ids.toSpliced(index, 1, event.target.value).filter(Boolean))}>
                <option value="">{id ? 'Remove from comparison' : 'Choose a service'}</option>
                {catalog.summary.providers.map((provider) => (
                  <optgroup key={provider.id} label={provider.name}>
                    {catalog.services.filter(({ service }) => service.provider === provider.id && (service.id === id || !ids.includes(service.id))).map(({ service }) => <option key={service.id} value={service.id}>{service.name}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
          ))}
        </div>
      </PageHeader>

      <div className={`${CONTAINER} pt-10 pb-20`}>
        {ignored.length > 0 && <p role="alert" className="mb-6 max-w-prose rounded bg-warn-soft px-4 py-3">Not shown: {ignored.join(', ')}. The catalog does not have them, or the link names more than {MAX_COMPARED} services.</p>}
        {records.length < 2 ? (
          <p role="status" className="max-w-prose text-lg">{records.length ? 'Add at least one more service to compare.' : 'Choose two services to start.'}</p>
        ) : (
          <>
            {differentProtocols && <p className="mb-6 max-w-prose rounded bg-sunken px-4 py-3">These services use different protocols, so their hybrid key exchange is not directly comparable.</p>}
            <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label="Comparison">
              <table className="w-full text-left" style={{ minWidth: `${8 + records.length * 16}rem` }}>
                <thead className="border-b-2 border-ink">
                  <tr>
                    <th scope="col" className="w-32 py-3 pr-5 text-sm lg:w-40 font-medium text-muted">Documented</th>
                    {records.map(({ service }) => <th key={service.id} scope="col" className="py-3 pr-8 align-bottom text-lg font-semibold"><a className="quiet-link" href={`#/services/${service.id}`}>{service.name}</a></th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map(({ label, cell }) => (
                    <tr key={label} className="align-top *:py-4 *:pr-8">
                      <th scope="row" className="text-sm font-medium text-muted">{label}</th>
                      {records.map((record, index) => <td key={record.service.id}>{cell(record, hybrids[index]!)}</td>)}
                    </tr>
                  ))}
                </tbody>
                <tbody className="divide-y divide-line border-t-2 border-ink">
                  <tr><th scope="rowgroup" colSpan={records.length + 1} className="pt-6 pb-3 font-semibold">Other capabilities, separate from hybrid key exchange</th></tr>
                  {comparableRows(records).map(({ key, label, cells }) => (
                    <tr key={key} className="align-top *:py-4 *:pr-8">
                      <th scope="row" className="text-sm font-medium text-muted">{label}</th>
                      {cells.map((caps, index) => (
                        <td key={ids[index]}>
                          {caps.length ? <ul className="space-y-3">{caps.map((cap) => <li key={cap.id}><a className="quiet-link" href={`#/services/${ids[index]}/capability-${cap.id}`}>{cap.name}</a>{minimumVersions(cap).map((text) => <span key={text} className="block text-sm text-muted">{text}</span>)}<span className="mt-1 block"><Badge kind={cap.status} /></span></li>)}</ul> : <Muted>No equivalent recorded</Muted>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-6 max-w-prose text-sm text-muted">"No equivalent recorded" describes this catalog. It does not mean the provider lacks the capability.</p>
          </>
        )}
      </div>
    </>
  )
}

const Muted = ({ children }: { children: ReactNode }) => <span className="text-muted">{children}</span>
const Items = ({ items }: { items: string[] }) => (items.length ? <ul className="list-disc space-y-1 pl-4 text-sm">{items.map((item) => <li key={item}>{item}</li>)}</ul> : <Muted>None recorded</Muted>)

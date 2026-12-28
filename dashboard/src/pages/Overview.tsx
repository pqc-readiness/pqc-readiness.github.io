import { useState } from 'react'
import { STATUS_HELP, formatDate, hybridCapability, type BadgeKind } from '../catalog'
import { Badge, CONTAINER, Fold, Hops, PageTitle, SCOPE, SectionTitle, Strand, hopName, scopeRows } from '../components'
import { servicesHref } from '../router'
import { NewsList } from './News'
import type { Catalog, News, ServiceRecord } from '../types'

const STATUSES: BadgeKind[] = ['generally_available', 'phased_rollout', 'public_preview', 'planned', 'not_publicly_confirmed', 'documented_unsupported', 'deprecated']

/** Services with something to act on come first. */
function byProvider({ summary, services }: Catalog) {
  const rows = [...services].sort((a, b) => Number(b.derived.confirmed_hybrid_pqc) - Number(a.derived.confirmed_hybrid_pqc) || a.service.name.localeCompare(b.service.name, 'en'))
  return summary.providers.map((provider) => ({ ...provider, records: rows.filter((record) => record.service.provider === provider.id) }))
}

/** For example "6 services: 7 covered, 1 not covered, 3 not verified". */
function scopeCounts(records: ServiceRecord[]): string {
  const states = records.flatMap((record) => scopeRows(hybridCapability(record)).map(({ state }) => state))
  const counts = SCOPE.map(({ key, label }) => ({ label, count: states.filter((state) => state === key).length })).filter(({ count }) => count > 0)
  return `${records.length} services: ${counts.map(({ label, count }) => `${count} ${label.toLowerCase()}`).join(', ')}`
}

export function Overview({ catalog, news }: { catalog: Catalog; news: News | null | undefined }) {
  const { summary, services } = catalog
  const providers = byProvider(catalog)
  const statuses = STATUSES.map((kind) => ({ kind, count: services.filter((record) => record.derived.hybrid_pqc_status === kind).length })).filter(({ count }) => count > 0)

  return (
    <>
      <div className="on-band overflow-hidden">
        <div className={`${CONTAINER} pt-10 pb-10 sm:pt-16 sm:pb-12`}>
          <PageTitle large>Which cloud connections are documented as <span className="whitespace-nowrap">post-quantum</span> ready?</PageTitle>
          <div className="mt-7 flex flex-wrap items-end justify-between gap-x-16 gap-y-7">
            <p className="max-w-[56ch] text-lg text-muted">
              An independent record of what cloud providers publicly document about hybrid post-quantum key exchange, one connection at a time, with
              a source for every claim.
            </p>
            <div className="flex flex-wrap gap-3">
              <a className="button button-primary" href={servicesHref()}>Browse {summary.total_services} services</a>
              <a className="button" href="#/simulator">Test a site</a>
            </div>
          </div>
          <Loom providers={providers} />
        </div>
      </div>

      <div className={CONTAINER}>
        <section aria-labelledby="summary" className="grid gap-x-16 gap-y-8 py-16 lg:grid-cols-[20rem_1fr] lg:py-24">
          <div>
            <SectionTitle id="summary">Where {summary.total_services} services stand</SectionTitle>
            <p className="mt-3 text-muted">
              Last verified {formatDate(summary.last_verified)}
              {summary.oldest_verified !== summary.last_verified && <>, oldest record {formatDate(summary.oldest_verified)}</>}. Counts do not rank
              providers.
            </p>
          </div>
          <ul className="divide-y divide-line border-y border-line">
            {statuses.map(({ kind, count }) => <StatusRow key={kind} kind={kind} count={count} />)}
            {summary.requires_review > 0 && <StatusRow kind="requires_review" count={summary.requires_review} note="Also counted above." />}
          </ul>
        </section>

        <section aria-labelledby="coverage" className="pb-16 lg:pb-24">
          <SectionTitle id="coverage">Every connection, service by service</SectionTitle>
          <p className="mt-3 max-w-prose text-muted">Each connection negotiates its own keys, so protection on one says nothing about the next. Open a provider to see its services.</p>
          <div className="mt-8 border-t border-line">
          {providers.map((provider) => (
          <Fold key={provider.id} title={provider.name} hint={scopeCounts(provider.records)}>
          <table className="w-full text-left max-md:block">
            <thead className="sr-only">
              <tr><th scope="col">Service</th><th scope="col">Hybrid PQC status</th><th scope="col">Connections</th></tr>
            </thead>
              <tbody className="max-md:block">
                {provider.records.map((record) => (
                  <tr key={record.service.id} className="border-b border-line align-top max-md:block max-md:space-y-3 max-md:py-5 md:*:py-5">
                    <th scope="row" className="pr-6 font-semibold max-md:block md:w-[26%]">
                      <a className="quiet-link -my-2 inline-block py-2" href={`#/services/${record.service.id}`}>{record.service.name}</a>
                    </th>
                    <td className="pr-6 max-md:block md:w-[25%]"><Badge kind={record.derived.hybrid_pqc_status} /></td>
                    <td className="max-md:block"><Hops capability={hybridCapability(record)} labels /></td>
                  </tr>
                ))}
              </tbody>
          </table>
          </Fold>
          ))}
          </div>
        </section>
      </div>

      {news && news.items.length > 0 && (
        <section aria-labelledby="news" className="bg-sunken">
          <div className={`${CONTAINER} grid gap-x-16 gap-y-8 py-16 lg:grid-cols-[20rem_1fr] lg:py-24`}>
            <div>
              <SectionTitle id="news">Latest post-quantum news</SectionTitle>
              <p className="mt-3 text-muted">Headlines from official feeds. They are not reviewed and never change a status.</p>
              <a className="button mt-6" href="#/news">See all {news.items.length} headlines</a>
            </div>
            <NewsList news={news} items={news.items.slice(0, 5)} />
          </div>
        </section>
      )}
    </>
  )
}

function StatusRow({ kind, count, note }: { kind: BadgeKind; count: number; note?: string }) {
  return (
    <li>
      <a href={servicesHref({ status: kind })} className="group grid grid-cols-[3.5rem_1fr] items-center gap-x-4 gap-y-1 py-4 hover:bg-sunken sm:grid-cols-[4.5rem_17rem_1fr]">
        <span className="font-display text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl">{count}</span>
        <span className="group-hover:underline"><Badge kind={kind} /></span>
        <span className="text-muted max-sm:col-start-2">{STATUS_HELP[kind]} {note}</span>
      </a>
    </li>
  )
}

/** Every connection in the catalog as one upright line. The table below holds the same facts as text. */
function Loom({ providers }: { providers: { id: string; name: string; records: ServiceRecord[] }[] }) {
  const [active, setActive] = useState<string>()
  const groups = providers.map((provider) => ({
    ...provider,
    threads: provider.records.flatMap((record) => scopeRows(hybridCapability(record)).map((row) => ({ ...row, record }))),
  }))
  const all = groups.flatMap(({ threads }) => threads)
  const count = (state: string) => all.filter((thread) => thread.state === state).length

  return (
    <figure className="mt-12 sm:mt-14">
      <div role="img" aria-label={`${all.length} connections: ${SCOPE.map(({ key, label }) => `${count(key)} ${label.toLowerCase()}`).join(', ')}. The section below lists each one.`} className="flex flex-col gap-3 lg:flex-row lg:gap-10" onPointerLeave={() => setActive(undefined)}>
        {groups.map(({ id, name, threads }) => (
          <div key={id} className="min-w-0 max-lg:grid max-lg:grid-cols-[6.5rem_1fr] max-lg:items-center max-lg:gap-x-3 lg:basis-0" style={{ flexGrow: threads.length }}>
            <div className="flex h-11 max-lg:order-2 lg:h-36">
              {threads.map(({ record, connection, state, label }, index) => (
                <div
                  key={record.service.id + connection}
                  className="max-w-6 flex-1 cursor-pointer opacity-100 hover:brightness-150 lg:max-w-none"
                  onPointerEnter={() => setActive(`${record.service.name}, ${hopName(connection).toLowerCase()}: ${label.toLowerCase()}`)}
                  onClick={() => { window.location.hash = `#/services/${record.service.id}` }}
                >
                  <span className={`thread thread-${state}`} style={{ animationDelay: `${index * 18}ms` }} />
                </div>
              ))}
            </div>
            <p className="text-sm font-medium lg:mt-3 lg:border-t lg:border-line lg:pt-2.5">{name}</p>
          </div>
        ))}
      </div>
      <figcaption className="mt-8 flex flex-wrap items-start gap-x-12 gap-y-4">
        {SCOPE.map(({ key, label, help }) => (
          <span key={key} className="grid grid-cols-[auto_1fr] items-center gap-x-3">
            <span className="px-2.5"><Strand state={key} className="w-9" /></span>
            <span><strong className="font-semibold">{count(key)} {label.toLowerCase()}</strong><span className="block text-sm text-muted">{help}</span></span>
          </span>
        ))}
        <span aria-hidden="true" className="min-h-6 basis-full text-sm text-accent max-lg:hidden">{active ?? `Each line is one of ${all.length} connections. Point at one to see it.`}</span>
      </figcaption>
    </figure>
  )
}

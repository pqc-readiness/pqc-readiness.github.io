import type { ReactNode } from 'react'
import { STATUS_HELP, flagsOf, formatDate, hybridCapability, isCheckDue } from '../catalog'
import { Badge, CONTAINER, Fold, Hops, PageTitle, SCOPE, SectionTitle, scopeRows } from '../components'
import { servicesHref } from '../filters'
import { EventList } from './Changes'
import { NewsList } from './News'
import type { Catalog, History, News, ServiceRecord, Status } from '../types'

const STATUSES: Status[] = ['generally_available', 'phased_rollout', 'public_preview', 'planned', 'not_publicly_confirmed', 'documented_unsupported', 'deprecated']

/** Services with something to act on come first. */
function byProvider({ summary, services }: Catalog) {
  const rows = [...services].sort((a, b) => Number(b.derived.confirmed_hybrid_pqc) - Number(a.derived.confirmed_hybrid_pqc) || a.service.name.localeCompare(b.service.name, 'en'))
  return summary.providers.map((provider) => ({ ...provider, records: rows.filter((record) => record.service.provider === provider.id) }))
}

/** For example "6 services: 7 covered, 1 not covered, 3 not publicly confirmed". */
function scopeCounts(records: ServiceRecord[]): string {
  const states = records.flatMap((record) => scopeRows(hybridCapability(record)).map(({ state }) => state))
  const counts = SCOPE.map(({ key, label }) => ({ label, count: states.filter((state) => state === key).length })).filter(({ count }) => count > 0)
  return `${countServices(records)}: ${counts.map(({ label, count }) => `${count} ${label.toLowerCase()}`).join(', ')}`
}

export function Overview({ catalog, news, history }: { catalog: Catalog; news: News | null | undefined; history: History | null | undefined }) {
  const { summary, services } = catalog
  const providers = byProvider(catalog)
  const statuses = STATUSES.map((kind) => ({ kind, count: services.filter((record) => record.derived.hybrid_pqc_status === kind).length })).filter(({ count }) => count > 0)

  const due = services.filter((record) => isCheckDue(record)).length
  const unsettled = services.filter((record) => flagsOf(record).length > 0).length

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
          <ProviderSummary providers={providers} />
        </div>
      </div>

      <div className={CONTAINER}>
        <section aria-labelledby="summary" className="grid gap-x-16 gap-y-8 py-16 lg:grid-cols-[20rem_1fr] lg:py-24">
          <div>
            <SectionTitle id="summary">Where {summary.total_services} services stand</SectionTitle>
            <p className="mt-3 text-muted">
              Hybrid key exchange, as {summary.providers.length} providers document it. Counts do not rank providers.
            </p>
          </div>
          <ul className="divide-y divide-line border-y border-line">
            {statuses.map(({ kind, count }) => <StatusRow key={kind} href={servicesHref({ status: kind })} count={count} badge={<Badge kind={kind} />} help={STATUS_HELP[kind]} />)}
          </ul>
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">How well this is checked</h2>
            <p className="mt-3 text-muted">
              Documentation last checked {formatDate(summary.last_checked)}
              {summary.oldest_checked !== summary.last_checked && <>, oldest record {formatDate(summary.oldest_checked)}</>}. A check date does not mean a person reviewed the record.
            </p>
          </div>
          <ul className="divide-y divide-line border-y border-line">
            <StatusRow href={servicesHref({ review: 'pending' })} count={summary.pending_human_review} badge="Pending human review" help="Prepared from the cited pages. No person has signed off on the record yet." />
            <StatusRow href={servicesHref({ freshness: 'due' })} count={due} badge="Check due" help="A page behind the claim was last read more than 90 days ago." />
            {unsettled > 0 && <StatusRow href={servicesHref({ type: 'any', evidence: 'unsettled' })} count={unsettled} badge="Conflicting or incomplete evidence" help="Official pages disagree or cover only part of a claim." />}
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

        {history && history.events.length > 0 && (
          <section aria-labelledby="changes" className="grid gap-x-16 gap-y-8 pb-16 lg:grid-cols-[20rem_1fr] lg:pb-24">
            <div>
              <SectionTitle id="changes">Recent changes</SectionTitle>
              <p className="mt-3 text-muted">The latest changes to these records.</p>
              <a className="button mt-6" href="#/changes">See all {history.events.length} changes</a>
            </div>
            <EventList events={history.events.slice(0, 5)} showService />
          </section>
        )}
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

function StatusRow({ href, count, badge, help }: { href: string; count: number; badge: ReactNode; help: string }) {
  return (
    <li>
      <a href={href} className="group grid grid-cols-[3.5rem_1fr] items-center gap-x-4 gap-y-1 py-4 hover:bg-sunken sm:grid-cols-[4.5rem_17rem_1fr]">
        <span className="font-display text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl">{count}</span>
        <span className="font-medium group-hover:underline">{badge}</span>
        <span className="text-muted max-sm:col-start-2">{help}</span>
      </a>
    </li>
  )
}

/** One row per provider. Bars share one scale, so a segment's length is a number of connections, never a score. */
const countServices = ({ length }: ServiceRecord[]) => `${length} ${length === 1 ? 'service' : 'services'}`

function ProviderSummary({ providers }: { providers: { id: string; name: string; records: ServiceRecord[] }[] }) {
  const rows = providers.map((provider) => {
    const states = provider.records.flatMap((record) => scopeRows(hybridCapability(record)).map(({ state }) => state))
    const counts = SCOPE.map(({ key, label }) => ({ key, label: label.toLowerCase(), count: states.filter((state) => state === key).length }))
    return { ...provider, counts, total: states.length }
  })
  const longest = Math.max(...rows.map(({ total }) => total))

  return (
    <section aria-labelledby="providers" className="mt-12 sm:mt-14">
      <h2 id="providers" className="font-semibold">Connections by provider</h2>
      <ul className="mt-4 divide-y divide-line border-y border-line">
        {rows.map(({ id, name, records, counts, total }) => (
          <li key={id}>
            <a href={servicesHref({ provider: id })} className="group grid grid-cols-[1fr_auto_auto] items-center gap-x-4 gap-y-3 py-4 hover:bg-surface sm:grid-cols-[11rem_1fr_9rem_auto] sm:gap-x-6">
              <span>
                <span className="font-semibold group-hover:underline">{name}</span>
                <span className="block text-sm text-muted">{countServices(records)}</span>
              </span>
              <span aria-hidden="true" className="flex gap-0.5 max-sm:order-last max-sm:col-span-3">
                {counts.filter(({ count }) => count > 0).map(({ key, count }) => (
                  <span key={key} className={`share share-${key}`} style={{ width: `${(count / longest) * 100}%` }} />
                ))}
              </span>
              <span className="text-right">
                <strong className="font-semibold text-accent">{counts[0]!.count} covered</strong> <span className="text-muted">of {total}</span>
                <span className="sr-only"> connections, {counts.slice(1).map(({ label, count }) => `${count} ${label}`).join(', ')}</span>
              </span>
              <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 text-accent" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 3 5 5-5 5" /></svg>
            </a>
          </li>
        ))}
      </ul>
      <ul aria-label="All connections" className="mt-5 flex flex-wrap gap-x-10 gap-y-2 text-sm">
        {SCOPE.map(({ key, label, help }, index) => (
          <li key={key}>
            <a href={servicesHref({ scope: key })} className="group flex min-h-6 items-baseline gap-x-2.5">
              <span aria-hidden="true" className={`share share-${key} w-5 shrink-0`} />
              <span><strong className="font-semibold group-hover:underline">{rows.reduce((sum, { counts }) => sum + counts[index]!.count, 0)} {label.toLowerCase()}</strong> <span className="text-muted">{help}</span></span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

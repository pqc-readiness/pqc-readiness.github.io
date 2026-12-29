import { useState, type ReactNode } from 'react'
import { flagsOf, formatDate, humanize, hybridCapability, isCheckDue } from '../catalog'
import { Algorithm, Badge, CONTAINER, ExternalLink, Hops, PageHeader, ReviewState, SCOPE, scopeRows } from '../components'
import { FILTERS, NO_FILTERS, SORTS, activeFilters, filterServices, matchingCapabilities, showFilters, withFilter, type Filters } from '../filters'
import { download, toCsv, toJson } from '../export'
import { gapUrl, repositoryUrl } from '../repository'
import type { Catalog, ServiceRecord } from '../types'
import { MAX_COMPARED, compareHref } from './Compare'

export function Services({ catalog, filters, ignored }: { catalog: Catalog; filters: Filters; ignored: string[] }) {
  const results = filterServices(catalog, filters)
  const active = activeFilters(filters, catalog)
  const more = active.filter(({ key }) => FILTERS.find((filter) => filter.key === key)?.more).length
  const [open, setOpen] = useState(false)
  // Hidden filters that change the result must be visible, for example after opening a shared link.
  const [moreOpen, setMoreOpen] = useState(more > 0)
  const providers = new Map(catalog.summary.providers.map(({ id, name }) => [id, name]))
  const set = (key: keyof Filters, value: string) => showFilters(withFilter(filters, key, value, catalog), key === 'search')
  const repo = repositoryUrl()
  const save = (kind: 'csv' | 'json') => download(`pqc-readiness-${catalog.content_hash.slice(0, 12)}.${kind}`, kind === 'csv' ? 'text/csv;charset=utf-8' : 'application/json', kind === 'csv' ? toCsv(results, filters, catalog) : toJson(results, catalog))
  const reset = () => showFilters({ ...NO_FILTERS, sort: filters.sort, view: filters.view })

  const menu = ({ key, label, all, choices }: (typeof FILTERS)[number]) => (
    <Field key={key} label={label}>
      <select className="control" value={filters[key]} onChange={(event) => set(key, event.target.value)}>
        <option value="">{all}</option>
        {choices(catalog, filters.type).map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
      </select>
    </Field>
  )

  return (
    <>
      <PageHeader title="Service catalog" lead="Find what you run and see what its provider documents. Every record links to the provider's own pages.">
        <form role="search" aria-label="Filter services" className="mt-9 print:hidden" onSubmit={(event) => event.preventDefault()}>
          <Field label="Search">
            <input type="search" className="control min-h-14 text-lg" value={filters.search} onChange={(event) => set('search', event.target.value)} placeholder="Service, provider, algorithm, protocol or connection" />
          </Field>
          <button type="button" className="button mt-4 md:hidden" aria-expanded={open} aria-controls="filters" onClick={() => setOpen(!open)}>
            {open ? 'Hide filters' : `Show filters${active.length ? ` (${active.length} on)` : ''}`}
          </button>
          <div id="filters" className={open ? '' : 'max-md:hidden'}>
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{FILTERS.filter((filter) => !filter.more).map(menu)}</div>
            <button type="button" className="link mt-3 min-h-11 cursor-pointer" aria-expanded={moreOpen} aria-controls="more-filters" onClick={() => setMoreOpen(!moreOpen)}>
              {moreOpen ? 'Fewer filters' : `More filters${more ? ` (${more} on)` : ''}`}
            </button>
            <div id="more-filters" hidden={!moreOpen}>
              <div className="mt-2 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{FILTERS.filter((filter) => filter.more).map(menu)}</div>
              <p className="mt-4 max-w-[75ch] text-sm text-muted">
                A service is listed only when it matches every filter. Status, connection, coverage, algorithm, protocol and evidence must all match the same capability: the one chosen under Capability.
              </p>
            </div>
          </div>
        </form>
      </PageHeader>

      <div className={`${CONTAINER} pt-8 pb-20`}>
        {ignored.length > 0 && <p role="alert" className="mb-4 max-w-prose rounded bg-warn-soft px-4 py-3">This link has filters the catalog does not know, so they were ignored: {ignored.join(', ')}.</p>}
        {(active.length > 0 || filters.search) && (
          <ul aria-label="Active filters" className="mb-4 flex flex-wrap items-center gap-2">
            {filters.search && <Chip label="Search" value={filters.search} remove={() => set('search', '')} />}
            {active.map(({ key, label, value }) => <Chip key={key} label={label} value={value} remove={() => set(key, '')} />)}
            <li><button type="button" className="link min-h-11 cursor-pointer px-2" onClick={reset}>Clear all</button></li>
          </ul>
        )}
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
          <p role="status" className="min-h-6 font-semibold">{results.length} of {catalog.services.length} services</p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 print:hidden">
            <div role="group" aria-label="View" className="flex">
              {(['list', 'table'] as const).map((view) => (
                <button key={view} type="button" aria-pressed={filters.view === view} onClick={() => set('view', view)} className="min-h-11 cursor-pointer border border-control px-4 text-sm first:rounded-l last:-ml-px last:rounded-r aria-pressed:bg-ink aria-pressed:text-page">{humanize(view)}</button>
              ))}
            </div>
            <label className="flex items-center gap-3 text-sm">
              <span>Sort by</span>
              <select className="control w-auto" value={filters.sort} onChange={(event) => set('sort', event.target.value)}>
                {SORTS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          </div>
        </div>

        {results.length > 0 && (
          <p className="mt-2 flex flex-wrap gap-x-6 text-sm print:hidden">
            <button type="button" className="link min-h-11 cursor-pointer" onClick={() => save('csv')}>Download these results as CSV</button>
            <button type="button" className="link min-h-11 cursor-pointer" onClick={() => save('json')}>Download as JSON</button>
            {results.length >= 2 && results.length <= MAX_COMPARED && <a className="link flex min-h-11 items-center" href={compareHref(results.map(({ service }) => service.id))}>Compare these {results.length} services</a>}
          </p>
        )}

        {results.length === 0 ? (
          <div className="mt-5 border-y border-line py-16">
            <h2 className="text-2xl font-semibold tracking-tight">No services match these filters</h2>
            <p className="mt-2 max-w-prose text-muted">An empty result only describes this catalog. It does not mean a provider lacks the capability.</p>
            <p className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
              <button type="button" onClick={reset} className="button button-primary">Clear filters</button>
              {repo && <ExternalLink href={gapUrl(repo)}>Report a documentation gap</ExternalLink>}
            </p>
          </div>
        ) : filters.view === 'table' ? (
          <ServiceTable results={results} providers={providers} />
        ) : (
          <ul aria-label="Services" className="mt-5 border-t-2 border-ink">
            {results.map((record) => <ServiceRow key={record.service.id} record={record} provider={providers.get(record.service.provider)} filters={filters} />)}
          </ul>
        )}
      </div>
    </>
  )
}

function ServiceRow({ record, provider, filters }: { record: ServiceRecord; provider?: string; filters: Filters }) {
  const hybrid = hybridCapability(record)
  // The badge on the right is about hybrid key exchange. When the search was about something else, say what matched.
  const others = filters.type ? matchingCapabilities(record, filters).filter((cap) => cap !== hybrid) : []
  return (
    <li className="group relative grid gap-x-12 gap-y-5 border-b border-line py-7 hover:bg-sunken lg:grid-cols-[1fr_24rem]">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">
          {/* The link covers the whole row. */}
          <a href={`#/services/${record.service.id}`} className="quiet-link group-hover:decoration-accent after:absolute after:inset-0">{record.service.name}</a>
        </h2>
        <p className="mt-1 text-sm text-muted">
          {provider}, {humanize(record.service.category).toLowerCase()}. Documentation checked {formatDate(record.derived.evidence_checked)}
          {isCheckDue(record) && <strong className="font-medium text-warn"> (check due)</strong>}. <span className="relative z-1"><ReviewState record={record} /></span>.
        </p>
        <p className="mt-3 max-w-prose">{record.service.summary}</p>
      </div>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <Badge kind={record.derived.hybrid_pqc_status} />
          {flagsOf(record).map((flag) => <Badge key={flag} kind={flag} />)}
        </div>
        <Hops capability={hybrid} />
        {hybrid.algorithms.length > 0 && <p className="flex flex-wrap gap-1.5 text-sm">{hybrid.algorithms.map(({ name }) => <Algorithm key={name} name={name} />)}</p>}
        {others.length > 0 && (
          <div className="border-t border-line pt-3 text-sm">
            <p className="text-muted">Matches your filters, separate from hybrid key exchange:</p>
            <ul className="mt-1 space-y-1">{others.map((cap) => <li key={cap.id} className="flex flex-wrap items-center gap-x-3">{cap.name}<Badge kind={cap.status} /></li>)}</ul>
          </div>
        )}
      </div>
    </li>
  )
}

function ServiceTable({ results, providers }: { results: ServiceRecord[]; providers: Map<string, string> }) {
  return (
    <div className="relative mt-5 overflow-x-auto border-t-2 border-ink" tabIndex={0} role="region" aria-label="Services as a table">
      <table className="w-full min-w-5xl text-left text-sm">
        <thead className="border-b border-line">
          <tr>{['Service', 'Provider', 'Hybrid key exchange', 'Connections', 'Hybrid groups', 'Documentation checked', 'Human review'].map((title) => <th key={title} scope="col" className="py-3 pr-5 font-semibold">{title}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {results.map((record) => {
            const hybrid = hybridCapability(record)
            const rows = scopeRows(hybrid)
            return (
              <tr key={record.service.id} className="align-top *:py-3 *:pr-5 hover:bg-sunken">
                <th scope="row" className="font-semibold"><a className="quiet-link" href={`#/services/${record.service.id}`}>{record.service.name}</a></th>
                <td>{providers.get(record.service.provider)}</td>
                <td><Badge kind={hybrid.status} />{flagsOf(record).map((flag) => <span key={flag} className="mt-1 block"><Badge kind={flag} /></span>)}</td>
                <td>{SCOPE.map(({ key, label }) => ({ key, label, names: rows.filter(({ state }) => state === key).map(({ connection }) => humanize(connection)) })).filter(({ names }) => names.length).map(({ key, label, names }) => <span key={key} className="block"><span className={key === 'supported' ? 'font-semibold text-ok' : 'text-muted'}>{label}:</span> {names.join(', ')}</span>)}</td>
                <td>{hybrid.algorithms.length ? hybrid.algorithms.map(({ name }) => <span key={name} className="block font-mono text-[0.95em]">{name}</span>) : <span className="text-muted">None stated</span>}</td>
                <td className="whitespace-nowrap">{formatDate(record.derived.evidence_checked)}{isCheckDue(record) && <strong className="block font-medium text-warn">Check due</strong>}</td>
                <td><ReviewState record={record} /></td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function Chip({ label, value, remove }: { label: string; value: string; remove: () => void }) {
  return (
    <li>
      <button type="button" onClick={remove} className="flex min-h-11 cursor-pointer items-center gap-2 rounded border border-control px-3 text-sm hover:border-ink">
        <span className="sr-only">Remove filter</span>{' '}<span className="text-muted">{label}:</span> {value}
        <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
      </button>
    </li>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label>
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
    </label>
  )
}

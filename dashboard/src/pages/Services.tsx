import { useState } from 'react'
import { flagsOf, formatDate, humanize, hybridCapability, isCheckDue } from '../catalog'
import { Algorithm, Badge, CONTAINER, Hops, PageHeader, ReviewState } from '../components'
import { FILTERS, NO_FILTERS, SORTS, filterServices, replaceFilters, type Filters } from '../filters'
import type { Catalog } from '../types'

export function Services({ catalog, filters, ignored }: { catalog: Catalog; filters: Filters; ignored: string[] }) {
  const [showFilters, setShowFilters] = useState(false)
  const results = filterServices(catalog.services, filters)
  const providers = new Map(catalog.summary.providers.map(({ id, name }) => [id, name]))
  const set = (key: keyof Filters) => (event: { target: { value: string } }) => replaceFilters({ ...filters, [key]: event.target.value })
  const reset = () => replaceFilters(NO_FILTERS)
  const count = FILTERS.filter(({ key }) => filters[key]).length
  const active = filters.search || count > 0

  return (
    <>
      <PageHeader title="Service catalog" lead="Search by name, or narrow the list to what you run. Every record links to the provider's own pages.">
        <form role="search" aria-label="Filter services" className="mt-9" onSubmit={(event) => event.preventDefault()}>
          <Field label="Service name">
            <input type="search" className="control min-h-14 text-lg" value={filters.search} onChange={set('search')} placeholder="For example, Front Door" />
          </Field>
          <button type="button" className="button mt-4 md:hidden" aria-expanded={showFilters} aria-controls="filters" onClick={() => setShowFilters(!showFilters)}>
            {showFilters ? 'Hide filters' : `Show filters${count ? ` (${count} on)` : ''}`}
          </button>
          <div id="filters" className={`mt-5 grid gap-4 sm:grid-cols-2 md:grid-cols-3 ${showFilters ? '' : 'max-md:hidden'}`}>
            {FILTERS.map(({ key, label, all, choices }) => (
              <Field key={key} label={label}>
                <select className="control" value={filters[key]} onChange={set(key)}>
                  <option value="">{all}</option>
                  {choices(catalog).map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
                </select>
              </Field>
            ))}
            <Field label="Sort by">
              <select className="control" value={filters.sort} onChange={set('sort')}>
                {SORTS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
              </select>
            </Field>
          </div>
          <p className="mt-4 max-w-[70ch] text-sm text-muted">Status and evidence apply to the capability you choose. A service is listed only when one capability matches all of them.</p>
        </form>
      </PageHeader>

      <div className={`${CONTAINER} pt-8 pb-20`}>
        {ignored.length > 0 && <p role="alert" className="mb-4 max-w-prose rounded bg-warn-soft px-4 py-3">This link has filters the catalog does not know, so they were ignored: {ignored.join(', ')}.</p>}
        <div className="flex min-h-11 flex-wrap items-center gap-x-5">
          <p role="status" className="font-semibold">{results.length} of {catalog.services.length} services</p>
          {active && results.length > 0 && <button type="button" className="link min-h-11 cursor-pointer" onClick={reset}>Clear filters</button>}
        </div>

        {results.length === 0 ? (
          <div className="mt-3 border-y border-line py-16">
            <h2 className="text-2xl font-semibold tracking-tight">No services match these filters</h2>
            <p className="mt-2 max-w-prose text-muted">An empty result only describes this catalog. It does not mean a provider lacks the capability.</p>
            <button type="button" onClick={reset} className="button button-primary mt-6">Clear filters</button>
          </div>
        ) : (
          <ul className="mt-3 border-t-2 border-ink">
            {results.map((record) => {
              const hybrid = hybridCapability(record)
              return (
                <li key={record.service.id} className="group relative grid gap-x-12 gap-y-5 border-b border-line py-7 hover:bg-sunken lg:grid-cols-[1fr_24rem]">
                  <div>
                    <h2 className="text-xl font-semibold tracking-tight">
                      {/* The link covers the whole row. */}
                      <a href={`#/services/${record.service.id}`} className="quiet-link group-hover:decoration-accent after:absolute after:inset-0">{record.service.name}</a>
                    </h2>
                    <p className="mt-1 text-sm text-muted">
                      {providers.get(record.service.provider)}, {humanize(record.service.category).toLowerCase()}. Documentation checked {formatDate(record.verification.last_verified)}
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
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label>
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
    </label>
  )
}

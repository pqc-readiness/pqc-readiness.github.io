import { NO_FILTERS, STATUS_LABELS, TYPE_LABELS, filterServices, formatDate, humanize, hybridCapability, type Filters } from '../catalog'
import { Algorithm, Badge, PageTitle } from '../components'
import { replaceFilters } from '../router'
import type { Catalog } from '../types'

export function Services({ catalog, filters }: { catalog: Catalog; filters: Filters }) {
  const results = filterServices(catalog.services, filters)
  const types = [...new Set(catalog.services.flatMap((record) => record.capabilities.map((cap) => cap.type)))].sort()
  const set = (key: keyof Filters) => (event: { target: { value: string } }) => replaceFilters({ ...filters, [key]: event.target.value })
  const reset = () => replaceFilters(NO_FILTERS)
  const active = filters.search || filters.category || filters.status || filters.type

  return (
    <>
      <PageTitle>Service catalog</PageTitle>
      <form role="search" aria-label="Filter services" className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1.4fr_1.2fr_1.2fr]" onSubmit={(event) => event.preventDefault()}>
        <Field label="Service name" wide>
          <input type="search" className="control" value={filters.search} onChange={set('search')} placeholder="For example, Front Door" />
        </Field>
        <Field label="Category">
          <select className="control" value={filters.category} onChange={set('category')}>
            <option value="">All categories</option>
            {catalog.summary.categories.map((value) => <option key={value} value={value}>{humanize(value)}</option>)}
          </select>
        </Field>
        <Field label="Hybrid PQC status">
          <select className="control" value={filters.status} onChange={set('status')}>
            <option value="">All statuses</option>
            <option value="confirmed_hybrid">Any confirmed support</option>
            {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </Field>
        <Field label="Capability type">
          <select className="control" value={filters.type} onChange={set('type')}>
            <option value="">All types</option>
            {types.map((value) => <option key={value} value={value}>{TYPE_LABELS[value] ?? humanize(value)}</option>)}
          </select>
        </Field>
        <Field label="Sort by">
          <select className="control" value={filters.sort} onChange={set('sort')}>
            <option value="name">Service name</option>
            <option value="newest">Newest verification</option>
            <option value="oldest">Oldest verification</option>
          </select>
        </Field>
      </form>

      <div className="mt-6 flex min-h-8 flex-wrap items-center gap-x-4">
        <p role="status">{results.length} of {catalog.services.length} services</p>
        {active && results.length > 0 && <button type="button" className="link cursor-pointer" onClick={reset}>Clear filters</button>}
      </div>

      {results.length === 0 ? (
        <div className="panel mt-3 px-6 py-12 text-center">
          <h2 className="text-xl font-semibold">No services match these filters</h2>
          <p className="mx-auto mt-2 max-w-prose text-muted">
            An empty result only describes this catalog. It does not mean Azure lacks the capability.
          </p>
          <button type="button" onClick={reset} className="mt-5 min-h-11 cursor-pointer rounded-md bg-band px-5 font-medium text-band-ink">Clear filters</button>
        </div>
      ) : (
        <ul className="mt-3 grid gap-4 md:grid-cols-2">
          {results.map((record) => {
            const { algorithms } = hybridCapability(record)
            return (
              <li key={record.service.id} className="panel relative flex flex-col p-5 hover:border-accent">
                <h2 className="text-lg font-semibold">
                  {/* The link covers the whole card. */}
                  <a href={`#/services/${record.service.id}`} className="after:absolute after:inset-0 after:rounded-lg hover:underline">{record.service.name}</a>
                </h2>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Badge kind={record.derived.hybrid_pqc_status} />
                  {record.derived.requires_review && <Badge kind="requires_review" />}
                </div>
                <p className="mt-3 text-muted">{record.service.summary}</p>
                {algorithms.length > 0 && <p className="mt-3 flex flex-wrap gap-1.5 text-sm">{algorithms.map(({ name }) => <Algorithm key={name} name={name} />)}</p>}
                <p className="mt-auto pt-4 text-sm text-muted">{humanize(record.service.category)} · Verified {formatDate(record.verification.last_verified)}</p>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}

function Field({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <label className={wide ? 'sm:max-lg:col-span-2' : ''}>
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
    </label>
  )
}

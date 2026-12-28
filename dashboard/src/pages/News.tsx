import { useState } from 'react'
import { formatDate } from '../catalog'
import { CONTAINER, PageHeader, SectionTitle } from '../components'
import type { News } from '../types'

export function NewsPage({ news }: { news: News | null | undefined }) {
  const [publisher, setPublisher] = useState('')
  const items = news?.items.filter((item) => !publisher || news.sources.find((source) => source.id === item.source)?.publisher === publisher) ?? []
  const checks = news?.sources.map((source) => source.last_checked).filter((day) => day !== null).sort() ?? []

  const months = [...new Set(items.map((item) => item.published.slice(0, 7)))].map((month) => ({ month, group: items.filter((item) => item.published.startsWith(month)) }))

  return (
    <>
      <PageHeader title="Post-quantum news" lead="Recent headlines from the official feeds of cloud providers, standards bodies and government agencies. They are picked by keyword and nobody reviews them. A headline never changes a service's status in the catalog.">
        {news && (
          <div className="mt-9 flex flex-wrap items-end gap-x-8 gap-y-4">
            <label className="w-full sm:w-72">
              <span className="mb-1.5 block text-sm font-medium">Publisher</span>
              <select className="control" value={publisher} onChange={(event) => setPublisher(event.target.value)}>
                <option value="">All publishers</option>
                {news.publishers.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            <p role="status" className="text-muted sm:pb-2.5">{items.length} of {news.items.length} headlines. Feeds last checked {formatDate(checks.at(-1) ?? null)}.</p>
          </div>
        )}
      </PageHeader>
      <div className={`${CONTAINER} pb-20`}>
        {news === undefined ? (
          <p role="status" className="pt-12">Loading the news…</p>
        ) : news === null ? (
          <p role="alert" className="mt-12 max-w-prose rounded bg-warn-soft p-5">The news did not load. The rest of the site still works. Reload the page to try again.</p>
        ) : (
          <>
            {items.length === 0 && <p className="pt-12">No headlines from this publisher in the past year.</p>}
            {months.map(({ month, group }) => (
              <section key={month} aria-labelledby={`month-${month}`} className="grid gap-x-16 gap-y-4 pt-14 lg:grid-cols-[18rem_1fr]">
                <div><div className="lg:sticky lg:top-8"><SectionTitle id={`month-${month}`}>{formatMonth(month)}</SectionTitle></div></div>
                <NewsList news={news} items={group} />
              </section>
            ))}
            <section aria-labelledby="sources" className="mt-20 grid gap-x-16 gap-y-4 border-t-2 border-ink pt-8 lg:grid-cols-[18rem_1fr]">
              <SectionTitle id="sources">Sources</SectionTitle>
              <ul className="grid gap-x-10 gap-y-3 sm:grid-cols-2">
                {news.sources.map((source) => <li key={source.id}>{source.name}<span className="block text-sm text-muted">Read {formatDate(source.last_checked)}</span></li>)}
              </ul>
            </section>
          </>
        )}
      </div>
    </>
  )
}

const formatMonth = (month: string) => new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`))

export function NewsList({ news, items }: { news: News; items: News['items'] }) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {items.map((item) => (
        <li key={item.url} className="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[1fr_auto]">
          <div>
            <a className="quiet-link text-lg leading-snug font-medium" href={item.url} target="_blank" rel="noopener noreferrer">{item.title}<span className="sr-only"> (opens in a new tab)</span></a>
            <p className="mt-0.5 text-sm text-muted">{news.sources.find((source) => source.id === item.source)?.name ?? item.source}</p>
          </div>
          <time dateTime={item.published} className="text-sm text-muted sm:pt-1">{formatDate(item.published)}</time>
        </li>
      ))}
    </ul>
  )
}

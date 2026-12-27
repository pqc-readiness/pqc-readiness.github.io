import { useEffect, useRef, useState } from 'react'
import { loadCatalog } from './catalog'
import { PageTitle } from './components'
import { About } from './pages/About'
import { Overview } from './pages/Overview'
import { ServiceDetail } from './pages/ServiceDetail'
import { Services } from './pages/Services'
import { readFilters, useRoute } from './router'
import type { Catalog } from './types'

const SITE = 'Azure PQC Readiness Toolkit'
const NAV = [
  { href: '#/', label: 'Overview', match: (path: string) => path === '/' },
  { href: '#/services', label: 'Services', match: (path: string) => path.startsWith('/services') },
  { href: '#/about', label: 'About', match: (path: string) => path === '/about' },
]

export function App() {
  const [catalog, setCatalog] = useState<Catalog>()
  const [error, setError] = useState<string>()
  const [attempt, setAttempt] = useState(0)
  const { path, query } = useRoute()
  const main = useRef<HTMLElement>(null)
  const lastPath = useRef(path)

  useEffect(() => {
    const controller = new AbortController()
    loadCatalog(controller.signal).then(setCatalog, (reason: unknown) => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'The catalog could not be loaded.')
    })
    return () => controller.abort()
  }, [attempt])

  // After navigation, start at the top and move focus to the new heading, as a page load would.
  useEffect(() => {
    const heading = main.current?.querySelector('h1')
    document.title = heading && path !== '/' ? `${heading.textContent} | ${SITE}` : SITE
    if (lastPath.current !== path) {
      lastPath.current = path
      window.scrollTo(0, 0)
      heading?.focus({ preventScroll: true })
    }
  }, [path, catalog])

  return (
    <div className="flex min-h-dvh flex-col">
      <button
        type="button"
        onClick={() => main.current?.focus()}
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-10 focus:rounded focus:bg-surface focus:px-4 focus:py-2 focus:text-ink"
      >
        Skip to content
      </button>
      <header className="bg-band text-band-ink">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 px-4 py-2 sm:px-6">
          <a href="#/" className="flex min-h-11 items-center gap-3 font-semibold">
            <svg viewBox="0 0 28 12" className="h-3 w-7" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="5" cy="6" r="3.6" fill="currentColor" /><path d="M9.5 4.5h9M9.5 7.5h9" /><circle cx="23" cy="6" r="3.6" /></svg>
            {SITE}
          </a>
          <nav aria-label="Main" className="-mx-3 flex">
            {NAV.map(({ href, label, match }) => (
              <a key={href} href={href} aria-current={match(path) ? 'page' : undefined} className="flex min-h-11 items-center px-3 text-band-muted underline-offset-8 hover:text-band-ink aria-[current=page]:text-band-ink aria-[current=page]:underline aria-[current=page]:decoration-2">
                {label}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main ref={main} tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 sm:py-12">
        {path === '/about' ? (
          <About />
        ) : error ? (
          <div role="alert">
            <PageTitle>The catalog did not load</PageTitle>
            <p className="mt-3 max-w-prose text-muted">{error} Check your connection and try again.</p>
            <button type="button" className="mt-5 min-h-11 cursor-pointer rounded-md bg-band px-5 font-medium text-band-ink" onClick={() => { setError(undefined); setAttempt(attempt + 1) }}>Try again</button>
          </div>
        ) : catalog ? (
          <Page catalog={catalog} path={path} query={query} />
        ) : (
          <p role="status">Loading the catalog…</p>
        )}
      </main>
      <footer className="border-t border-line bg-surface text-sm text-muted">
        <div className="mx-auto max-w-6xl space-y-1 px-4 py-6 sm:px-6">
          <p>Independent open-source project. Not affiliated with, endorsed or supported by Microsoft.</p>
          <p>Tracks public documentation only. It does not show what your resources are configured to do or what a connection negotiated.</p>
          {catalog && <p>Catalog version <span className="font-mono">{catalog.content_hash.slice(0, 12)}</span></p>}
        </div>
      </footer>
    </div>
  )
}

function Page({ catalog, path, query }: { catalog: Catalog; path: string; query: URLSearchParams }) {
  if (path === '/') return <Overview catalog={catalog} />
  if (path === '/services') return <Services catalog={catalog} filters={readFilters(query)} />
  const id = path.match(/^\/services\/([a-z0-9-]+)$/)?.[1]
  const record = catalog.services.find((item) => item.service.id === id)
  // The key resets expanded sections when moving between services.
  if (record) return <ServiceDetail key={id} record={record} />
  return (
    <>
      <PageTitle>Page not found</PageTitle>
      <p className="mt-3 text-muted">There is no page at this address. <a className="link" href="#/services">Browse all services</a></p>
    </>
  )
}

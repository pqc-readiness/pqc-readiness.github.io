import { Component, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { loadCatalog, loadHistory, loadNews } from './catalog'
import { CONTAINER, PageHeader } from './components'
import { About } from './pages/About'
import { Changes } from './pages/Changes'
import { Compare } from './pages/Compare'
import { Glossary } from './pages/Glossary'
import { Methodology } from './pages/Methodology'
import { NewsPage } from './pages/News'
import { Overview } from './pages/Overview'
import { ServiceDetail } from './pages/ServiceDetail'
import { Services } from './pages/Services'
import { readFilters } from './filters'
import { gapUrl, repositoryUrl } from './repository'
import { useRoute } from './router'
import type { Catalog, History, News } from './types'

const SITE = 'PQC Readiness Toolkit'
const NAV = [
  { href: '#/', label: 'Overview', match: (path: string) => path === '/' },
  { href: '#/services', label: 'Services', match: (path: string) => path.startsWith('/services') },
  { href: '#/simulator', label: 'Test a site', match: (path: string) => path === '/simulator' },
  { href: '#/news', label: 'News', match: (path: string) => path === '/news' },
  { href: '#/about', label: 'About', match: (path: string) => path === '/about' },
]

const MORE = [
  { href: '#/compare', label: 'Compare services' },
  { href: '#/changes', label: "What's changed" },
  { href: '#/methodology', label: 'Methodology' },
  { href: '#/glossary', label: 'Glossary' },
]

export function App() {
  const [catalog, setCatalog] = useState<Catalog>()
  // Undefined while loading, null when it failed. The catalog still works without news.
  const [news, setNews] = useState<News | null>()
  const [history, setHistory] = useState<History | null>()
  // Loaded when first opened, because most visitors never need it. Null when it failed.
  const [Simulator, setSimulator] = useState<ComponentType | null>()
  const [error, setError] = useState<string>()
  const [attempt, setAttempt] = useState(0)
  const { path: address, query } = useRoute()
  // A service page can be opened at one of its parts. That is still the same page.
  const [, servicePath, part] = address.match(/^(\/services\/[^/]+)\/([\w-]+)$/) ?? []
  const path = servicePath ?? address
  const repo = repositoryUrl()
  const main = useRef<HTMLElement>(null)
  const lastPath = useRef(path)

  useEffect(() => {
    const controller = new AbortController()
    loadCatalog(controller.signal).then(setCatalog, (reason: unknown) => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'The catalog could not be loaded.')
    })
    loadNews(controller.signal).then(setNews, () => { if (!controller.signal.aborted) setNews(null) })
    loadHistory(controller.signal).then(setHistory, () => { if (!controller.signal.aborted) setHistory(null) })
    return () => controller.abort()
  }, [attempt])

  const wantsSimulator = path === '/simulator' && Simulator === undefined
  useEffect(() => {
    if (wantsSimulator) import('./pages/Simulator').then((page) => setSimulator(() => page.Simulator), () => setSimulator(null))
  }, [wantsSimulator])

  // Paper cannot be clicked, so printing opens every folded section and closes it again afterwards.
  useEffect(() => {
    let opened: HTMLDetailsElement[] = []
    const before = () => {
      opened = [...document.querySelectorAll<HTMLDetailsElement>('details:not([open])')]
      for (const item of opened) item.open = true
    }
    const after = () => {
      for (const item of opened) item.open = false
      opened = []
    }
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => {
      window.removeEventListener('beforeprint', before)
      window.removeEventListener('afterprint', after)
    }
  }, [])

  // After navigation, start at the top and move focus to the new heading, as a page load would.
  useEffect(() => {
    const heading = main.current?.querySelector('h1')
    document.title = heading && path !== '/' ? `${heading.textContent} | ${SITE}` : SITE
    // A page that is still loading has no heading yet. This runs again when it has.
    if (heading && lastPath.current !== path) {
      lastPath.current = path
      if (part) return // The page goes to that part itself.
      window.scrollTo(0, 0)
      heading.focus({ preventScroll: true })
    }
  }, [path, catalog, news === undefined, Simulator])

  return (
    <div className="flex min-h-dvh flex-col">
      <button
        type="button"
        onClick={() => main.current?.focus()}
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-10 focus:rounded focus:bg-surface focus:px-4 focus:py-2 focus:text-ink"
      >
        Skip to content
      </button>
      <header className="on-band">
        <div className={`${CONTAINER} flex flex-wrap items-center justify-between gap-x-8 border-b border-line py-3`}>
          <a href="#/" className="flex min-h-11 items-center gap-3 font-display text-lg font-semibold">
            <svg viewBox="0 0 28 12" className="h-4 w-9 text-accent" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="5" cy="6" r="3.6" fill="currentColor" /><path d="M9.5 4.5h9M9.5 7.5h9" /><circle cx="23" cy="6" r="3.6" /></svg>
            {SITE}
          </a>
          <nav aria-label="Main" className="-mx-2 flex sm:-mx-3">
            {NAV.map(({ href, label, match }) => (
              <a key={href} href={href} aria-current={match(path) ? 'page' : undefined} className="flex min-h-11 items-center px-2 text-sm text-muted decoration-accent underline-offset-8 hover:text-ink aria-[current=page]:text-ink aria-[current=page]:underline aria-[current=page]:decoration-2 sm:px-3 sm:text-base">
                {label}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main ref={main} tabIndex={-1} className="w-full flex-1">
        <ErrorBoundary key={path}>
        {path === '/about' ? (
          <About />
        ) : path === '/simulator' ? (
          Simulator ? (
            <Simulator />
          ) : Simulator === null ? (
            <div role="alert">
              <PageHeader title="This page did not load" lead="Check your connection and try again. The rest of the site still works.">
                <button type="button" className="button button-primary mt-7" onClick={() => setSimulator(undefined)}>Try again</button>
              </PageHeader>
            </div>
          ) : (
            <div className="on-band min-h-[60vh]"><p role="status" className={`${CONTAINER} py-14 text-muted`}>Loading…</p></div>
          )
        ) : path === '/methodology' ? (
          <Methodology />
        ) : path === '/glossary' ? (
          <Glossary />
        ) : path === '/news' ? (
          <NewsPage news={news} />
        ) : path === '/changes' ? (
          <Changes history={history} />
        ) : error ? (
          <div role="alert">
            <PageHeader title="The catalog did not load" lead={`${error} Check your connection and try again.`}>
            <button type="button" className="button button-primary mt-7" onClick={() => { setError(undefined); setAttempt(attempt + 1) }}>Try again</button>
            </PageHeader>
          </div>
        ) : catalog ? (
          <Page catalog={catalog} news={news} history={history} path={path} part={part} query={query} />
        ) : (
          <div className="on-band min-h-[60vh]"><p role="status" className={`${CONTAINER} py-14 text-muted`}>Loading the catalog…</p></div>
        )}
        </ErrorBoundary>
      </main>
      <footer className="border-t border-line bg-surface text-sm text-muted">
        <nav aria-label="More" className={`${CONTAINER} flex flex-wrap gap-x-7 pt-6`}>
          {MORE.map(({ href, label }) => <a key={href} href={href} aria-current={`#${path}` === href ? 'page' : undefined} className="link flex min-h-11 items-center">{label}</a>)}
          {repo && <a href={gapUrl(repo)} target="_blank" rel="noopener noreferrer" className="link flex min-h-11 items-center">Report a documentation gap <span className="sr-only">(opens in a new tab)</span></a>}
        </nav>
        <div className={`${CONTAINER} grid gap-x-12 gap-y-3 pt-4 pb-10 lg:grid-cols-[1fr_1fr_auto]`}>
          <p>Independent open-source project. Not affiliated with, endorsed or supported by any provider listed here.</p>
          <p>Tracks public documentation only. It does not show what your resources are configured to do or what a connection negotiated.</p>
          {catalog && <p>Catalog version <span className="font-mono">{catalog.content_hash.slice(0, 12)}</span></p>}
        </div>
      </footer>
    </div>
  )
}

/** Keeps one broken page from blanking the site. Moving to another page clears it. */
class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert">
        <PageHeader title="This page could not be shown" lead="Something on this page is broken. The rest of the site still works. This says nothing about any service.">
          <a className="button button-primary mt-7" href="#/services">Browse all services</a>
        </PageHeader>
      </div>
    )
  }
}

function Page({ catalog, news, history, path, part, query }: { catalog: Catalog; news: News | null | undefined; history: History | null | undefined; path: string; part?: string; query: URLSearchParams }) {
  if (path === '/') return <Overview catalog={catalog} news={news} history={history} />
  if (path === '/services') return <Services catalog={catalog} {...readFilters(query, catalog)} />
  if (path === '/compare') return <Compare catalog={catalog} query={query} />
  const id = path.match(/^\/services\/([a-z0-9-]+)$/)?.[1]
  const record = catalog.services.find((item) => item.service.id === id)
  // The key resets expanded sections when moving between services.
  if (record) return <ServiceDetail key={id} record={record} history={history} part={part} provider={catalog.summary.providers.find((item) => item.id === record.service.provider)?.name ?? record.service.provider} />
  return (
    <PageHeader title="Page not found" lead="There is no page at this address.">
      <a className="button button-primary mt-7" href="#/services">Browse all services</a>
    </PageHeader>
  )
}

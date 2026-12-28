import { useSyncExternalStore } from 'react'
import { NO_FILTERS, type Filters } from './catalog'

// Hash routes work on any static host, including GitHub Pages, without server rewrites.

function subscribe(listener: () => void) {
  window.addEventListener('hashchange', listener)
  return () => window.removeEventListener('hashchange', listener)
}

export function useRoute(): { path: string; query: URLSearchParams } {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  const [path = '', query = ''] = hash.replace(/^#/, '').split('?')
  return { path: path || '/', query: new URLSearchParams(query) }
}

export function servicesHref(filters: Partial<Filters> = {}): string {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value && value !== NO_FILTERS[key as keyof Filters]) query.set(key, value)
  }
  return `#/services${query.size ? `?${query}` : ''}`
}

export function readFilters(query: URLSearchParams): Filters {
  const read = (key: keyof Filters) => query.get(key) ?? NO_FILTERS[key]
  return { search: read('search'), provider: read('provider'), category: read('category'), status: read('status'), type: read('type'), sort: read('sort') }
}

/** Update filters without adding a history entry for every keystroke. */
export function replaceFilters(filters: Filters) {
  window.history.replaceState(null, '', servicesHref(filters))
  window.dispatchEvent(new HashChangeEvent('hashchange'))
}

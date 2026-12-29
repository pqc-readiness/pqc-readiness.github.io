import { cleanup } from '@testing-library/react'
import axe from 'axe-core'
import { describe, expect, test } from 'vitest'
import { open } from './testing'

// Rules that need a real layout, such as contrast, cannot run here. They are checked in a browser.
const PAGES = [
  '#/', '#/services', '#/services?view=table', '#/services?provider=aws&scope=supported', '#/services?search=nothing-matches', '#/services/azure-front-door', '#/services/azure-storage',
  '#/services/cloudflare-tunnel', '#/compare', '#/compare?services=azure-front-door,amazon-cloudfront,aws-site-to-site-vpn', '#/changes', '#/methodology', '#/glossary', '#/simulator', '#/news', '#/about', '#/gone',
]

describe('accessibility', () => {
  test.each(PAGES)('%s has no detectable problems', async (page) => {
    await open(page)
    for (const item of document.querySelectorAll('details')) item.open = true
    const { violations, passes } = await axe.run(document.body, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'], rules: { 'color-contrast': { enabled: false } } })
    expect(passes.length).toBeGreaterThan(5)
    expect(violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.html.slice(0, 160)).join(' | ')}`)).toEqual([])
    cleanup()
  })
})

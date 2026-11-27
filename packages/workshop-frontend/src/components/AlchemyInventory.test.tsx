// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import AlchemyInventory from './AlchemyInventory'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
it('separates production and sandbox, keeps backlog separate and flags stale evidence', async () => {
  const coverage = { sourcesReviewed: 2, sourcesInScope: 3, auditedQueues: 1, sandboxQueues: 1, pending: [] }
  const row = { kind: 'Queue', name: 'orders', detail: 'queue policy', drift: 'Matches', backlog: 42 }
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ schemaVersion: 1, checkedAt: '2020-01-01T00:00:00Z', coverage,
    resources: [{ ...row, environment: 'Production', manager: 'Wrangler' }, { ...row, name: 'test-orders', environment: 'Sandbox', manager: 'Alchemy' }] })))
  const container = document.createElement('div'), root = createRoot(container)
  try {
    await act(async () => { root.render(<AlchemyInventory />) })
    expect(container.textContent).toContain('42 waiting')
    expect(container.textContent).toContain('Check overdue')
    expect(container.querySelector('tbody')?.textContent).not.toContain('test-orders')
    await act(async () => { Array.from(container.querySelectorAll('button')).find(b => b.textContent === 'Sandbox')!.click() })
    expect(container.querySelector('tbody')?.textContent).toContain('test-orders')
    expect(container.textContent).not.toContain('Queue health')
    const select = container.querySelector<HTMLSelectElement>('[aria-label="Filter by configuration drift"]')!
    await act(async () => { select.value = 'Drift'; select.dispatchEvent(new Event('change', { bubbles: true })) })
    expect(container.textContent).toContain('No resources match')
  } finally { await act(async () => root.unmount()); vi.unstubAllGlobals() }
})

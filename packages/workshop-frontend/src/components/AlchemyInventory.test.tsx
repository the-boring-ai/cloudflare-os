// @vitest-environment jsdom
import { act, createElement } from 'react'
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
    await act(async () => { root.render(createElement(AlchemyInventory)) })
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

it('renders both throughput windows with the same backlog and preserves the page title', async () => {
  const coverage = { sourcesReviewed: 1, sourcesInScope: 1, auditedQueues: 1, sandboxQueues: 0, pending: [] }
  const counts = (enqueued: number, acknowledged: number) => [{name: 'orders', enqueued, acknowledged}]
  const pipeline = { observedAt: '2026-11-28T00:31:00Z', lanes: [{name:'orders',label:'Customer orders',backlog:25,ageMinutes:null}],
    windows: [
      { start:'2026-11-28T00:00:00Z',end:'2026-11-28T00:15:00Z', counts:counts(100,80) },
      { start:'2026-11-28T00:15:00Z',end:'2026-11-28T00:30:00Z', counts:counts(42,47) },
    ] }
  vi.stubGlobal('fetch',vi.fn(async () => Response.json({schemaVersion:1,checkedAt:pipeline.observedAt,coverage,resources:[],pipeline})))
  const container = document.body.appendChild(document.createElement('div')), root = createRoot(container)
  document.title = 'Bily OS'
  try {
    await act(async () => root.render(createElement(AlchemyInventory)))
    const cells = () => Array.from(container.querySelectorAll('[aria-label="Queue throughput"] tbody td'), cell => cell.textContent)
    await vi.waitFor(() => expect(cells()).toEqual(['42','47','25','Unknown']), {timeout:10000})
    const button = (name:string) => Array.from(container.querySelectorAll('button')).find(b=>b.textContent === name)!
    expect(button('Later').disabled).toBe(true)
    button('Earlier').click()
    await vi.waitFor(() => expect(cells()).toEqual(['100','80','25','Unknown']))
    expect(button('Earlier').disabled).toBe(true)
    expect(document.title).toBe('Bily OS')
    await act(async () => button('Sandbox').click())
    expect(container.querySelector('[aria-label="Queue throughput"]')).toBeNull()
  } finally { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals() }
},15000)

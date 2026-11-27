import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowClockwise } from '@phosphor-icons/react'

type Environment = 'Production' | 'Sandbox'
type Drift = 'Matches' | 'Drift' | 'Unchecked'
type Resource = {
  name: string; kind: string; manager: string; environment: Environment; drift: Drift; detail: string;
  differences?: string[]; backlog?: number
}
type Inventory = {
  schemaVersion: 1; checkedAt: string; resources: Resource[]; pipeline?: unknown;
  coverage: { sourcesReviewed: number; sourcesInScope: number; auditedQueues: number; sandboxQueues: number; pending: string[] }
}

const control = 'rounded-lg border border-kumo-line bg-kumo-base px-3 py-2 text-sm text-kumo-default'
const subtle = 'text-sm text-kumo-subtle'
const pageSize = 30

function QueueThroughput({ pipeline }: { pipeline: unknown }) {
  const container = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    let dispose: (() => void) | undefined
    setFailed(false)
    if (pipeline) void import('./AlchemyPipeline').then(({ mountPipeline }) => {
      if (active && container.current) dispose = mountPipeline(container.current, pipeline)
    }).catch(() => { if (active) setFailed(true) })
    return () => { active = false; dispose?.() }
  }, [pipeline])
  return <div className="mt-7"><div ref={container} />{(!pipeline || failed) &&
    <p className={subtle} role="status">Queue throughput is unavailable for this snapshot.</p>}</div>
}

export default function AlchemyInventory() {
  const [inventory, setInventory] = useState<Inventory | null>(null)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(true)
  const [environment, setEnvironment] = useState<Environment>('Production')
  const [manager, setManager] = useState('')
  const [drift, setDrift] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => {
    const abort = new AbortController()
    setLoading(true)
    fetch('/api/alchemy/inventory', { signal: abort.signal, cache: 'no-store', headers: { Accept: 'application/json' } })
      .then(async response => {
        if (response.status === 403) throw new Error('Administrator access is required to view infrastructure.')
        if (!response.ok) throw new Error('The infrastructure check is unavailable.')
        const value: Inventory = await response.json()
        if (value.schemaVersion !== 1 || !Number.isFinite(Date.parse(value.checkedAt)) || !value.coverage ||
            !Array.isArray(value.coverage.pending) || !Array.isArray(value.resources)) throw new Error('The inventory could not be read.')
        if (!abort.signal.aborted) { setInventory(value); setError(''); setNow(Date.now()) }
      })
      .catch((reason: Error) => { if (!abort.signal.aborted) { setError(reason.message); setInventory(null) } })
      .finally(() => { if (!abort.signal.aborted) setLoading(false) })
    return () => abort.abort()
  }, [revision])

  const rows = useMemo(() => inventory?.resources.filter(r => r.environment === environment) ?? [], [inventory, environment])
  const managers = [...new Set(rows.map(r => r.manager))].toSorted()
  const search = query.trim().toLowerCase()
  const filtered = rows.filter(r => (!manager || r.manager === manager) && (!drift || r.drift === drift) &&
    (!search || [r.name, r.kind, r.detail, r.manager].some(s => s.toLowerCase().includes(search))))
  const lastPage = Math.max(0, Math.ceil(filtered.length / pageSize) - 1)
  const current = Math.min(page, lastPage)
  const age = inventory ? now - Date.parse(inventory.checkedAt) : 0
  const queued = rows.filter(r => typeof r.backlog === 'number' && r.backlog > 0).toSorted((a, b) => b.backlog! - a.backlog!)
  const selectScope = (value: Environment) => { setEnvironment(value); setManager(''); setDrift(''); setPage(0) }

  return <main className="mx-auto w-full max-w-7xl px-5 py-8 sm:px-10">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div><h1 className="text-2xl font-semibold tracking-tight text-kumo-default">Alchemy</h1>
        <p className={subtle + ' mt-1'}>Cloudflare resource ownership and configuration drift.</p></div>
      <button type="button" className={control + ' flex items-center gap-2 disabled:opacity-50'} disabled={loading} onClick={() => setRevision(r => r + 1)}><ArrowClockwise size={15} /> Refresh</button>
    </header>
    {error && <p role="alert" className="mt-6 text-kumo-danger">{error}</p>}
    {!inventory && loading && <p role="status" className={subtle + ' mt-6'}>Loading inventory…</p>}
    {inventory && <>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-kumo-line pb-4">
        <div className="flex gap-2" role="group" aria-label="Cloudflare environment">
          {(['Production', 'Sandbox'] as const).map(value => <button key={value} type="button" aria-pressed={environment === value} className={control + (environment === value ? ' font-semibold bg-kumo-tint' : '')} onClick={() => selectScope(value)}>{value}</button>)}
        </div>
        <p className={subtle}>{age > 30 * 3600000 && <strong className="text-kumo-danger">Check overdue · </strong>}Last checked <time dateTime={inventory.checkedAt}>{new Date(inventory.checkedAt).toLocaleString()}</time></p>
      </div>
      <dl className="my-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[['Wrangler', rows.filter(r => r.manager === 'Wrangler').length], ['Alchemy', rows.filter(r => r.manager === 'Alchemy').length], ['Drift detected', rows.filter(r => r.drift === 'Drift').length], ['Unchecked', rows.filter(r => r.drift === 'Unchecked').length]].map(([label, n]) =>
          <div key={label} className="border-l border-kumo-line pl-3"><dt className={subtle}>{label}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums text-kumo-default">{n}</dd></div>)}
      </dl>
      <p className={subtle}>{environment === 'Production'
        ? `Wrangler sources reviewed: ${inventory.coverage.sourcesReviewed} of ${inventory.coverage.sourcesInScope}. Detailed queue checks: ${inventory.coverage.auditedQueues}.`
        : `${inventory.coverage.sandboxQueues} queues in the Free account. Delivery probes use 24-hour retention and shorter retries.`}</p>
      <div className="my-4 flex flex-wrap gap-2">
        <input aria-label="Search resources" placeholder="Search resources" className={control + ' min-w-44 grow'} value={query} onChange={e => { setQuery(e.target.value); setPage(0) }} />
        <select aria-label="Filter by manager" className={control} value={manager} onChange={e => { setManager(e.target.value); setPage(0) }}><option value="">All managers</option>{managers.map(m => <option key={m}>{m}</option>)}</select>
        <select aria-label="Filter by configuration drift" className={control} value={drift} onChange={e => { setDrift(e.target.value); setPage(0) }}><option value="">All drift states</option>{['Matches', 'Drift', 'Unchecked'].map(d => <option key={d}>{d}</option>)}</select>
      </div>
      <div className="overflow-x-auto rounded-lg border border-kumo-line">
        <table className="w-full text-left text-sm"><caption className="sr-only">{environment} infrastructure</caption>
          <thead className="bg-kumo-elevated text-kumo-subtle"><tr>{['Resource', 'Manager', 'Drift'].map(h => <th key={h} scope="col" className="px-4 py-2 font-medium">{h}</th>)}</tr></thead>
          <tbody>{filtered.slice(current * pageSize, (current + 1) * pageSize).map(r => <tr key={r.kind + '/' + r.name} className="border-t border-kumo-line align-top">
            <td className="px-4 py-3"><details><summary className="cursor-pointer break-words font-medium text-kumo-default">{r.name}<span className="ml-2 text-xs font-normal text-kumo-subtle">{r.kind}</span></summary>
              <p className={subtle + ' mt-2'}>{r.detail}</p>{r.differences?.map(d => <p key={d} className="mt-1 text-kumo-danger">{d}</p>)}</details></td>
            <td className="whitespace-nowrap px-4 py-3">{r.manager}</td><td className={'whitespace-nowrap px-4 py-3 ' + (r.drift === 'Drift' ? 'font-semibold text-kumo-danger' : '')}>{r.drift}</td></tr>)}</tbody></table>
        {!filtered.length && <p className={subtle + ' p-5'}>No resources match these filters.</p>}
      </div>
      <div className="mt-3 flex items-center justify-between gap-3"><span className={subtle}>{filtered.length ? `${current * pageSize + 1}–${Math.min((current + 1) * pageSize, filtered.length)} of ${filtered.length} resources` : '0 resources'}</span>
        {lastPage > 0 && <div className="flex gap-2"><button type="button" className={control} disabled={!current} onClick={() => setPage(current - 1)}>Previous</button><button type="button" className={control} disabled={current === lastPage} onClick={() => setPage(current + 1)}>Next</button></div>}</div>
      {environment === 'Production' && <QueueThroughput pipeline={inventory.pipeline} />}
      {environment === 'Production' && <section className="mt-7"><h2 className="font-semibold text-kumo-default">Queue health</h2>
        {queued.length ? <ul className={subtle + ' mt-2 space-y-1'}>{queued.map(r => <li key={r.name}>{r.name} · {r.backlog!.toLocaleString()} waiting</li>)}</ul> : <p className={subtle + ' mt-1'}>No backlog on the checked queues.</p>}</section>}
      {inventory.coverage.pending.length > 0 && <section className="mt-5"><h2 className="font-semibold text-kumo-default">Migration follow-up</h2><ul className={subtle + ' mt-1 space-y-1'}>{inventory.coverage.pending.map(note => <li key={note}>{note}</li>)}</ul></section>}
    </>}
  </main>
}

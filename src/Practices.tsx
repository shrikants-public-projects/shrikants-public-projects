import { Search, ChevronRight } from 'lucide-react'
import { formatDate } from './format'
import { PracticeAvatar } from './PracticeImage'
import type { Practice } from './types'

type Filter = 'all' | 'customer' | 'prospect'
const filters: ReadonlyArray<{ value: Filter; label: string }> = [
  { value: 'all', label: 'All' }, { value: 'customer', label: 'Customers' }, { value: 'prospect', label: 'Prospects' },
]

export function matchingPractices(practices: Practice[], search: string, filter: Filter) {
  return practices.filter(p => (filter === 'all' || p.status === filter) &&
    [p.name, ...p.contacts.flatMap(c => [c.name, c.email])].some(value => value.toLowerCase().includes(search.trim().toLowerCase())))
    .toSorted((a, b) => a.name.localeCompare(b.name))
}

export function Practices({ count, results, selected, select, search, setSearch, filter, setFilter }: {
  count: number; results: Practice[]; selected?: string; select: (id: string) => void
  search: string; setSearch: (search: string) => void; filter: Filter; setFilter: (filter: Filter) => void
}) {
  return <>
    <header className="list-heading">
      <div><h1>Practices</h1><p>{count} business relationships</p></div>
    </header>
    <div className="directory-controls">
      <label className="search"><Search size={17} /><input value={search} onChange={e => setSearch(e.target.value)}
        placeholder="Search practices or contacts" aria-label="Search practices or contacts" /></label>
      <div className="filters" aria-label="Filter practices">
        {filters.map(({ value, label }) =>
          <button key={value} className="chip" aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}
      </div>
    </div>
    <div className="queue-body">
      {!results.length && <div className="empty"><strong>No matching practices</strong><button className="button" onClick={() => { setSearch(''); setFilter('all') }}>Clear filters</button></div>}
      <ul className="queue-list">{results.map(p => <li key={p.id}><button className={'queue-row' + (selected === p.id ? ' selected' : '')}
        aria-current={selected === p.id ? 'true' : undefined} onClick={() => select(p.id)}>
        <PracticeAvatar practice={p}/><span className="queue-copy"><strong>{p.name}</strong>
          <span>{p.action?.title ?? 'No immediate action'}</span>
          <small><span className="capitalize">{p.status}</span>{p.lastContact && ' · Last contact ' + formatDate(p.lastContact)}</small>
        </span><ChevronRight size={16} className="row-arrow" />
      </button></li>)}</ul>
    </div>
  </>
}

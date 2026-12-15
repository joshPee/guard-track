'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { PageHeader } from '@/components/ui/page-header'
import { Breadcrumb } from '@/components/ui/breadcrumb'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { NumberTicker } from '@/components/magicui/number-ticker'
import {
  Package, Boxes, PackageCheck, PackageMinus, AlertTriangle, ClipboardList,
  ExternalLink, RefreshCw, Search, Wrench,
} from 'lucide-react'
import { cn } from '@/lib/utils'

interface EquipmentSummary {
  available: boolean
  stats: {
    totalItems: number
    totalUnits: number
    availableUnits: number
    issuedOutstanding: number
    lowStockItems: number
    openIssues: number
    pendingBookings: number
    damagedActive: number
    missingActive: number
  }
  equipment: any[]
  lowStock: any[]
  openIssues: any[]
  pendingBookings: any[]
  damagedRecords: any[]
  missingRecords: any[]
}

const TABS = [
  { key: 'inventory', label: 'Inventory', icon: Boxes },
  { key: 'issues', label: 'Open Issues', icon: ClipboardList },
  { key: 'bookings', label: 'Pending Bookings', icon: PackageCheck },
  { key: 'lowstock', label: 'Low Stock', icon: AlertTriangle },
  { key: 'damaged', label: 'Damaged', icon: Wrench },
  { key: 'missing', label: 'Missing', icon: PackageMinus },
] as const

type TabKey = (typeof TABS)[number]['key']

const fmtDate = (v?: string | null) => (v ? new Date(v).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
const fmtDateTime = (v?: string | null) => (v ? new Date(v).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—')

function StockBar({ available, total }: { available: number; total: number }) {
  const pct = total > 0 ? Math.round((available / total) * 100) : 0
  return (
    <div className="flex items-center gap-2 min-w-[90px]">
      <div className="h-1.5 flex-1 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
        <div className={cn('h-full rounded-full', pct <= 20 ? 'bg-rose-500' : pct <= 50 ? 'bg-amber-500' : 'bg-emerald-500')} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-[10px] text-slate-400 w-8 text-right">{pct}%</span>
    </div>
  )
}

export default function EquipmentAssetsPage() {
  const [data, setData] = useState<EquipmentSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<TabKey>('inventory')
  const [search, setSearch] = useState('')
  const [lastUpdated, setLastUpdated] = useState('')

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/equipment-assets', { cache: 'no-store' })
      if (res.ok) setData(await res.json())
    } finally {
      setLoading(false)
      setLastUpdated(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
    }
  }, [])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    const t = setInterval(load, 60000)
    return () => clearInterval(t)
  }, [load])

  const s = data?.stats
  const inventory = useMemo(() => {
    const q = search.trim().toLowerCase()
    const rows = data?.equipment || []
    if (!q) return rows
    return rows.filter((e: any) =>
      [e.itemName, e.itemCode, e.category, e.storageLocation].filter(Boolean).some((v: string) => String(v).toLowerCase().includes(q))
    )
  }, [data?.equipment, search])

  const tabCount = (k: TabKey) =>
    k === 'inventory' ? s?.totalItems ?? 0 :
    k === 'issues' ? s?.openIssues ?? 0 :
    k === 'bookings' ? s?.pendingBookings ?? 0 :
    k === 'lowstock' ? s?.lowStockItems ?? 0 :
    k === 'damaged' ? s?.damagedActive ?? 0 : s?.missingActive ?? 0

  return (
    <div className="space-y-4 sm:space-y-6 font-ibm-plex-sans">
      <Breadcrumb items={[{ label: 'Asset & Access Control' }, { label: 'Equipment & Asset Register' }]} backHref="/dashboard" backLabel="Dashboard" />

      <PageHeader
        icon={Package}
        title="Equipment & Asset Register"
        description="Live equipment, issuance and asset-condition summaries from the PCC Equipment portal"
        color="amber"
        stats={[
          { label: 'Items', value: <NumberTicker value={s?.totalItems ?? 0} /> },
          { label: 'Units Available', value: <NumberTicker value={s?.availableUnits ?? 0} /> },
          { label: 'Issued Out', value: <NumberTicker value={s?.issuedOutstanding ?? 0} />, highlight: (s?.issuedOutstanding ?? 0) > 0 },
          { label: 'Low Stock', value: <NumberTicker value={s?.lowStockItems ?? 0} />, highlight: (s?.lowStockItems ?? 0) > 0 },
          { label: 'Open Issues', value: <NumberTicker value={s?.openIssues ?? 0} />, highlight: (s?.openIssues ?? 0) > 0 },
        ]}
        actions={
          <div className="flex items-center gap-2">
            {lastUpdated && <span className="text-[10px] text-slate-400 hidden sm:inline">Updated {lastUpdated}</span>}
            <Button variant="outline" size="sm" onClick={load} className="gap-1.5 h-8 text-xs">
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </Button>
            <Button variant="outline" size="sm" asChild className="gap-1.5 h-8 text-xs">
              <a href="https://psec-inv.vercel.app" target="_blank" rel="noopener noreferrer">
                Open Equipment Portal <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </Button>
          </div>
        }
      />

      {loading && !data ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-40 rounded-2xl" />)}</div>
      ) : !data?.available ? (
        <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
          <EmptyState
            icon={Package}
            title="Equipment portal unavailable"
            description="The Equipment Management database is not configured or unreachable. Set PSEC_DATABASE_URL to enable live summaries."
          />
        </Card>
      ) : (
        <>
          {/* Quick stats strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {[
              { label: 'Total Units', value: s!.totalUnits, icon: Boxes, tone: 'text-slate-600' },
              { label: 'Available', value: s!.availableUnits, icon: PackageCheck, tone: 'text-emerald-600' },
              { label: 'Issued Out', value: s!.issuedOutstanding, icon: Package, tone: 'text-blue-600' },
              { label: 'Pending Bookings', value: s!.pendingBookings, icon: ClipboardList, tone: 'text-amber-600' },
              { label: 'Damaged', value: s!.damagedActive, icon: Wrench, tone: 'text-orange-600' },
              { label: 'Missing', value: s!.missingActive, icon: PackageMinus, tone: 'text-rose-600' },
            ].map((st) => (
              <Card key={st.label} className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
                <CardContent className="p-3 flex items-center gap-2.5">
                  <st.icon className={cn('h-4 w-4 shrink-0', st.tone)} />
                  <div>
                    <p className="text-lg font-bold text-slate-900 dark:text-white leading-none"><NumberTicker value={st.value} /></p>
                    <p className="text-[10px] text-slate-400 mt-0.5">{st.label}</p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Tabs */}
          <div className="flex flex-wrap gap-1.5">
            {TABS.map((t) => {
              const active = tab === t.key
              return (
                <button
                  key={t.key}
                  onClick={() => setTab(t.key)}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors',
                    active
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-400'
                  )}
                >
                  <t.icon className="h-3.5 w-3.5" /> {t.label}
                  <span className={cn('px-1.5 py-0.5 rounded-full text-[10px]', active ? 'bg-white/20' : 'bg-slate-100 dark:bg-slate-800')}>{tabCount(t.key)}</span>
                </button>
              )
            })}
          </div>

          <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
            <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
              <CardTitle className="text-sm font-bold text-slate-900 dark:text-white">
                {TABS.find((t) => t.key === tab)?.label}
              </CardTitle>
              {tab === 'inventory' && (
                <div className="relative w-full sm:w-64">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search items…" className="pl-8 h-8 text-xs" />
                </div>
              )}
            </CardHeader>
            <CardContent>
              {/* INVENTORY */}
              {tab === 'inventory' && (
                inventory.length === 0 ? (
                  <EmptyState icon={Boxes} title="No equipment found" description="The asset register is empty or no items match your search." size="sm" />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-200 dark:border-slate-800">
                          <th className="pb-2 pr-3 font-bold">Item</th>
                          <th className="pb-2 pr-3 font-bold">Category</th>
                          <th className="pb-2 pr-3 font-bold">Location</th>
                          <th className="pb-2 pr-3 font-bold">Stock</th>
                          <th className="pb-2 pr-3 font-bold">Issued</th>
                          <th className="pb-2 font-bold">Availability</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {inventory.map((e: any) => {
                          const low = e.availableQuantity <= e.lowStockThreshold
                          return (
                            <tr key={e.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                              <td className="py-2.5 pr-3">
                                <p className="font-semibold text-slate-900 dark:text-white">{e.itemName}</p>
                                <p className="text-[10px] text-slate-400">{e.itemCode}</p>
                              </td>
                              <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">{e.category || '—'}</td>
                              <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">{e.storageLocation || '—'}</td>
                              <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">
                                {e.availableQuantity}/{e.totalQuantity}
                                {low && <span className="ml-1.5 text-[10px] font-bold text-rose-600">LOW</span>}
                              </td>
                              <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">{e.issuedQuantity}</td>
                              <td className="py-2.5"><StockBar available={e.availableQuantity} total={e.totalQuantity} /></td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )
              )}

              {/* OPEN ISSUES */}
              {tab === 'issues' && (
                data.openIssues.length === 0 ? (
                  <EmptyState icon={ClipboardList} title="No open issues" description="Issued equipment awaiting full return will appear here." size="sm" />
                ) : (
                  <div className="space-y-2">
                    {data.openIssues.map((i: any) => (
                      <div key={i.id} className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                        <Package className="h-4 w-4 text-blue-500 mt-0.5 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">{i.itemName} <span className="text-[10px] font-normal text-slate-400">{i.itemCode}</span></p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {i.guard_name || 'Unassigned'}{i.guard_badge ? ` (${i.guard_badge})` : ''}
                            {i.expectedReturnDate ? ` · due ${fmtDate(i.expectedReturnDate)}` : ''}
                            {i.remarks ? ` · ${i.remarks}` : ''}
                          </p>
                        </div>
                        <span className="text-[10px] text-slate-400 shrink-0">{fmtDateTime(i.issuedAt)}</span>
                      </div>
                    ))}
                  </div>
                )
              )}

              {/* PENDING BOOKINGS */}
              {tab === 'bookings' && (
                data.pendingBookings.length === 0 ? (
                  <EmptyState icon={PackageCheck} title="No pending bookings" description="Equipment booking requests awaiting approval will appear here." size="sm" />
                ) : (
                  <div className="space-y-2">
                    {data.pendingBookings.map((b: any) => (
                      <div key={b.id} className="flex items-start gap-3 p-3 rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/60 dark:bg-amber-950/20">
                        <PackageCheck className="h-4 w-4 text-amber-500 mt-0.5 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            {b.itemName} <span className="text-[10px] font-normal text-slate-400">×{b.quantityRequested}</span>
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {b.guard_name || 'Unassigned'} · {b.dutyPoint || 'No post'}{b.shift ? ` · ${b.shift}` : ''}
                            {b.requestedFor ? ` · for ${fmtDate(b.requestedFor)}` : ''}
                          </p>
                        </div>
                        <Badge variant="outline" className="text-[10px] shrink-0 border-amber-300 text-amber-700">PENDING</Badge>
                      </div>
                    ))}
                  </div>
                )
              )}

              {/* LOW STOCK */}
              {tab === 'lowstock' && (
                data.lowStock.length === 0 ? (
                  <EmptyState icon={AlertTriangle} title="Stock levels healthy" description="No items are below their low-stock threshold." size="sm" />
                ) : (
                  <div className="space-y-2">
                    {data.lowStock.map((e: any) => (
                      <div key={e.id} className="flex items-center gap-3 p-3 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/60 dark:bg-rose-950/20">
                        <AlertTriangle className="h-4 w-4 text-rose-500 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">{e.itemName} <span className="text-[10px] font-normal text-slate-400">{e.itemCode}</span></p>
                          <p className="text-xs text-slate-500">{e.availableQuantity} available · threshold {e.lowStockThreshold}{e.storageLocation ? ` · ${e.storageLocation}` : ''}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              )}

              {/* DAMAGED / MISSING */}
              {(tab === 'damaged' || tab === 'missing') && (() => {
                const rows = tab === 'damaged' ? data.damagedRecords : data.missingRecords
                const Icon = tab === 'damaged' ? Wrench : PackageMinus
                return rows.length === 0 ? (
                  <EmptyState icon={Icon} title={`No active ${tab} records`} description={`Active ${tab} equipment records will appear here.`} size="sm" />
                ) : (
                  <div className="space-y-2">
                    {rows.map((r: any) => (
                      <div key={r.id} className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                        <Icon className={cn('h-4 w-4 mt-0.5 shrink-0', tab === 'damaged' ? 'text-orange-500' : 'text-rose-500')} />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            {r.itemName} <span className="text-[10px] font-normal text-slate-400">×{r.quantity}</span>
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {r.guard_name || 'Unassigned'}
                            {tab === 'damaged' && r.condition ? ` · ${String(r.condition).replace(/_/g, ' ').toLowerCase()}` : ''}
                            {tab === 'damaged' && r.damageDescription ? ` — ${r.damageDescription}` : ''}
                            {tab === 'missing' && r.investigationStatus ? ` · ${r.investigationStatus}` : ''}
                          </p>
                        </div>
                        <span className="text-[10px] text-slate-400 shrink-0">{fmtDateTime(r.recordedAt)}</span>
                      </div>
                    ))}
                  </div>
                )
              })()}
            </CardContent>
          </Card>

          <p className="text-[11px] text-slate-400 text-center">
            Read-only summary — equipment booking, issuance and asset actions are managed in the{' '}
            <a href="https://psec-inv.vercel.app" target="_blank" rel="noopener noreferrer" className="text-amber-600 hover:underline">Equipment Portal</a>.
            {' '}Auto-refreshes every 60 seconds.
          </p>
        </>
      )}
    </div>
  )
}

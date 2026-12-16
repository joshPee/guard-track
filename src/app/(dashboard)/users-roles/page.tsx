'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import { PageHeader } from '@/components/ui/page-header'
import { Breadcrumb } from '@/components/ui/breadcrumb'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { StatusBadge } from '@/components/ui/status-badge'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toast'
import { NumberTicker } from '@/components/magicui/number-ticker'
import {
  Users, UserCog, ShieldCheck, Plus, Search,
  Shield, Eye, Pencil, Power, Clock, Mail,
} from 'lucide-react'
import { cn } from '@/lib/utils'

// Permission catalog mirrors src/lib/permissions.ts (kept client-side for the editor UI)
const PERMISSION_GROUPS: { group: string; perms: { key: string; label: string; description: string }[] }[] = [
  {
    group: 'Operations & Response',
    perms: [
      { key: 'ops.incidents.write', label: 'Manage Incidents', description: 'Log, update and resolve incidents' },
      { key: 'ops.response.manage', label: 'Manage Response', description: 'Dispatch responders and close incidents' },
      { key: 'ops.occurrences.write', label: 'Log Occurrences', description: 'Create occurrence book entries' },
      { key: 'ops.handovers.write', label: 'Manage Handovers', description: 'Submit and acknowledge shift handovers' },
      { key: 'ops.reports.manage', label: 'Manage Daily Reports', description: 'Generate, submit and approve daily reports' },
      { key: 'ops.attendance.manage', label: 'Manage Attendance', description: 'Correct attendance, duty assignments and shift notes' },
      { key: 'ops.assessments.write', label: 'Conduct Patrol Assessments', description: 'Submit daily guard performance assessments during patrols' },
    ],
  },
  {
    group: 'Administration & Insights',
    perms: [
      { key: 'hr.disciplinary.manage', label: 'Manage Disciplinary Records', description: 'Create and update disciplinary records' },
      { key: 'hr.training.manage', label: 'Manage Training Records', description: 'Record and update training & assessments' },
      { key: 'hr.leave.approve', label: 'Approve Leave', description: 'Approve or reject leave and exeat requests' },
      { key: 'hr.performance.review', label: 'Review Performance Assessments', description: 'Review, flag and correct guard performance assessments' },
    ],
  },
  {
    group: 'System',
    perms: [
      { key: 'admin.users.manage', label: 'Manage Users', description: 'Create, edit and deactivate user accounts' },
      { key: 'admin.settings.manage', label: 'Manage Settings', description: 'Change shifts, thresholds and configuration' },
      { key: 'admin.masterdata.manage', label: 'Manage Master Data', description: 'Manage guards, zones, duty points and shifts' },
    ],
  },
]

interface AppUser {
  id: string
  name: string
  email: string
  role: 'SUPERVISOR' | 'VIEWER'
  permissions: string[]
  shiftScope?: string | null
  isActive: boolean
  lastLoginAt?: string | null
  createdAt: string
}

const ALL_KEYS = PERMISSION_GROUPS.flatMap((g) => g.perms.map((p) => p.key))

const emptyUserForm = { name: '', email: '', password: '', role: 'VIEWER' as 'SUPERVISOR' | 'VIEWER', shiftScope: '', permissions: [] as string[] }

export default function UsersRolesPage() {
  const { data: session } = useSession()
  const [users, setUsers] = useState<AppUser[]>([])
  const [loading, setLoading] = useState(true)
  const [denied, setDenied] = useState(false)
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('ALL')

  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState(emptyUserForm)
  const [editTarget, setEditTarget] = useState<AppUser | null>(null)
  const [editForm, setEditForm] = useState({ name: '', role: 'VIEWER' as 'SUPERVISOR' | 'VIEWER', shiftScope: '', permissions: [] as string[], password: '' })
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/users', { cache: 'no-store' })
      if (res.status === 401 || res.status === 403) { setDenied(true); return }
      const data = res.ok ? await res.json() : []
      setUsers(Array.isArray(data) ? data : [])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false
      if (!q) return true
      return [u.name, u.email].some((v) => v.toLowerCase().includes(q))
    })
  }, [users, search, roleFilter])

  const stats = useMemo(() => ({
    total: users.length,
    supervisors: users.filter((u) => u.role === 'SUPERVISOR').length,
    viewers: users.filter((u) => u.role === 'VIEWER').length,
    active: users.filter((u) => u.isActive).length,
  }), [users])

  const effectivePerms = (u: AppUser) => (u.role === 'SUPERVISOR' ? ALL_KEYS : u.permissions || [])

  const togglePerm = (form: typeof editForm, setForm: (f: any) => void, key: string) => {
    setForm({ ...form, permissions: form.permissions.includes(key) ? form.permissions.filter((p) => p !== key) : [...form.permissions, key] })
  }

  const openEdit = (u: AppUser) => {
    setEditTarget(u)
    setEditForm({ name: u.name, role: u.role, shiftScope: u.shiftScope || '', permissions: u.permissions || [], password: '' })
  }

  const submitCreate = async () => {
    if (!createForm.name.trim() || !createForm.email.trim() || createForm.password.length < 8) {
      toast.error('Name, email and an 8+ character password are required')
      return
    }
    setSaving(true)
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: createForm.name,
          email: createForm.email,
          password: createForm.password,
          role: createForm.role,
          shiftScope: createForm.shiftScope || undefined,
          permissions: createForm.permissions,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed')
      toast.success(`${createForm.name} can now sign in`)
      setCreateOpen(false)
      setCreateForm(emptyUserForm)
      await load()
    } catch (e: any) {
      toast.error(e.message || 'Failed to create user')
    } finally {
      setSaving(false)
    }
  }

  const submitEdit = async () => {
    if (!editTarget) return
    setSaving(true)
    try {
      const payload: Record<string, any> = {
        name: editForm.name,
        role: editForm.role,
        shiftScope: editForm.shiftScope || null,
        permissions: editForm.permissions,
      }
      if (editForm.password) payload.password = editForm.password
      const res = await fetch(`/api/users/${editTarget.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed')
      toast.success(`${editForm.name} updated`)
      setEditTarget(null)
      await load()
    } catch (e: any) {
      toast.error(e.message || 'Update failed')
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (u: AppUser) => {
    const res = await fetch(`/api/users/${u.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: !u.isActive }),
    })
    if (res.ok) {
      toast.success(u.isActive ? `${u.name} deactivated` : `${u.name} reactivated`)
      await load()
    } else {
      const d = await res.json().catch(() => ({}))
      toast.error(d.error || 'Action failed')
    }
  }

  const isSelf = (u: AppUser) => u.id === session?.user?.id

  const permMatrix = (form: { role: string; permissions: string[] }, setF: (f: any) => void, disabled: boolean) => (
    <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
      {PERMISSION_GROUPS.map((g) => (
        <div key={g.group}>
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">{g.group}</p>
          <div className="space-y-1">
            {g.perms.map((p) => {
              const checked = form.role === 'SUPERVISOR' || form.permissions.includes(p.key)
              return (
                <label
                  key={p.key}
                  className={cn(
                    'flex items-start gap-2.5 p-2 rounded-lg border cursor-pointer transition-colors',
                    checked ? 'border-emerald-300 bg-emerald-50/60 dark:border-emerald-800 dark:bg-emerald-950/20' : 'border-slate-200 dark:border-slate-700 hover:border-slate-300',
                    disabled && 'opacity-60 cursor-not-allowed'
                  )}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled || form.role === 'SUPERVISOR'}
                    onChange={() => togglePerm(form as any, setF, p.key)}
                    className="mt-0.5 h-3.5 w-3.5 accent-emerald-600"
                  />
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-slate-800 dark:text-slate-200">{p.label}</span>
                    <span className="block text-[10px] text-slate-400">{p.description}</span>
                  </span>
                </label>
              )
            })}
          </div>
        </div>
      ))}
      {form.role === 'SUPERVISOR' && (
        <p className="text-[10px] text-slate-400 italic">Supervisors implicitly hold every permission — grants below apply to Viewer accounts.</p>
      )}
    </div>
  )

  if (denied) {
    return (
      <div className="space-y-4 sm:space-y-6 font-ibm-plex-sans">
        <Breadcrumb items={[{ label: 'System' }, { label: 'Users & Roles' }]} backHref="/dashboard" backLabel="Dashboard" />
        <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
          <EmptyState icon={Shield} title="Access restricted" description="You need the 'Manage Users' permission to view this page." />
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-4 sm:space-y-6 font-ibm-plex-sans">
      <Breadcrumb items={[{ label: 'System' }, { label: 'Users & Roles' }]} backHref="/dashboard" backLabel="Dashboard" />

      <PageHeader
        icon={UserCog}
        title="Users & Roles"
        description="Manage system accounts, roles and granular permissions"
        color="indigo"
        stats={[
          { label: 'Total Users', value: <NumberTicker value={stats.total} /> },
          { label: 'Supervisors', value: <NumberTicker value={stats.supervisors} /> },
          { label: 'Viewers', value: <NumberTicker value={stats.viewers} /> },
          { label: 'Active', value: <NumberTicker value={stats.active} /> },
        ]}
        actions={
          <Button onClick={() => { setCreateForm(emptyUserForm); setCreateOpen(true) }} className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm gap-2">
            <Plus className="h-4 w-4" /> Add User
          </Button>
        }
      />

      {/* Role explainer */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="border-indigo-200/70 dark:border-indigo-900/50 bg-indigo-50/50 dark:bg-indigo-950/20">
          <CardContent className="p-4 flex gap-3">
            <ShieldCheck className="h-5 w-5 text-indigo-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">Supervisor</p>
              <p className="text-xs text-slate-500 mt-0.5">Full access to every module — operations, HR records, user administration and system settings.</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
          <CardContent className="p-4 flex gap-3">
            <Eye className="h-5 w-5 text-slate-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">Viewer + Permissions</p>
              <p className="text-xs text-slate-500 mt-0.5">Read-only by default. Grant specific write permissions below to delegate duties (e.g. a shift lead who only manages occurrences).</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
        <CardContent className="p-3 flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search users…" className="pl-9 h-10 text-sm" />
          </div>
          <Select value={roleFilter} onValueChange={setRoleFilter}>
            <SelectTrigger className="h-10 w-full sm:w-44 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              {['ALL', 'SUPERVISOR', 'VIEWER'].map((r) => <SelectItem key={r} value={r}>{r === 'ALL' ? 'All Roles' : r}</SelectItem>)}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {/* User list */}
      {loading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 rounded-xl" />)}</div>
      ) : filtered.length === 0 ? (
        <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
          <EmptyState icon={Users} title="No users found" description="System accounts will appear here." />
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map((u) => {
            const perms = effectivePerms(u)
            const isSelfUser = isSelf(u)
            return (
              <Card key={u.id} className={cn('border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80', !u.isActive && 'opacity-60')}>
                <CardContent className="p-4">
                  <div className="flex items-start gap-3">
                    <div className={cn(
                      'h-10 w-10 rounded-xl flex items-center justify-center shrink-0',
                      u.role === 'SUPERVISOR' ? 'bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800' : 'bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700'
                    )}>
                      {u.role === 'SUPERVISOR' ? <ShieldCheck className="h-5 w-5 text-indigo-600" /> : <Eye className="h-5 w-5 text-slate-500" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-bold text-slate-900 dark:text-white">{u.name} {isSelfUser && <span className="text-[10px] text-slate-400 font-normal">(you)</span>}</p>
                        <StatusBadge status={u.isActive ? 'Active' : 'Inactive'} />
                        <span className={cn(
                          'px-2 py-0.5 rounded-full text-[10px] font-bold',
                          u.role === 'SUPERVISOR' ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-400' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        )}>
                          {u.role}
                        </span>
                        {u.shiftScope && <span className="text-[10px] text-slate-400">Scope: {u.shiftScope}</span>}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1"><Mail className="h-3 w-3" />{u.email}</span>
                        {u.lastLoginAt && <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />Last login {new Date(u.lastLoginAt).toLocaleString()}</span>}
                        {!u.lastLoginAt && <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />Never signed in</span>}
                      </p>
                      <div className="flex flex-wrap gap-1 mt-2">
                        {u.role === 'SUPERVISOR' ? (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400 font-semibold">All permissions</span>
                        ) : perms.length === 0 ? (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 dark:bg-slate-800 font-semibold">Read-only</span>
                        ) : (
                          perms.slice(0, 4).map((p) => (
                            <span key={p} className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 font-semibold">
                              {PERMISSION_GROUPS.flatMap((g) => g.perms).find((x) => x.key === p)?.label || p}
                            </span>
                          ))
                        )}
                        {u.role === 'VIEWER' && perms.length > 4 && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 dark:bg-slate-800 font-semibold">+{perms.length - 4} more</span>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-1.5 shrink-0">
                      <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={() => openEdit(u)}>
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </Button>
                      {!isSelfUser && (
                        <Button
                          size="sm" variant="outline"
                          className={cn('h-8 text-xs gap-1', u.isActive ? 'text-rose-600 border-rose-200 hover:bg-rose-50' : 'text-emerald-600 border-emerald-200 hover:bg-emerald-50')}
                          onClick={() => toggleActive(u)}
                        >
                          <Power className="h-3.5 w-3.5" /> {u.isActive ? 'Deactivate' : 'Reactivate'}
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {/* Create Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Add User</DialogTitle>
            <DialogDescription>Create a system account with a role and optional permission grants.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Full Name *</Label>
                <Input value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} className="h-10 mt-1" />
              </div>
              <div>
                <Label className="text-xs">Email *</Label>
                <Input type="email" value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} className="h-10 mt-1" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label className="text-xs">Password * (min 8)</Label>
                <Input type="password" value={createForm.password} onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} className="h-10 mt-1" />
              </div>
              <div>
                <Label className="text-xs">Role</Label>
                <Select value={createForm.role} onValueChange={(v: any) => setCreateForm({ ...createForm, role: v })}>
                  <SelectTrigger className="h-10 mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="VIEWER">Viewer</SelectItem>
                    <SelectItem value="SUPERVISOR">Supervisor</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Shift Scope</Label>
                <Select value={createForm.shiftScope} onValueChange={(v) => setCreateForm({ ...createForm, shiftScope: v })}>
                  <SelectTrigger className="h-10 mt-1"><SelectValue placeholder="None" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DAY">Day</SelectItem>
                    <SelectItem value="NIGHT">Night</SelectItem>
                    <SelectItem value="BOTH">Both</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label className="text-xs font-bold">Permissions {createForm.role === 'SUPERVISOR' ? '(all implied)' : '(optional grants)'}</Label>
              <div className="mt-1">{permMatrix(createForm, setCreateForm, false)}</div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={submitCreate} disabled={saving} className="bg-indigo-600 hover:bg-indigo-700 text-white">
              {saving ? 'Creating…' : 'Create User'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={!!editTarget} onOpenChange={(o) => !o && setEditTarget(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edit User — {editTarget?.name}</DialogTitle>
            <DialogDescription>{editTarget?.email} · member since {editTarget ? new Date(editTarget.createdAt).toLocaleDateString() : ''}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Full Name</Label>
                <Input value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} className="h-10 mt-1" />
              </div>
              <div>
                <Label className="text-xs">Shift Scope</Label>
                <Select value={editForm.shiftScope} onValueChange={(v) => setEditForm({ ...editForm, shiftScope: v })}>
                  <SelectTrigger className="h-10 mt-1"><SelectValue placeholder="None" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DAY">Day</SelectItem>
                    <SelectItem value="NIGHT">Night</SelectItem>
                    <SelectItem value="BOTH">Both</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label className="text-xs">Role</Label>
              <Select value={editForm.role} onValueChange={(v: any) => setEditForm({ ...editForm, role: v })}>
                <SelectTrigger className="h-10 mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="VIEWER">Viewer</SelectItem>
                  <SelectItem value="SUPERVISOR">Supervisor</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Reset Password (leave blank to keep)</Label>
              <Input type="password" value={editForm.password} onChange={(e) => setEditForm({ ...editForm, password: e.target.value })} placeholder="Min 8 characters" className="h-10 mt-1" />
            </div>
            <div>
              <Label className="text-xs font-bold">Permissions</Label>
              <div className="mt-1">{permMatrix(editForm, setEditForm, false)}</div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditTarget(null)}>Cancel</Button>
            <Button onClick={submitEdit} disabled={saving} className="bg-indigo-600 hover:bg-indigo-700 text-white">
              {saving ? 'Saving…' : 'Save Changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'
import { randomUUID } from 'crypto'

const incidentSchema = z.object({
  date: z.string().min(1),
  shiftId: z.string().min(1),
  dutyPointName: z.string().max(120).optional().nullable(),
  guardName: z.string().max(120).optional().nullable(),
  severity: z.enum(['INFO', 'WARNING', 'CRITICAL']).default('INFO'),
  summary: z.string().min(1).max(1000),
})

let tableEnsured = false
async function ensureIncidentsTable() {
  if (tableEnsured) return
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS shift_incidents (
      id TEXT PRIMARY KEY,
      shift_date TEXT NOT NULL,
      shift_id TEXT NOT NULL,
      duty_point_name TEXT,
      guard_name TEXT,
      severity TEXT NOT NULL DEFAULT 'INFO',
      summary TEXT NOT NULL,
      reported_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `)
  tableEnsured = true
}

export async function GET(req: Request) {
  try {
    await ensureIncidentsTable()
    const { searchParams } = new URL(req.url)
    const date = searchParams.get('date')
    const shiftId = searchParams.get('shiftId')

    if (!date || !shiftId) {
      return NextResponse.json([])
    }

    const rows = await prisma.$queryRawUnsafe<
      Array<{
        id: string
        shift_date: string
        shift_id: string
        duty_point_name: string | null
        guard_name: string | null
        severity: string
        summary: string
        reported_by: string | null
        created_at: Date
      }>
    >(
      `SELECT id, shift_date, shift_id, duty_point_name, guard_name, severity, summary, reported_by, created_at
       FROM shift_incidents
       WHERE shift_date = $1 AND shift_id = $2
       ORDER BY created_at DESC`,
      date,
      shiftId
    )

    return NextResponse.json(
      rows.map((r) => ({
        id: r.id,
        date: r.shift_date,
        shiftId: r.shift_id,
        dutyPointName: r.duty_point_name,
        guardName: r.guard_name,
        severity: r.severity,
        summary: r.summary,
        reportedBy: r.reported_by,
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      }))
    )
  } catch (error) {
    console.error('incidents GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || session.user.role !== 'SUPERVISOR') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    await ensureIncidentsTable()
    const body = await req.json()
    const data = incidentSchema.parse(body)
    const id = randomUUID()
    const reportedBy = session.user.name || session.user.email || 'Supervisor'

    await prisma.$executeRawUnsafe(
      `INSERT INTO shift_incidents (id, shift_date, shift_id, duty_point_name, guard_name, severity, summary, reported_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      id,
      data.date,
      data.shiftId,
      data.dutyPointName?.trim() || null,
      data.guardName?.trim() || null,
      data.severity,
      data.summary.trim(),
      reportedBy
    )

    return NextResponse.json(
      {
        id,
        date: data.date,
        shiftId: data.shiftId,
        dutyPointName: data.dutyPointName?.trim() || null,
        guardName: data.guardName?.trim() || null,
        severity: data.severity,
        summary: data.summary.trim(),
        reportedBy,
        createdAt: new Date().toISOString(),
      },
      { status: 201 }
    )
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid incident payload' }, { status: 400 })
    }
    console.error('incidents POST error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function DELETE(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || session.user.role !== 'SUPERVISOR') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    await ensureIncidentsTable()
    const { searchParams } = new URL(req.url)
    const id = searchParams.get('id')
    if (!id) {
      return NextResponse.json({ error: 'Incident ID required' }, { status: 400 })
    }

    await prisma.$executeRawUnsafe(`DELETE FROM shift_incidents WHERE id = $1`, id)
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('incidents DELETE error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

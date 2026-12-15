import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { logAudit } from '@/lib/audit'
import { sessionCan } from '@/lib/permissions'
import { z } from 'zod'

const OCCURRENCE_CATEGORIES = ['OBSERVATION', 'ACTION', 'INSTRUCTION', 'INCIDENT_REF', 'HAZARD', 'OTHER'] as const

const entrySchema = z.object({
  entryDate: z.string().optional(),
  date: z.string().optional(),
  shiftId: z.string().optional().nullable(),
  dutyPointId: z.string().optional().nullable(),
  guardId: z.string().optional().nullable(),
  category: z.enum(OCCURRENCE_CATEGORIES).default('OBSERVATION'),
  description: z.string().min(1).max(4000),
})

const includeRelations = {
  shift: { select: { id: true, name: true } },
  dutyPoint: { select: { id: true, name: true } },
  guard: { select: { id: true, fullName: true, badgeId: true } },
  reportedBy: { select: { id: true, name: true } },
} as const

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const date = searchParams.get('date')
    const from = searchParams.get('from')
    const to = searchParams.get('to')
    const shiftId = searchParams.get('shiftId')
    const category = searchParams.get('category')
    const search = searchParams.get('search')?.trim()

    const entries = await prisma.occurrenceEntry.findMany({
      where: {
        ...(date
          ? {
              entryDate: {
                gte: new Date(`${date}T00:00:00`),
                lte: new Date(`${date}T23:59:59.999`),
              },
            }
          : {}),
        ...(from || to
          ? {
              entryDate: {
                ...(from ? { gte: new Date(`${from}T00:00:00`) } : {}),
                ...(to ? { lte: new Date(`${to}T23:59:59.999`) } : {}),
              },
            }
          : {}),
        ...(shiftId ? { shiftId } : {}),
        ...(category && category !== 'ALL' ? { category } : {}),
        ...(search ? { description: { contains: search, mode: 'insensitive' } } : {}),
      },
      include: includeRelations,
      orderBy: [{ entryDate: 'desc' }, { entryNumber: 'desc' }],
      take: 500,
    })

    return NextResponse.json(entries)
  } catch (error) {
    console.error('occurrences GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || !(await sessionCan(session.user, 'ops.occurrences.write'))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const data = entrySchema.parse(body)

    const entryDate = new Date(data.entryDate || data.date || new Date().toISOString().split('T')[0])
    const dayKey = entryDate.toISOString().split('T')[0].replace(/-/g, '')

    // Sequential OB number per day: OB-YYYYMMDD-NNN
    const count = await prisma.occurrenceEntry.count({
      where: {
        entryDate: { gte: new Date(`${entryDate.toISOString().split('T')[0]}T00:00:00`), lte: new Date(`${entryDate.toISOString().split('T')[0]}T23:59:59.999`) },
      },
    })
    const entryNumber = `OB-${dayKey}-${String(count + 1).padStart(3, '0')}`

    const entry = await prisma.occurrenceEntry.create({
      data: {
        entryNumber,
        entryDate,
        shiftId: data.shiftId || null,
        dutyPointId: data.dutyPointId || null,
        guardId: data.guardId || null,
        category: data.category,
        description: data.description.trim(),
        reportedById: session.user.id,
        reportedByName: session.user.name || session.user.email || 'Supervisor',
      },
      include: includeRelations,
    })

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name || session.user.email || null,
      action: 'OCCURRENCE_LOGGED',
      entityType: 'occurrence',
      entityId: entry.id,
      summary: `OB entry ${entry.entryNumber}: ${entry.category}`,
    })

    return NextResponse.json(entry, { status: 201 })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid payload', details: error.errors }, { status: 400 })
    }
    console.error('occurrences POST error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

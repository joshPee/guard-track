import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { sessionCan } from '@/lib/permissions'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'

const noteSchema = z.object({
  date: z.string().min(1),
  shiftId: z.string().min(1),
  note: z.string().max(2000),
})

function keyFor(date: string, shiftId: string) {
  return `shift_note:${date}:${shiftId}`
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const date = searchParams.get('date')
    const shiftId = searchParams.get('shiftId')

    if (!date || !shiftId) {
      return NextResponse.json({ note: '', updatedAt: null })
    }

    const row = await prisma.setting.findUnique({
      where: { key: keyFor(date, shiftId) },
    })

    return NextResponse.json({
      note: row?.value || '',
      updatedAt: row?.updatedAt ? row.updatedAt.toISOString() : null,
    })
  } catch (error) {
    console.error('shift-notes GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function PUT(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || !(await sessionCan(session.user, 'ops.attendance.manage'))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const { date, shiftId, note } = noteSchema.parse(body)
    const key = keyFor(date, shiftId)
    const trimmed = note.trim()

    if (!trimmed) {
      await prisma.setting.deleteMany({ where: { key } })
      return NextResponse.json({ note: '', updatedAt: null })
    }

    const saved = await prisma.setting.upsert({
      where: { key },
      update: { value: trimmed },
      create: { key, value: trimmed },
    })

    return NextResponse.json({
      note: saved.value,
      updatedAt: saved.updatedAt.toISOString(),
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid input' }, { status: 400 })
    }
    console.error('shift-notes PUT error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

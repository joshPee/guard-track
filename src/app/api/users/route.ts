import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { sessionCan, sanitizePermissions } from '@/lib/permissions'
import { logAudit } from '@/lib/audit'

const createUserSchema = z.object({
  name: z.string().min(2, 'Name is required'),
  email: z.string().email('Valid email is required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  role: z.enum(['SUPERVISOR', 'VIEWER']).default('SUPERVISOR'),
  shiftScope: z.enum(['DAY', 'NIGHT', 'BOTH']).nullish(),
  permissions: z.array(z.string()).optional(),
})

const userSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  permissions: true,
  shiftScope: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
} as const

async function requireUserAdmin(session: { user?: any } | null) {
  if (!session?.user?.id) return false
  return sessionCan(session.user, 'admin.users.manage')
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions)
    if (!(await requireUserAdmin(session))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const users = await prisma.user.findMany({
      select: userSelect,
      orderBy: { createdAt: 'asc' },
    })

    return NextResponse.json(users)
  } catch (error) {
    console.error('Error fetching users:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!(await requireUserAdmin(session))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const parsed = createUserSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.errors[0]?.message || 'Invalid input' }, { status: 400 })
    }

    const { name, email, password, role, shiftScope, permissions } = parsed.data

    const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase() } })
    if (existing) {
      return NextResponse.json({ error: 'A user with this email already exists' }, { status: 409 })
    }

    const passwordHash = await bcrypt.hash(password, 10)
    const user = await prisma.user.create({
      data: {
        name: name.trim(),
        email: email.toLowerCase().trim(),
        passwordHash,
        role,
        shiftScope: shiftScope || null,
        permissions: sanitizePermissions(permissions),
      },
      select: userSelect,
    })

    await logAudit({
      actorId: session?.user?.id,
      actorName: session?.user?.name || session?.user?.email || null,
      action: 'USER_CREATED',
      entityType: 'user',
      entityId: user.id,
      summary: `User account created: ${user.name} (${user.email}) — ${user.role}`,
    })

    return NextResponse.json(user, { status: 201 })
  } catch (error) {
    console.error('Error creating user:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

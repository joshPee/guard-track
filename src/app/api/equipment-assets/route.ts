import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getEquipmentSummary } from '@/lib/external-db'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const session = await getServerSession(authOptions)
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const summary = await getEquipmentSummary()
    return NextResponse.json(summary)
  } catch (error) {
    console.error('equipment-assets GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

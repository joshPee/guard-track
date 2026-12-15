import { neon } from '@neondatabase/serverless'

// Read-only clients for the sibling security portals' Neon databases.
// Used for the unified "Campus-Wide" monitoring strip on the dashboard.

const vmsUrl = process.env.VMS_DATABASE_URL
const psecUrl = process.env.PSEC_DATABASE_URL

export const vmsSql = vmsUrl ? neon(vmsUrl) : null
export const psecSql = psecUrl ? neon(psecUrl) : null

export interface PortalOverview {
  visitors: {
    onSite: number | null
    checkedInToday: number | null
    openIncidents: number | null
  } | null
  equipment: {
    issuedItems: number | null
    damagedActive: number | null
    missingActive: number | null
    totalEquipment: number | null
  } | null
}

async function safe<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn()
  } catch (error) {
    console.error('[portal-overview] query failed:', error)
    return null
  }
}

export async function getPortalOverview(): Promise<PortalOverview> {
  const accraToday = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Accra' })

  const visitors = await safe(async () => {
    if (!vmsSql) return null
    const [onSiteRows, todayRows, incidentRows] = await Promise.all([
      vmsSql`
        SELECT COUNT(*)::int AS c
        FROM check_ins ci
        LEFT JOIN check_outs co ON co.participant_id = ci.participant_id
        WHERE co.participant_id IS NULL
      `,
      vmsSql`
        SELECT COUNT(*)::int AS c
        FROM check_ins
        WHERE (check_in_time AT TIME ZONE 'Africa/Accra')::date = ${accraToday}::date
      `,
      vmsSql`
        SELECT COUNT(*)::int AS c
        FROM incidents
        WHERE status IS NULL OR UPPER(status) NOT IN ('RESOLVED', 'CLOSED', 'CANCELLED')
      `,
    ])
    return {
      onSite: onSiteRows[0]?.c ?? 0,
      checkedInToday: todayRows[0]?.c ?? 0,
      openIncidents: incidentRows[0]?.c ?? 0,
    }
  })

  const equipment = await safe(async () => {
    if (!psecSql) return null
    const [issuedRows, damagedRows, missingRows, totalRows] = await Promise.all([
      psecSql`SELECT COUNT(*)::int AS c FROM equipment_issue_items WHERE "quantityOutstanding" > 0`,
      psecSql`SELECT COUNT(*)::int AS c FROM damaged_equipment_records WHERE status = 'ACTIVE'`,
      psecSql`SELECT COUNT(*)::int AS c FROM missing_equipment_records WHERE status = 'ACTIVE'`,
      psecSql`SELECT COUNT(*)::int AS c FROM equipment`,
    ])
    return {
      issuedItems: issuedRows[0]?.c ?? 0,
      damagedActive: damagedRows[0]?.c ?? 0,
      missingActive: missingRows[0]?.c ?? 0,
      totalEquipment: totalRows[0]?.c ?? 0,
    }
  })

  return { visitors, equipment }
}

// ---------------------------------------------------------------------------
// Visitor Management module (read-only summaries from the VMS portal DB)
// ---------------------------------------------------------------------------

export interface VisitorSummary {
  available: boolean
  stats: {
    onSite: number
    checkedInToday: number
    checkedOutToday: number
    expectedToday: number
    pendingApprovals: number
    openIncidents: number
    watchlistActive: number
  }
  onSiteNow: any[]
  todayCheckIns: any[]
  expectedTodayList: any[]
  pendingApprovalsList: any[]
  openIncidentsList: any[]
  watchlist: any[]
}

export async function getVisitorSummary(): Promise<VisitorSummary> {
  const empty: VisitorSummary = {
    available: false,
    stats: { onSite: 0, checkedInToday: 0, checkedOutToday: 0, expectedToday: 0, pendingApprovals: 0, openIncidents: 0, watchlistActive: 0 },
    onSiteNow: [], todayCheckIns: [], expectedTodayList: [], pendingApprovalsList: [], openIncidentsList: [], watchlist: [],
  }
  if (!vmsSql) return empty

  try {
    const accraToday = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Accra' })

    const [onSiteRows, todayInRows, todayOutRows, expectedRows, pendingRows, incidents, watchRows, watchCount] = await Promise.all([
      vmsSql`
        SELECT p.id, p.full_name, p.organisation, p.position, p.visitor_type, p.badge_number,
               p.host_name, p.check_in_date, p.expected_departure
        FROM participants p
        WHERE p.check_in_status = 'CHECKED_IN' AND p.check_out_date IS NULL
        ORDER BY p.check_in_date DESC NULLS LAST
        LIMIT 100
      `,
      vmsSql`
        SELECT ci.check_in_time, p.full_name, p.organisation, p.visitor_type, p.badge_number, p.host_name
        FROM check_ins ci
        JOIN participants p ON p.id = ci.participant_id
        WHERE (ci.check_in_time AT TIME ZONE 'Africa/Accra')::date = ${accraToday}::date
        ORDER BY ci.check_in_time DESC
        LIMIT 100
      `,
      vmsSql`
        SELECT COUNT(*)::int AS c
        FROM check_outs co
        WHERE (co.check_out_time AT TIME ZONE 'Africa/Accra')::date = ${accraToday}::date
      `,
      vmsSql`
        SELECT p.id, p.full_name, p.organisation, p.position, p.expected_arrival, p.visit_purpose, p.host_name
        FROM participants p
        WHERE (p.expected_arrival AT TIME ZONE 'Africa/Accra')::date = ${accraToday}::date
          AND (p.check_in_status IS NULL OR p.check_in_status <> 'CHECKED_IN')
        ORDER BY p.expected_arrival ASC NULLS LAST
        LIMIT 100
      `,
      vmsSql`
        SELECT p.id, p.full_name, p.organisation, p.visitor_type, p.approval_status,
               p.registration_date, p.expected_arrival
        FROM participants p
        WHERE p.approval_status IS NOT NULL
          AND UPPER(p.approval_status) NOT IN ('APPROVED', 'REJECTED', 'CANCELLED')
        ORDER BY p.registration_date DESC NULLS LAST
        LIMIT 100
      `,
      vmsSql`
        SELECT id, title, incident_type, severity, location, status, created_at
        FROM incidents
        WHERE status IS NULL OR UPPER(status) NOT IN ('RESOLVED', 'CLOSED', 'CANCELLED')
        ORDER BY created_at DESC
        LIMIT 50
      `,
      vmsSql`
        SELECT id, full_name, reason, date_added, phone
        FROM watchlist
        WHERE is_active = true
        ORDER BY date_added DESC NULLS LAST
        LIMIT 50
      `,
      vmsSql`SELECT COUNT(*)::int AS c FROM watchlist WHERE is_active = true`,
    ])

    return {
      available: true,
      stats: {
        onSite: onSiteRows.length,
        checkedInToday: todayInRows.length,
        checkedOutToday: todayOutRows[0]?.c ?? 0,
        expectedToday: expectedRows.length,
        pendingApprovals: pendingRows.length,
        openIncidents: incidents.length,
        watchlistActive: watchCount[0]?.c ?? 0,
      },
      onSiteNow: onSiteRows,
      todayCheckIns: todayInRows,
      expectedTodayList: expectedRows,
      pendingApprovalsList: pendingRows,
      openIncidentsList: incidents,
      watchlist: watchRows,
    }
  } catch (error) {
    console.error('[visitor-summary] query failed:', error)
    return empty
  }
}

// ---------------------------------------------------------------------------
// Equipment & Asset Register module (read-only summaries from PSEC portal DB)
// ---------------------------------------------------------------------------

export interface EquipmentSummary {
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

export async function getEquipmentSummary(): Promise<EquipmentSummary> {
  const empty: EquipmentSummary = {
    available: false,
    stats: { totalItems: 0, totalUnits: 0, availableUnits: 0, issuedOutstanding: 0, lowStockItems: 0, openIssues: 0, pendingBookings: 0, damagedActive: 0, missingActive: 0 },
    equipment: [], lowStock: [], openIssues: [], pendingBookings: [], damagedRecords: [], missingRecords: [],
  }
  if (!psecSql) return empty

  try {
    const [totals, equipment, lowStock, openIssues, pendingBookings, damaged, missing] = await Promise.all([
      psecSql`
        SELECT
          COUNT(*)::int AS items,
          COALESCE(SUM("totalQuantity"),0)::int AS total_units,
          COALESCE(SUM("availableQuantity"),0)::int AS available_units,
          COALESCE(SUM("issuedQuantity"),0)::int AS issued_units,
          COUNT(*) FILTER (WHERE "availableQuantity" <= "lowStockThreshold")::int AS low_stock
        FROM equipment
      `,
      psecSql`
        SELECT e.id, e."itemCode", e."itemName", c.name AS category,
               e."totalQuantity", e."availableQuantity", e."issuedQuantity",
               e."damagedQuantity", e."missingQuantity", e."lowStockThreshold",
               e."storageLocation"
        FROM equipment e
        LEFT JOIN equipment_categories c ON c.id = e."categoryId"
        ORDER BY e."itemName" ASC
        LIMIT 200
      `,
      psecSql`
        SELECT e.id, e."itemCode", e."itemName", e."availableQuantity", e."lowStockThreshold", e."storageLocation"
        FROM equipment e
        WHERE e."availableQuantity" <= e."lowStockThreshold"
        ORDER BY e."availableQuantity" ASC
        LIMIT 50
      `,
      psecSql`
        SELECT iss.id, iss."issuedAt", iss."expectedReturnDate", iss.remarks,
               e."itemName", e."itemCode",
               COALESCE(SUM(it."quantityOutstanding"), 0)::int AS qty_outstanding,
               g."fullName" AS guard_name, g."badgeId" AS guard_badge
        FROM equipment_issues iss
        JOIN equipment_issue_items it ON it."issueId" = iss.id AND it."quantityOutstanding" > 0
        JOIN equipment e ON e.id = it."equipmentId"
        LEFT JOIN guards g ON g.id = iss."guardId"
        WHERE iss.status::text IN ('ISSUED', 'PARTIALLY_RETURNED')
        GROUP BY iss.id, iss."issuedAt", iss."expectedReturnDate", iss.remarks, e."itemName", e."itemCode", g."fullName", g."badgeId"
        ORDER BY iss."issuedAt" DESC
        LIMIT 50
      `,
      psecSql`
        SELECT b.id, b."requestedFor", b."dutyPoint", b.shift, b."quantityRequested", b.remarks,
               e."itemName", e."itemCode",
               g."fullName" AS guard_name, g."badgeId" AS guard_badge
        FROM equipment_bookings b
        JOIN equipment e ON e.id = b."equipmentId"
        LEFT JOIN guards g ON g.id = b."guardId"
        WHERE b.status::text = 'PENDING'
        ORDER BY b."createdAt" DESC
        LIMIT 50
      `,
      psecSql`
        SELECT d.id, d.quantity, d.condition::text AS condition, d."damageDescription",
               d."recordedAt", d.remarks,
               e."itemName", e."itemCode",
               g."fullName" AS guard_name
        FROM damaged_equipment_records d
        JOIN equipment e ON e.id = d."equipmentId"
        LEFT JOIN guards g ON g.id = d."guardId"
        WHERE d.status::text = 'ACTIVE'
        ORDER BY d."recordedAt" DESC
        LIMIT 50
      `,
      psecSql`
        SELECT m.id, m.quantity, m."investigationStatus", m.remarks,
               m."recordedAt",
               e."itemName", e."itemCode",
               g."fullName" AS guard_name
        FROM missing_equipment_records m
        JOIN equipment e ON e.id = m."equipmentId"
        LEFT JOIN guards g ON g.id = m."guardId"
        WHERE m.status::text = 'ACTIVE'
        ORDER BY m."recordedAt" DESC
        LIMIT 50
      `,
    ])

    const t = totals[0] || {}
    const outstanding = await safe(async () => {
      const r = await psecSql!`SELECT COALESCE(SUM("quantityOutstanding"),0)::int AS c FROM equipment_issue_items WHERE "quantityOutstanding" > 0`
      return r[0]?.c ?? 0
    })

    return {
      available: true,
      stats: {
        totalItems: t.items ?? 0,
        totalUnits: t.total_units ?? 0,
        availableUnits: t.available_units ?? 0,
        issuedOutstanding: outstanding ?? 0,
        lowStockItems: t.low_stock ?? 0,
        openIssues: openIssues.length,
        pendingBookings: pendingBookings.length,
        damagedActive: damaged.length,
        missingActive: missing.length,
      },
      equipment,
      lowStock,
      openIssues,
      pendingBookings,
      damagedRecords: damaged,
      missingRecords: missing,
    }
  } catch (error) {
    console.error('[equipment-summary] query failed:', error)
    return empty
  }
}

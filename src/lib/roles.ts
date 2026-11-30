// src/lib/roles.ts
// One place that decides who is staff, so Login, LoginModal and the dashboards always agree.
// Accepts any spelling the server might send: super_admin, Super Admin, super-admin, superadmin.

export const STAFF_ROLES = ['director', 'agent', 'superadmin'] as const

export const normalizeRole = (role: unknown): string => String(role ?? '').toLowerCase().replace(/[^a-z]/g, '')

export const isStaffRole = (role: unknown): boolean => (STAFF_ROLES as readonly string[]).includes(normalizeRole(role))

/** Where a signed-in user belongs: staff go to the staff console, members to their dashboard. */
export const homePathFor = (role: unknown): string => (isStaffRole(role) ? '/superadmin-dashboard' : '/dashboard')


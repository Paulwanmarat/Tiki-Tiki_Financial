/**
 * Centralized Role & Ownership Helpers for SPR Money Studio UI.
 *
 * Authorization decisions are enforced server-side (`server/routes/auth.ts`).
 * Frontend role checks determine UI visibility (e.g. Admin Center, Campaign creation).
 * After ownership transfer, configure `EXPO_PUBLIC_OWNER_EMAIL` (optional) and update
 * the database user role to `'owner'` so the new owner automatically gains full access.
 */

export interface RoleAwareUser {
  role?: string | null;
  email?: string | null;
}

const CONFIGURED_OWNER_EMAIL = (process.env.EXPO_PUBLIC_OWNER_EMAIL || '').trim().toLowerCase();

export function isOwnerUser(user: RoleAwareUser | null | undefined): boolean {
  if (!user) return false;
  if (user.role === 'owner') return true;
  if (CONFIGURED_OWNER_EMAIL && user.email?.trim().toLowerCase() === CONFIGURED_OWNER_EMAIL) {
    return true;
  }
  return false;
}

export function isAdminUser(user: RoleAwareUser | null | undefined): boolean {
  if (!user) return false;
  if (isOwnerUser(user)) return true;
  return user.role === 'admin';
}

export function isDemoUiEnabled(): boolean {
  const explicitFlag = (process.env.EXPO_PUBLIC_ALLOW_DEMO_LOGIN || '').trim().toLowerCase() === 'true';
  const isDevRuntime = typeof __DEV__ !== 'undefined' && __DEV__;
  const isStaging = (process.env.EXPO_PUBLIC_APP_ENV || '').trim().toLowerCase() === 'staging';
  return explicitFlag && (isDevRuntime || isStaging);
}

export * from './page-budget.ts';
export * from './profile.ts';

/** `admin` is shown to people as "Training Manager". */
export const STAFF_ROLES = ['admin', 'coordinator'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const ONBOARDING_STATES = [
  'invited',
  'consented',
  'declined',
  'expired',
  'activated',
  'profile_in_progress',
  'ready',
  'stale',
  'disabled',
] as const;
export type OnboardingState = (typeof ONBOARDING_STATES)[number];

export interface ApiResponse<T> {
  success: boolean;
  data: T | null;
  error: { code: string; message: string; fields?: string[] } | null;
}

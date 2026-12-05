import type { OnboardingState, StaffRole } from '@mavericks/shared';

export type Actor =
  | { userId: string; type: 'staff'; roles: StaffRole[]; batchIds: string[] }
  | { userId: string; type: 'candidate'; onboardingState: OnboardingState; acceptedCurrentDocuments: boolean };

export type Action =
  | 'roles.manage'
  | 'audit.view'
  | 'legal.manage'
  | 'batches.manage'
  | 'users.disable'
  | 'candidates.invite'
  | 'candidates.view'
  | 'profile.own';

export interface ResourceRef {
  batchId?: string;
  ownerId?: string;
}

const ADMIN_ACTIONS: ReadonlySet<Action> = new Set([
  'roles.manage',
  'audit.view',
  'legal.manage',
  'batches.manage',
  'users.disable',
  'candidates.invite',
  'candidates.view',
]);

const ACTIVE_CANDIDATE_STATES: ReadonlySet<OnboardingState> = new Set([
  'activated',
  'profile_in_progress',
  'ready',
  'stale',
]);

/** Deny by default: anything not explicitly allowed here is refused. */
export function can(actor: Actor, action: Action, resource: ResourceRef): boolean {
  if (actor.type === 'candidate') {
    return (
      action === 'profile.own' &&
      resource.ownerId === actor.userId &&
      actor.acceptedCurrentDocuments &&
      ACTIVE_CANDIDATE_STATES.has(actor.onboardingState)
    );
  }
  if (actor.roles.includes('admin') && ADMIN_ACTIONS.has(action)) return true;
  if (!actor.roles.includes('coordinator')) return false;
  // Coordinators see every batch; they may change only the ones assigned to them.
  if (action === 'candidates.view') return true;
  if (action === 'candidates.invite') {
    return resource.batchId !== undefined && actor.batchIds.includes(resource.batchId);
  }
  return false;
}

import { describe, expect, test } from 'vitest';
import { type Action, type Actor, can } from './policy.ts';

const staff = (roles: ('admin' | 'coordinator' | 'execution')[], batchIds: string[] = []): Actor => ({
  userId: 'staff-1',
  type: 'staff',
  roles,
  batchIds,
});

const candidate = (overrides: Partial<Extract<Actor, { type: 'candidate' }>> = {}): Actor => ({
  userId: 'cand-1',
  type: 'candidate',
  onboardingState: 'profile_in_progress',
  acceptedCurrentDocuments: true,
  ...overrides,
});

const own = { batchId: 'b1', ownerId: 'cand-1' };
const other = { batchId: 'b2', ownerId: 'cand-2' };

// action, resource, admin, coordinator of b1, execution, candidate cand-1
const matrix: [Action, { batchId?: string; ownerId?: string }, boolean, boolean, boolean, boolean][] = [
  ['roles.manage', {}, true, false, false, false],
  ['audit.view', {}, true, false, false, false],
  ['legal.manage', {}, true, false, false, false],
  ['batches.manage', {}, true, false, false, false],
  ['users.disable', {}, true, false, false, false],
  ['candidates.invite', own, true, true, false, false],
  ['candidates.invite', other, true, false, false, false],
  ['candidates.view', own, true, true, true, false],
  ['candidates.view', other, true, false, true, false],
  ['profile.own', own, false, false, false, true],
  ['profile.own', other, false, false, false, false],
];

describe('can', () => {
  test.each(matrix)('%s on %o', (action, resource, admin, coordinator, execution, self) => {
    expect(can(staff(['admin']), action, resource)).toBe(admin);
    expect(can(staff(['coordinator'], ['b1']), action, resource)).toBe(coordinator);
    expect(can(staff(['execution']), action, resource)).toBe(execution);
    expect(can(candidate(), action, resource)).toBe(self);
  });

  test('denies staff who have no role', () => {
    expect(can(staff([]), 'candidates.view', own)).toBe(false);
  });

  test('denies a coordinator when no batch is given', () => {
    expect(can(staff(['coordinator'], ['b1']), 'candidates.invite', {})).toBe(false);
  });

  test.each(['invited', 'consented', 'declined', 'expired', 'disabled'] as const)(
    'denies a candidate in state %s',
    (onboardingState) => {
      expect(can(candidate({ onboardingState }), 'profile.own', own)).toBe(false);
    },
  );

  test('denies a candidate who has not accepted the current documents', () => {
    expect(can(candidate({ acceptedCurrentDocuments: false }), 'profile.own', own)).toBe(false);
  });
});

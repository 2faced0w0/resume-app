import { describe, expect, test } from 'vitest';
import { type Action, type Actor, can } from './policy.ts';

const staff = (roles: ('admin' | 'coordinator')[], batchIds: string[] = []): Actor => ({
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

// action, resource, Training Manager (admin), coordinator assigned to b1, candidate cand-1
const matrix: [Action, { batchId?: string; ownerId?: string }, boolean, boolean, boolean][] = [
  ['roles.manage', {}, true, false, false],
  ['audit.view', {}, true, false, false],
  ['legal.manage', {}, true, false, false],
  ['batches.manage', {}, true, false, false],
  ['users.disable', {}, true, false, false],
  ['candidates.invite', own, true, true, false],
  ['candidates.invite', other, true, false, false],
  ['candidates.view', own, true, true, false],
  ['candidates.view', other, true, true, false],
  ['profile.own', own, false, false, true],
  ['profile.own', other, false, false, false],
];

describe('can', () => {
  test.each(matrix)('%s on %o', (action, resource, admin, coordinator, self) => {
    expect(can(staff(['admin']), action, resource)).toBe(admin);
    expect(can(staff(['coordinator'], ['b1']), action, resource)).toBe(coordinator);
    expect(can(candidate(), action, resource)).toBe(self);
  });

  test('lets a coordinator with no batches view candidates but invite nowhere', () => {
    expect(can(staff(['coordinator']), 'candidates.view', own)).toBe(true);
    expect(can(staff(['coordinator']), 'candidates.invite', own)).toBe(false);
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

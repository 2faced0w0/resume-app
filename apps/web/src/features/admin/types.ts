import type { StaffRole } from '@mavericks/shared';

export const ROLE_NAMES: Record<StaffRole, string> = {
  admin: 'Administrator',
  coordinator: 'Batch coordinator',
  execution: 'Execution team',
};

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  status: 'active' | 'disabled';
  roles: StaffRole[];
}

import type { StaffRole } from '@mavericks/shared';

export const ROLE_NAMES: Record<StaffRole, string> = {
  admin: 'Training Manager',
  coordinator: 'Coordinator',
};

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  status: 'active' | 'disabled';
  roles: StaffRole[];
}

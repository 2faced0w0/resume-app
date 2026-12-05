import { Navigate, NavLink, Outlet } from 'react-router';
import { useSession } from '../../session/session.tsx';
import { Page } from '../../ui/page.tsx';
import { SignOutButton } from '../../ui/sign-out.tsx';

const ADMIN_LINKS = [
  ['/staff/admin/people', 'People'],
  ['/staff/admin/batches', 'Batches'],
  ['/staff/admin/documents', 'Documents'],
  ['/staff/admin/audit', 'Audit log'],
] as const;

export function useStaff() {
  const { me } = useSession();
  return me?.type === 'staff' ? me : null;
}

export function StaffLayout() {
  const { me } = useSession();
  if (!me) return <Navigate to="/staff/sign-in" replace />;
  if (me.type !== 'staff') return <Navigate to="/" replace />;
  const links = me.roles.includes('admin') ? ADMIN_LINKS : [];
  return (
    <>
      <nav className="staff-nav" aria-label="Staff">
        <NavLink to="/staff" end>
          Candidates
        </NavLink>
        {links.map(([to, label]) => (
          <NavLink key={to} to={to}>
            {label}
          </NavLink>
        ))}
        <SignOutButton />
      </nav>
      <Outlet />
    </>
  );
}

/** Hides screens only. The API checks every request itself. */
export function AdminOnly() {
  const staff = useStaff();
  if (staff?.roles.includes('admin')) return <Outlet />;
  return (
    <Page title="Not available">
      <p>Only Training Managers can open this screen.</p>
    </Page>
  );
}

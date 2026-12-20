import type { ReactNode } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router';
import { useSession } from '../../session/session.tsx';
import { Masthead } from '../../ui/masthead.tsx';
import { Page } from '../../ui/page.tsx';
import { SignOutButton } from '../../ui/sign-out.tsx';
import { viewFor } from '../../ui/view.ts';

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

function StaffNav({ admin, className, children }: { admin: boolean; className: string; children?: ReactNode }) {
  return (
    <nav className={className} aria-label="Staff">
      <NavLink to="/staff" end>
        Candidates
      </NavLink>
      {(admin ? ADMIN_LINKS : []).map(([to, label]) => (
        <NavLink key={to} to={to}>
          {label}
        </NavLink>
      ))}
      {children}
    </nav>
  );
}

export function StaffLayout() {
  const { me } = useSession();
  const view = viewFor(useLocation().pathname);
  if (!me) return <Navigate to="/staff/sign-in" replace />;
  if (me.type !== 'staff') return <Navigate to="/" replace />;
  const admin = me.roles.includes('admin');
  // The Training Manager screens put navigation in a side rail; the others put it in the header.
  return (
    <>
      {view === 'control' ? (
        <>
          <Masthead />
          <StaffNav admin={admin} className="rail">
            <SignOutButton />
          </StaffNav>
        </>
      ) : (
        <Masthead trailing={<SignOutButton />}>
          <StaffNav admin={admin} className="tabs" />
        </Masthead>
      )}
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

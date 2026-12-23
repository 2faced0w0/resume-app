import type { MouseEvent } from 'react';
import { Link, Outlet, Route, Routes, useLocation } from 'react-router';
import { AuditPage } from './features/admin/audit-page.tsx';
import { BatchesPage } from './features/admin/batches-page.tsx';
import { DocumentsPage } from './features/admin/documents-page.tsx';
import { PeoplePage } from './features/admin/people-page.tsx';
import { Home, UpdatedDocuments } from './features/home/candidate-pages.tsx';
import { CandidatesPage } from './features/invitations/candidates-page.tsx';
import { Onboarding } from './features/onboarding/onboarding.tsx';
import { ProfileBuilder } from './features/profile/profile-builder.tsx';
import { CandidateSignIn } from './features/sign-in/candidate-sign-in.tsx';
import { ForgotPassword, ResetPassword } from './features/sign-in/password-recovery.tsx';
import { AdminOnly, StaffLayout } from './features/staff/staff-layout.tsx';
import { StaffSignIn } from './features/staff/staff-sign-in.tsx';
import { SessionProvider } from './session/session.tsx';
import { ThemeProvider } from './theme/theme.tsx';
import { Masthead } from './ui/masthead.tsx';
import { Page } from './ui/page.tsx';
import { viewFor } from './ui/view.ts';

function NotFound() {
  return (
    <Page title="Page not found">
      <p>
        <Link to="/">Go to the start page</Link>
      </p>
    </Page>
  );
}

/** Screens outside the staff area: the header alone, with no navigation. */
function PublicLayout() {
  return (
    <>
      <Masthead />
      <Outlet />
    </>
  );
}

// There is deliberately no registration route: accounts come only from invitations.
function Screens() {
  return (
    <SessionProvider>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route path="/" element={<Home />} />
          <Route path="/sign-in" element={<CandidateSignIn />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/onboarding" element={<Onboarding />} />
          <Route path="/documents" element={<UpdatedDocuments />} />
          <Route path="/profile" element={<ProfileBuilder />} />
          <Route path="/staff/sign-in" element={<StaffSignIn />} />
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route path="/staff" element={<StaffLayout />}>
            <Route index element={<CandidatesPage />} />
            <Route path="admin" element={<AdminOnly />}>
              <Route path="people" element={<PeoplePage />} />
              <Route path="batches" element={<BatchesPage />} />
              <Route path="documents" element={<DocumentsPage />} />
              <Route path="audit" element={<AuditPage />} />
            </Route>
          </Route>
      </Routes>
    </SessionProvider>
  );
}

/** Following the link would replace the address after "#", where invitation and reset links keep their token. */
function skipToContent(event: MouseEvent) {
  event.preventDefault();
  const main = document.getElementById('main');
  main?.focus();
  main?.scrollIntoView?.();
}

export function App() {
  const view = viewFor(useLocation().pathname);
  return (
    <ThemeProvider>
      <div className="shell" data-view={view}>
        <a className="skip" href="#main" onClick={skipToContent}>
          Skip to content
        </a>
        <Screens />
      </div>
    </ThemeProvider>
  );
}

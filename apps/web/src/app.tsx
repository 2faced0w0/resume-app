import { Link, Route, Routes } from 'react-router';
import { AuditPage } from './features/admin/audit-page.tsx';
import { BatchesPage } from './features/admin/batches-page.tsx';
import { DocumentsPage } from './features/admin/documents-page.tsx';
import { PeoplePage } from './features/admin/people-page.tsx';
import { Home, UpdatedDocuments } from './features/home/candidate-pages.tsx';
import { CandidatesPage } from './features/invitations/candidates-page.tsx';
import { Onboarding } from './features/onboarding/onboarding.tsx';
import { CandidateSignIn } from './features/sign-in/candidate-sign-in.tsx';
import { ForgotPassword, ResetPassword } from './features/sign-in/password-recovery.tsx';
import { AdminOnly, StaffLayout } from './features/staff/staff-layout.tsx';
import { StaffSignIn } from './features/staff/staff-sign-in.tsx';
import { SessionProvider } from './session/session.tsx';
import { Page } from './ui/page.tsx';

function NotFound() {
  return (
    <Page title="Page not found">
      <p>
        <Link to="/">Go to the start page</Link>
      </p>
    </Page>
  );
}

// There is deliberately no registration route: accounts come only from invitations.
export function App() {
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="masthead">
        <p>
          <strong>Mavericks</strong> Resume Management
        </p>
      </header>
      <SessionProvider>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/sign-in" element={<CandidateSignIn />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/onboarding" element={<Onboarding />} />
          <Route path="/documents" element={<UpdatedDocuments />} />
          <Route path="/staff/sign-in" element={<StaffSignIn />} />
          <Route path="/staff" element={<StaffLayout />}>
            <Route index element={<CandidatesPage />} />
            <Route path="admin" element={<AdminOnly />}>
              <Route path="people" element={<PeoplePage />} />
              <Route path="batches" element={<BatchesPage />} />
              <Route path="documents" element={<DocumentsPage />} />
              <Route path="audit" element={<AuditPage />} />
            </Route>
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </SessionProvider>
    </>
  );
}

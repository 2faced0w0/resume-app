import { PrismaClient } from '@prisma/client';
import { adminRoutes } from './modules/admin/admin-routes.ts';
import { candidateRoutes } from './modules/auth/candidate-routes.ts';
import { staffRoutes } from './modules/auth/staff-routes.ts';
import { invitationRoutes } from './modules/invitations/invitation-routes.ts';
import { onboardingRoutes } from './modules/onboarding/onboarding-routes.ts';
import { profileRoutes } from './modules/profile/profile-routes.ts';
import { createPdfRenderer } from './modules/resume/pdf-renderer.ts';
import { resumeRoutes } from './modules/resume/resume-routes.ts';
import { buildApp } from './platform/app.ts';
import { loadConfig } from './platform/config.ts';
import { smtpMailer } from './platform/email.ts';
import { clerkGateway, createClerkVerifier } from './platform/identity/clerk.ts';
import { createEntraProvider } from './platform/identity/entra.ts';

const config = loadConfig(process.env);
const db = new PrismaClient({ datasourceUrl: config.databaseUrl });
const clerk = config.clerk
  ? createClerkVerifier(clerkGateway(config.clerk.secretKey, config.webOrigin))
  : null;
const entra = config.entra ? createEntraProvider(config.entra) : null;
const deps = { config, db, mailer: smtpMailer(config.smtpUrl, config.mailFrom) };
const pdf = createPdfRenderer(config.pdfBrowser);
const modules = [
  staffRoutes({ config, db, clerk, entra }),
  adminRoutes(db),
  invitationRoutes(deps),
  onboardingRoutes(deps),
  candidateRoutes(deps),
  profileRoutes(db),
  resumeRoutes(db, pdf.print),
];
const app = buildApp({
  config,
  db,
  logger: true,
  routes: (scope) => modules.forEach((register) => register(scope)),
});

app.addHook('onClose', () => pdf.close());
await app.listen({ port: config.port, host: '127.0.0.1' });

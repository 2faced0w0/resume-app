import { isIP } from 'node:net';
import { z } from 'zod';

const addressList = (value: string): string[] => value.split(',').map((entry) => entry.trim()).filter(Boolean);

/** An address or a range such as 10.0.0.0/8. A range of everything would let any caller forge its address. */
function isProxyAddress(entry: string): boolean {
  const [address = '', prefix, extra] = entry.split('/');
  const family = isIP(address);
  if (!family || extra !== undefined) return false;
  if (prefix === undefined) return true;
  const bits = Number(prefix);
  return /^[0-9]+$/.test(prefix) && bits > 0 && bits <= (family === 4 ? 32 : 128);
}

const schema = z
  .object({
    APP_MODE: z.enum(['local', 'hosted']),
    API_PORT: z.coerce.number().int().positive(),
    WEB_ORIGIN: z.url(),
    DATABASE_URL: z.string().min(1),
    SMTP_URL: z.string().min(1),
    MAIL_FROM: z.email(),
    STAFF_IDENTITY: z.enum(['clerk', 'entra']),
    TRUSTED_PROXY: z
      .string()
      .optional()
      .refine((value) => addressList(value ?? '').every(isProxyAddress), 'List proxy IP addresses or ranges'),
    CLERK_SECRET_KEY: z.string().optional(),
    CLERK_PUBLISHABLE_KEY: z.string().optional(),
    ENTRA_ISSUER: z.string().startsWith('https://').optional().or(z.literal('')),
    ENTRA_TENANT_ID: z.guid().optional().or(z.literal('')),
    ENTRA_CLIENT_ID: z.string().optional(),
    ENTRA_CLIENT_SECRET: z.string().optional(),
    ENTRA_REDIRECT_URI: z.string().optional(),
    /** Which installed browser prints PDFs: a Playwright channel such as "msedge" or "chrome", or a path to one. */
    PDF_BROWSER_CHANNEL: z.string().optional(),
    PDF_BROWSER_PATH: z.string().optional(),
  })
  .refine((env) => env.STAFF_IDENTITY !== 'clerk' || env.APP_MODE === 'local', {
    path: ['STAFF_IDENTITY'],
    message: 'Clerk is permitted only in local development mode',
  })
  .superRefine((env, context) => {
    if (env.APP_MODE !== 'hosted') return;
    if (addressList(env.TRUSTED_PROXY ?? '').length === 0) {
      context.addIssue({ code: 'custom', path: ['TRUSTED_PROXY'], message: 'Required when hosted' });
    }
    for (const name of ['WEB_ORIGIN', 'ENTRA_REDIRECT_URI'] as const) {
      if (env[name] && !env[name].startsWith('https://')) {
        context.addIssue({ code: 'custom', path: [name], message: 'HTTPS is required when hosted' });
      }
    }
  })
  .superRefine((env, context) => {
    if (env.STAFF_IDENTITY !== 'entra') return;
    for (const name of ['ENTRA_ISSUER', 'ENTRA_TENANT_ID', 'ENTRA_CLIENT_ID', 'ENTRA_CLIENT_SECRET', 'ENTRA_REDIRECT_URI'] as const) {
      if (!env[name]) context.addIssue({ code: 'custom', path: [name], message: 'Required for Entra sign-in' });
    }
    // A shared address such as "common" would accept accounts from any organisation.
    const tenant = env.ENTRA_TENANT_ID?.toLowerCase();
    if (env.ENTRA_ISSUER && tenant && !env.ENTRA_ISSUER.toLowerCase().split('/').includes(tenant)) {
      context.addIssue({ code: 'custom', path: ['ENTRA_ISSUER'], message: 'Must be the address of ENTRA_TENANT_ID' });
    }
  });

export interface AppConfig {
  mode: 'local' | 'hosted';
  port: number;
  webOrigin: string;
  databaseUrl: string;
  smtpUrl: string;
  mailFrom: string;
  staffIdentity: 'clerk' | 'entra';
  secureCookies: boolean;
  /** Whose X-Forwarded-For header is believed. Null when callers connect directly. */
  trustedProxy: string[] | null;
  clerk: { secretKey: string; publishableKey: string } | null;
  entra: { issuer: string; tenantId: string; clientId: string; clientSecret: string; redirectUri: string } | null;
  pdfBrowser?: { channel?: string; executablePath?: string };
}

export function loadConfig(env: Record<string, string | undefined>): AppConfig {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Invalid environment. ${problems.join('; ')}`);
  }
  const data = parsed.data;
  return {
    mode: data.APP_MODE,
    port: data.API_PORT,
    webOrigin: data.WEB_ORIGIN,
    databaseUrl: data.DATABASE_URL,
    smtpUrl: data.SMTP_URL,
    mailFrom: data.MAIL_FROM,
    staffIdentity: data.STAFF_IDENTITY,
    secureCookies: data.APP_MODE === 'hosted',
    trustedProxy: data.TRUSTED_PROXY?.trim() ? addressList(data.TRUSTED_PROXY) : null,
    clerk:
      data.STAFF_IDENTITY === 'clerk' && data.CLERK_SECRET_KEY && data.CLERK_PUBLISHABLE_KEY
        ? { secretKey: data.CLERK_SECRET_KEY, publishableKey: data.CLERK_PUBLISHABLE_KEY }
        : null,
    entra:
      data.STAFF_IDENTITY === 'entra'
        ? {
            issuer: data.ENTRA_ISSUER ?? '',
            tenantId: data.ENTRA_TENANT_ID ?? '',
            clientId: data.ENTRA_CLIENT_ID ?? '',
            clientSecret: data.ENTRA_CLIENT_SECRET ?? '',
            redirectUri: data.ENTRA_REDIRECT_URI ?? '',
          }
        : null,
    pdfBrowser: {
      ...(data.PDF_BROWSER_CHANNEL ? { channel: data.PDF_BROWSER_CHANNEL } : {}),
      ...(data.PDF_BROWSER_PATH ? { executablePath: data.PDF_BROWSER_PATH } : {}),
    },
  };
}

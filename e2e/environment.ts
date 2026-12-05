export const API_PORT = 3101;
export const WEB_PORT = 5181;
export const WEB_ORIGIN = `http://localhost:${WEB_PORT}`;
export const SMTP_URL = 'smtp://localhost:1035';
export const MAILPIT_URL = 'http://localhost:8035';
// Local Docker credentials, the same as in docker-compose.yml. The name must end in "_test".
export const E2E_DATABASE_URL = 'postgresql://mavericks:local-dev-only@localhost:5442/mavericks_e2e_test';

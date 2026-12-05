import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Web tests opt into a browser-like environment with a "@vitest-environment jsdom" line.
    include: ['{apps,packages}/*/{src,test}/**/*.test.{ts,tsx}'],
    testTimeout: 20_000,
    fileParallelism: false,
    globalSetup: ['apps/api/test/global-setup.ts'],
    coverage: {
      provider: 'v8',
      include: ['{apps,packages}/*/src/**/*.{ts,tsx}'],
      exclude: ['**/*.test.{ts,tsx}', '**/server.ts', '**/cli/**', '**/main.tsx', '**/clerk-sign-in.tsx'],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});

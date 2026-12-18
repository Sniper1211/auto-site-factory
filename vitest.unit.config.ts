import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'packages/**/src/**/*.test.ts',
      'tests/unit/**/*.test.ts',
      'sites/**/src/**/*.test.ts',
    ],
    exclude: ['**/node_modules/**', '**/dist/**', '**/.next/**', 'tests/integration/**'],
    environment: 'node',
    testTimeout: 30000,
    passWithNoTests: false,
  },
});

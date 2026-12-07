import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Component tests render with React's automatic JSX runtime, like the web build.
  esbuild: { jsx: 'automatic' },
  test: {
    include: ['packages/*/src/**/*.test.ts', 'apps/*/src/**/*.test.{ts,tsx}', 'apps/*/test/**/*.test.ts'],
    environment: 'node',
    pool: 'forks',
  },
});

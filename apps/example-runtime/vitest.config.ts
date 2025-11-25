import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    reporters: ['default'],
    passWithNoTests: true,
    coverage: {
      reporter: ['text', 'lcov'],
      reportsDirectory: 'coverage/example-runtime',
    },
  },
});

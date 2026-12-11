import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Automatic JSX runtime, matching how Next.js itself compiles .tsx files --
  // without this, esbuild's default classic transform calls React.createElement
  // directly, requiring every component (and every component it renders) to
  // explicitly `import React from 'react'` just to be render-tested.
  esbuild: { jsx: 'automatic' },
  test: {
    environment: 'node',
    globals: true,
    include: ['__tests__/**/*.test.ts'],
    // Cap the worker pool. Vitest defaults to one fork per logical core, and
    // 119 of our 391 test files start a PGlite -- a whole in-memory WASM
    // Postgres, one per fork. On the 8-core/16GB machine this was measured on,
    // eight of those plus a dev server overcommits memory badly, and the way it
    // fails is the problem: workers miss their reporter RPC
    // ("[vitest-worker]: Timeout calling onTaskUpdate"), so a file can go
    // unreported rather than failing loudly and the total still reads like a
    // pass. A full run on 2026-12-11 raised 13 of those. Four forks leaves room
    // and still finishes the suite in about half an hour.
    //
    // minForks must be set too: it defaults to the core count, so a maxForks
    // below that makes tinypool refuse to start the pool at all
    // ("options.minThreads and options.maxThreads must not conflict").
    pool: 'forks',
    poolOptions: {
      forks: { minForks: 1, maxForks: 4 },
    },
  },
});

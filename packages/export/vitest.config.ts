import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

const core = (sub: string): string => resolve(__dirname, '../core/src', sub === '' ? 'index.ts' : `${sub}/index.ts`);

export default defineConfig({
  resolve: {
    alias: [
      { find: '@chordspec/core/project', replacement: core('project') },
      { find: '@chordspec/core/theory', replacement: core('theory') },
      { find: '@chordspec/core/recognition', replacement: core('recognition') },
      { find: '@chordspec/core/melody', replacement: core('melody') },
      { find: '@chordspec/core/patterns', replacement: core('patterns') },
      { find: '@chordspec/core/emotion', replacement: core('emotion') },
      { find: '@chordspec/core/voicing', replacement: core('voicing') },
      { find: '@chordspec/core/recommend', replacement: core('recommend') },
      { find: '@chordspec/core', replacement: core('') },
    ],
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
});

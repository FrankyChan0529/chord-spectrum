import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

const pkg = (name: string, sub = ''): string =>
  resolve(__dirname, '../../packages', name, 'src', sub === '' ? 'index.ts' : `${sub}/index.ts`);

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: '@chordspec/core/theory', replacement: pkg('core', 'theory') },
      { find: '@chordspec/core/recognition', replacement: pkg('core', 'recognition') },
      { find: '@chordspec/core/project', replacement: pkg('core', 'project') },
      { find: '@chordspec/core/emotion', replacement: pkg('core', 'emotion') },
      { find: '@chordspec/core/voicing', replacement: pkg('core', 'voicing') },
      { find: '@chordspec/core/melody', replacement: pkg('core', 'melody') },
      { find: '@chordspec/core/recommend', replacement: pkg('core', 'recommend') },
      { find: '@chordspec/core/patterns', replacement: pkg('core', 'patterns') },
      { find: '@chordspec/core', replacement: pkg('core') },
      { find: '@chordspec/export', replacement: pkg('export') },
      { find: '@chordspec/audio', replacement: pkg('audio') },
    ],
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});

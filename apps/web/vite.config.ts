import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

const pkg = (name: string, sub = ''): string =>
  resolve(__dirname, '../../packages', name, 'src', sub === '' ? 'index.ts' : `${sub}/index.ts`);

// GitHub Pages 项目站点部署在 /<仓库名>/ 子路径；本地构建默认使用根路径。
// 通过环境变量传 base，避免 Windows Git Bash 对命令行 `/xxx/` 参数做路径转换。
const pagesBase = process.env.VITE_BASE_PATH || '/';

export default defineConfig({
  base: pagesBase,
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

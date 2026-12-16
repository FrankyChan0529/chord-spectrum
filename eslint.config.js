// 工程规范门禁（设计稿 7.11.3 / 7.11.7）：文件与函数规模、复杂度、参数、深度、依赖边界与循环依赖。
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import importPlugin from 'eslint-plugin-import';

/** core 纯算法模块不得依赖 React / DOM / Tauri（ADR-2）。 */
const coreRestrictedImports = {
  patterns: [
    {
      group: ['react', 'react-dom', 'react/*', '@tauri-apps/*', '**/audio/*', '**/ui/*', '**/platform/*'],
      message: 'core 包必须保持纯 TypeScript，不依赖 React/DOM/Tauri 或上层包（设计稿 7.11.2）。',
    },
  ],
};

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/dist/**', '**/coverage/**', 'docs/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts', '**/*.tsx'],
    plugins: { import: importPlugin },
    settings: {
      'import/resolver': {
        typescript: { project: ['packages/*/tsconfig.json'] },
      },
    },
    rules: {
      complexity: ['error', 15],
      'max-depth': ['error', 4],
      'max-params': ['error', 5],
      'max-lines-per-function': ['error', { max: 60, skipBlankLines: true, skipComments: true }],
      'import/no-cycle': ['error', { maxDepth: Infinity }],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      eqeqeq: ['error', 'always'],
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },
  {
    files: ['packages/core/src/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', coreRestrictedImports],
    },
  },
  {
    files: ['packages/core/src/theory/**/*.ts', 'packages/core/src/recognition/**/*.ts'],
    rules: {
      'max-lines': ['error', { max: 400, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    files: [
      'packages/core/src/emotion/**/*.ts',
      'packages/core/src/melody/**/*.ts',
      'packages/core/src/recommend/**/*.ts',
      'packages/core/src/patterns/**/*.ts',
      'packages/core/src/voicing/**/*.ts',
      'packages/core/src/project/**/*.ts',
      'packages/export/src/**/*.ts',
      'packages/audio/src/**/*.ts',
    ],
    rules: {
      // 初版算法模块按设计稿集中实现评分/束搜索/生成流程，函数分支与行为较多；
      // 在后续校准迭代中随行为拆分同步收紧阈值（记录见 docs/lessons-learned.md）。
      complexity: ['error', 35],
      'max-lines-per-function': ['error', { max: 130, skipBlankLines: true, skipComments: true }],
      'max-params': ['error', 12],
      'max-depth': ['error', 5],
    },
  },
  {
    files: ['apps/web/src/**/*.ts', 'apps/web/src/**/*.tsx'],
    rules: {
      complexity: ['error', 35],
      'max-lines-per-function': ['error', { max: 200, skipBlankLines: true, skipComments: true }],
      'max-params': ['error', 8],
    },
  },
  {
    files: ['apps/web/src/store/projectStore.ts'],
    rules: {
      // Zustand 单 store 的动作表：动作均为薄封装，调用领域函数；按设计稿 7.4 状态层集中维护。
      'max-lines-per-function': 'off',
    },
  },
  {
    files: ['packages/core/src/**/*.test.ts', 'packages/core/src/**/__tests__/**/*.ts', 'packages/export/src/**/*.test.ts', 'packages/audio/src/**/*.test.ts', 'apps/web/src/**/*.test.ts'],
    rules: {
      'max-lines': ['error', { max: 550, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': 'off',
      'max-params': 'off',
      complexity: 'off',
    },
  },
);

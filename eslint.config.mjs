// ESLint 9 flat config — migrates `next lint` (deprecated) to the supported CLI.
import { FlatCompat } from '@eslint/eslintrc';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const compat = new FlatCompat({ baseDirectory: __dirname });

export default [
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    ignores: ['.next/**', 'node_modules/**', 'out/**', 'data/**', 'next-env.d.ts', 'cheraghestan-panel-src.zip'],
  },
  {
    rules: {
      // demo codebase: strictness ratchet — fix existing violations, hold the line at zero-tolerance for new ones
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
];

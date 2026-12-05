import { FlatCompat } from '@eslint/eslintrc';
import prettier from 'eslint-config-prettier';

const compat = new FlatCompat({ baseDirectory: import.meta.dirname });

const config = [
  { ignores: ['.next/**', 'node_modules/**', 'coverage/**', 'reports/**', 'tests/e2e/**', 'next-env.d.ts', 'tsconfig.tsbuildinfo', '**/*.js', '**/*.cjs'] },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    rules: {
      // The existing UI code types API payloads as `any` throughout; tightening that is a separate refactor.
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      'react-hooks/exhaustive-deps': 'warn',
      'react/no-unescaped-entities': 'warn',
      '@next/next/no-img-element': 'warn',
    },
  },
  { files: ['**/__tests__/**/*.{ts,tsx}', 'tests/**/*.ts', 'src/shared/test-utils/**'], rules: { '@typescript-eslint/no-require-imports': 'off' } },
  prettier,
];

export default config;

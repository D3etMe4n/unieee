import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['dist', 'node_modules', 'coverage'],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['src/shared/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/features/*', '@/features/**', '../features/*', '../../features/*'],
              message: 'Tầng shared không được import từ features (kiến trúc 1 chiều shared -> features -> app).',
            },
            {
              group: ['@/app/*', '@/app/**', '../app/*', '../../app/*'],
              message: 'Tầng shared không được import từ app (kiến trúc 1 chiều shared -> features -> app).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/features/auth/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/app/*', '@/app/**', '../app/*', '../../app/*'],
              message: 'Features không được import từ app.',
            },
            {
              group: [
                '@/features/student/*',
                '@/features/lecturer/*',
                '@/features/admin/*',
                '../student/*',
                '../lecturer/*',
                '../admin/*',
              ],
              message: 'Không được import chéo giữa các feature modules.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/features/student/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/app/*', '@/app/**', '../app/*', '../../app/*'],
              message: 'Features không được import từ app.',
            },
            {
              group: [
                '@/features/auth/*',
                '@/features/lecturer/*',
                '@/features/admin/*',
                '../auth/*',
                '../lecturer/*',
                '../admin/*',
              ],
              message: 'Không được import chéo giữa các feature modules.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/features/lecturer/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/app/*', '@/app/**', '../app/*', '../../app/*'],
              message: 'Features không được import từ app.',
            },
            {
              group: [
                '@/features/auth/*',
                '@/features/student/*',
                '@/features/admin/*',
                '../auth/*',
                '../student/*',
                '../admin/*',
              ],
              message: 'Không được import chéo giữa các feature modules.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/features/admin/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/app/*', '@/app/**', '../app/*', '../../app/*'],
              message: 'Features không được import từ app.',
            },
            {
              group: [
                '@/features/auth/*',
                '@/features/student/*',
                '@/features/lecturer/*',
                '../auth/*',
                '../student/*',
                '../lecturer/*',
              ],
              message: 'Không được import chéo giữa các feature modules.',
            },
          ],
        },
      ],
    },
  },
);

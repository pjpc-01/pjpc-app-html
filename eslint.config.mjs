// ESLint 9 flat config —— 2026-12-03 之前仓库里根本没有配置文件，
// next.config.mjs 直接用 eslint.ignoreDuringBuilds: true 把 lint 整个关掉。
//
// 取舍：**只让真错误拦构建，存量风格问题一律 warn**。
// 1299 个 any、331 个 console.log 这种如果在 build 里当 error，构建永远红，
// 结果又会被逼回去把开关关掉 —— 那就白做了。要收紧时一次改一条。

import { dirname } from 'path'
import { fileURLToPath } from 'url'
import { FlatCompat } from '@eslint/eslintrc'
import nextPlugin from '@next/eslint-plugin-next'

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) })

export default [
  {
    ignores: [
      '.next/**',
      '.venv/**',
      '**/.venv/**',
      'venv/**',
      'out/**',
      'node_modules/**',
      'public/**',
      'pb_data/**',
      'pb_migrations/**',
      'pb_hooks/**', // PocketBase JSVM：/// <reference ../pb_data/types.d.ts> 是 runtime 约定
      'next-env.d.ts', // Next 自动生成
      'mobile/**',
      'scripts/**',
      'pocketbase-0.39.6/**',
      '*.config.mjs',
    ],
  },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    // Next 官方插件要显式挂上，否则 next build 会警告
    // 「The Next.js plugin was not detected in your ESLint configuration」，
    // 那些 next 专属规则（no-img-element 等）等于没生效。
    plugins: { '@next/next': nextPlugin },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs['core-web-vitals'].rules,

      // 存量：不拦，但看得见
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-console': 'off', // 生产构建用 next.config 的 removeConsole 统一剥掉 log

      // 真会出事的：保留为 error
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      '@next/next/no-html-link-for-pages': 'off', // 本项目有大量 redirect 页，误报多
      'no-undef': 'off', // TS 自己会查
    },
  },
  {
    // 服务端路由与 lib：any 大量出现在 PB 记录上，不逐条标
    files: ['app/api/**/*.ts', 'lib/**/*.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
]

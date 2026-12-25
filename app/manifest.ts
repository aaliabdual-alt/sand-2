import type { MetadataRoute } from 'next'

export const dynamic = 'force-static'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'سند — الحسابات والديون الذكية',
    short_name: 'سند',
    description: 'إدارة حساباتك وديونك وفواتيرك محلياً وبأمان ودون إنترنت.',
    id: '/',
    scope: '/',
    lang: 'ar',
    dir: 'rtl',
    start_url: '/',
    display: 'standalone',
    orientation: 'portrait',
    categories: ['finance', 'productivity'],
    prefer_related_applications: false,
    background_color: '#dc0a32',
    theme_color: '#dc0a32',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      {
        name: 'مصروف جديد',
        short_name: 'مصروف',
        description: 'تسجيل مصروف سريع',
        url: '/?action=expense',
        icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'دخل جديد',
        short_name: 'دخل',
        description: 'تسجيل دخل سريع',
        url: '/?action=income',
        icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'الديون',
        short_name: 'الديون',
        description: 'عرض وإدارة الديون',
        url: '/?page=debts',
        icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'الفواتير',
        short_name: 'الفواتير',
        description: 'إصدار وتصدير الفواتير',
        url: '/?page=invoices',
        icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
    ],
  }
}

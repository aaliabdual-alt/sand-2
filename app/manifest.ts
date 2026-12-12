import type { MetadataRoute } from 'next'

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
    background_color: '#f4f6f9',
    theme_color: '#145c45',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/assets/aistudio/file_000000004f4c82119a07202070fa5b5e_ce3c1a42.png', sizes: '724x724', type: 'image/png', purpose: 'any' },
    ],
  }
}

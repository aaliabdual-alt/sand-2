import type { CSSProperties } from 'react'
import type { AppAccentTheme, ThemeMode } from './types'

export const ACCOUNT_PRESET_COLORS = [
  { name: 'أخضر سند', value: '#145c45' },
  { name: 'زمردي', value: '#059669' },
  { name: 'نعناعي داكن', value: '#047857' },
  { name: 'فيروزي', value: '#0f766e' },
  { name: 'أزرق مخضر', value: '#0e7490' },
  { name: 'سماوي عميق', value: '#0284c7' },
  { name: 'أزرق تنفيذي', value: '#2563eb' },
  { name: 'أزرق ملكي', value: '#1d4ed8' },
  { name: 'ليلي', value: '#315b83' },
  { name: 'نيلي', value: '#4f46e5' },
  { name: 'بنفسجي ملكي', value: '#7c3aed' },
  { name: 'أرجواني داكن', value: '#885474' },
  { name: 'توتي عميق', value: '#9d174d' },
  { name: 'قرمزي', value: '#be123c' },
  { name: 'نحاسي', value: '#a8623e' },
  { name: 'كهرماني', value: '#b45309' },
  { name: 'زيتوني', value: '#4d7c0f' },
  { name: 'أردوازي', value: '#334155' },
] as const

export const APP_ACCENT_THEMES: { value: Exclude<AppAccentTheme, 'custom'>; label: string; color: string }[] = [
  { value: 'emerald', label: 'الزمردي الحديث', color: '#059669' },
  { value: 'ocean', label: 'الأزرق التنفيذي', color: '#2563eb' },
  { value: 'teal', label: 'الفيروزي الهادئ', color: '#0d9488' },
  { value: 'indigo', label: 'النيلي العميق', color: '#4f46e5' },
  { value: 'violet', label: 'البنفسجي الملكي', color: '#7c3aed' },
  { value: 'rose', label: 'القرمزي الأنيق', color: '#e11d48' },
  { value: 'slate', label: 'الأردوازي الداكن', color: '#334155' },
  { value: 'amber', label: 'العنبر الملكي', color: '#b45309' },
]

export function normalizeHexColor(value: string): string | null {
  const trimmed = value.trim()
  const match = /^#?([0-9a-fA-F]{6})$/.exec(trimmed)
  if (!match) return null
  return `#${match[1].toLowerCase()}`
}

export function customAccentStyle(
  accentTheme: AppAccentTheme | undefined,
  customAccentColor: string | undefined,
  themeMode: ThemeMode,
): CSSProperties | undefined {
  if (accentTheme !== 'custom') return undefined
  const hex = normalizeHexColor(customAccentColor ?? '')
  if (!hex) return undefined
  if (themeMode === 'dark') {
    return {
      '--color-brand': `color-mix(in srgb, ${hex} 72%, #ffffff)`,
      '--color-brand-strong': `color-mix(in srgb, ${hex} 48%, #ffffff)`,
      '--color-brand-soft': `color-mix(in srgb, ${hex} 20%, #090e17)`,
      '--color-brand-bright': hex,
      '--color-brand-light': `color-mix(in srgb, ${hex} 36%, #111827)`,
      '--color-accent-lime': hex,
    } as CSSProperties
  }
  return {
    '--color-brand': hex,
    '--color-brand-strong': `color-mix(in srgb, ${hex} 74%, #0f172a)`,
    '--color-brand-soft': `color-mix(in srgb, ${hex} 11%, #ffffff)`,
    '--color-brand-bright': `color-mix(in srgb, ${hex} 88%, #ffffff)`,
    '--color-brand-light': `color-mix(in srgb, ${hex} 24%, #ffffff)`,
    '--color-accent-lime': hex,
  } as CSSProperties
}

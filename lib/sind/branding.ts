/**
 * Official SANAD brand logo variants mapped by background contrast.
 * Reference local attachment paths directly so offline/Android bundles stay self-contained.
 */
export const SANAD_LOGO_NAVY = '/assets/optimized/sanad-logo-navy.webp'
export const SANAD_LOGO_WHITE_RED = '/assets/optimized/sanad-logo-white-red.webp'
export const SANAD_LOGO_WHITE_NAVY = '/assets/optimized/sanad-logo-white-navy.webp'

/** Picks the highest-contrast logo variant for solid brand headers. */
export function sanadLogoForTheme(appTheme: 'rose' | 'navy'): string {
  return appTheme === 'navy' ? SANAD_LOGO_WHITE_RED : SANAD_LOGO_WHITE_NAVY
}

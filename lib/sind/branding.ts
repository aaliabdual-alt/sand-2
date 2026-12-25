/**
 * Official SANAD brand logo variants mapped by background contrast.
 * Reference local attachment paths directly so offline/Android bundles stay self-contained.
 */
export const SANAD_LOGO_NAVY = '/assets/aistudio/1798221184274_f19c470e.png'
export const SANAD_LOGO_WHITE_RED = '/assets/aistudio/1798221313748_bea80055.png'
export const SANAD_LOGO_WHITE_NAVY = '/assets/aistudio/1798221393801_70f5d825.png'

/** Picks the highest-contrast logo variant for solid brand headers. */
export function sanadLogoForTheme(appTheme: 'rose' | 'navy'): string {
  return appTheme === 'navy' ? SANAD_LOGO_WHITE_RED : SANAD_LOGO_WHITE_NAVY
}

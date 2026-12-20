import type { Theme } from '../../theme/theme.tsx';

// Clerk draws its own widget, so it is given the same values as styles/tokens.css.
const SHARED = { borderRadius: '6px', fontFamily: "'Manrope Variable', 'Segoe UI', sans-serif" } as const;

const COLOURS = {
  light: {
    colorPrimary: '#392ad2',
    colorPrimaryForeground: '#ffffff',
    colorBackground: '#ffffff',
    colorForeground: '#14122b',
    colorMutedForeground: '#45416b',
    colorInput: '#ffffff',
    colorInputForeground: '#14122b',
    colorNeutral: '#14122b',
    colorDanger: '#9d1c24',
  },
  dark: {
    colorPrimary: '#9286ff',
    colorPrimaryForeground: '#0d0c22',
    colorBackground: '#17153a',
    colorForeground: '#f3f2ff',
    colorMutedForeground: '#c2bee6',
    colorInput: '#100f2d',
    colorInputForeground: '#f3f2ff',
    colorNeutral: '#f3f2ff',
    colorDanger: '#ffa3b1',
  },
} as const;

export const clerkAppearance = (theme: Theme) => ({ variables: { ...SHARED, ...COLOURS[theme] } });

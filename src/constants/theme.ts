import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#0F172A',
    background: '#FFFFFF',
    backgroundElement: '#F1F5F9',
    backgroundSelected: '#E2E8F0',
    textSecondary: '#64748B',
    primary: '#B45309',
    primaryText: '#FFFFFF',
    border: '#CBD5E1',
    accent: '#0E7490',
    danger: '#DC2626',
    success: '#16A34A',
  },
  dark: {
    text: '#FFFFFF',
    background: '#0B1325',
    backgroundElement: '#1C2541',
    backgroundSelected: '#3A506B',
    textSecondary: '#94A3B8',
    primary: '#FFD200',
    primaryText: '#0B1325',
    border: '#3066BE',
    accent: '#00E5FF',
    danger: '#EF4444',
    success: '#10B981',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;

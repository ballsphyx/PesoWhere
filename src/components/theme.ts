/**
 * Colours come from Philippine banknotes: the ink of the ₱1,000 note as the base,
 * ₱500 gold for actions, and one hue per note for categories.
 */
export const colors = {
  ink: '#0B1A1F',
  surface: '#12262D',
  raised: '#1B343D',
  line: '#2A4853',
  text: '#EAF3F2',
  muted: '#93AEB4',
  gold: '#F5C451',
  goldDim: '#4A4226',
  onGold: '#1D1603',
  income: '#4C9FD8',
  spending: '#E07B39',
  good: '#6FCF9F',
  danger: '#FF8A80',
  dangerFill: '#4A2226',
  scrim: 'rgba(4, 10, 12, 0.72)',
} as const;

/** Category colours, named by hue and stored in the database by name. */
export const noteColors: Record<string, string> = {
  orange: '#F0935A',
  red: '#F07C82',
  violet: '#AC9DF5',
  green: '#6CCB9B',
  yellow: '#F2C94C',
  blue: '#74BBEC',
};
export const noteColor = (name: string | null | undefined) => noteColors[name ?? ''] ?? colors.muted;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { control: 12, panel: 20, pill: 999 } as const;
export const font = {
  regular: 'FamiljenGrotesk_400Regular',
  medium: 'FamiljenGrotesk_500Medium',
  semibold: 'FamiljenGrotesk_600SemiBold',
  bold: 'FamiljenGrotesk_700Bold',
} as const;

/** Keeps the layout phone-sized on tablets and in the web preview. */
export const MAX_WIDTH = 520;

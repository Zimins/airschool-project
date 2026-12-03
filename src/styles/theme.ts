// Text colors meet WCAG 2.1 AA contrast (4.5:1) on white, the off-white
// background and the light tints used in cards and chips (LIGH-575).
// Check a new color pairing before using it for text, e.g. with axe or
// https://webaim.org/resources/contrastchecker/.
export const theme = {
  colors: {
    primary: '#4f46e5',      // Indigo (6.3:1 on white; white text on it 6.3:1)
    secondary: '#f59e0b',    // Warm Orange
    accent: '#10b981',       // Emerald Green
    background: '#fafafa',   // Off-white
    surface: '#ffffff',      // White
    white: '#ffffff',        // Pure White
    text: '#0f172a',         // Near Black
    textSecondary: '#475569', // Slate Gray (7.6:1 on white)
    border: '#e2e8f0',       // Light border (dividers, cards)
    inputBorder: '#7d8ba1',  // Text field outline: 3:1 on white and light grays (WCAG 1.4.11)
    error: '#dc2626',        // Red (4.8:1 on white)
    success: '#047857',      // Green (5.5:1 on white)
    warning: '#b45309',      // Amber (5.0:1 on white)
    // Modern additions
    primaryLight: '#818cf8',
    primaryDark: '#4338ca',
    secondaryLight: '#fef3c7',
    surfaceElevated: '#f8fafc',
    overlay: 'rgba(0, 0, 0, 0.5)',
    gradient: {
      // White text stays above 4.5:1 across the whole gradient.
      primary: ['#4338ca', '#5558e6'],
      secondary: ['#f59e0b', '#fbbf24'],
    },
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
    xxl: 48,
    xxxl: 64,
  },
  fontSize: {
    xs: 12,
    sm: 14,
    base: 16,
    lg: 18,
    xl: 20,
    xxl: 24,
    xxxl: 32,
    display: 40,
  },
  borderRadius: {
    sm: 6,
    md: 12,
    lg: 16,
    xl: 20,
    xxl: 24,
    full: 9999,
  },
  shadow: {
    sm: {
      shadowColor: '#000',
      shadowOffset: {
        width: 0,
        height: 1,
      },
      shadowOpacity: 0.05,
      shadowRadius: 2,
      elevation: 2,
    },
    md: {
      shadowColor: '#000',
      shadowOffset: {
        width: 0,
        height: 4,
      },
      shadowOpacity: 0.08,
      shadowRadius: 6,
      elevation: 5,
    },
    lg: {
      shadowColor: '#000',
      shadowOffset: {
        width: 0,
        height: 8,
      },
      shadowOpacity: 0.12,
      shadowRadius: 12,
      elevation: 10,
    },
    xl: {
      shadowColor: '#000',
      shadowOffset: {
        width: 0,
        height: 12,
      },
      shadowOpacity: 0.16,
      shadowRadius: 20,
      elevation: 15,
    },
  },
};
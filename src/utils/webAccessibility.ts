/**
 * App-wide accessibility setup (WCAG 2.1 AA, LIGH-575). Call
 * `installWebAccessibility()` once before the app renders.
 */
import { Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export const APP_TITLE = 'Preflightnet';

/**
 * Page title for each route (React Navigation sets document.title on the web).
 * Screens with their own subject set `navigation.setOptions({ title })`, e.g.
 * the school name on a school page.
 */
export function formatDocumentTitle(
  options: Record<string, any> | undefined,
  route: { name: string } | undefined,
): string {
  if (!route || route.name === 'Home') return `${APP_TITLE}: Find a flight school`;
  const title = options?.title ?? route.name;
  return `${title} | ${APP_TITLE}`;
}

/**
 * A focus ring that is visible on any background: a white inner ring and a
 * dark outer ring (WCAG 2.4.7 Focus Visible, 1.4.11 Non-text Contrast).
 * `:focus-visible` keeps it to keyboard focus, so mouse clicks stay clean;
 * text fields show it on every focus, as browsers do.
 */
const GLOBAL_CSS = `
:focus-visible {
  outline: 2px solid #1e1b4b !important;
  outline-offset: 2px !important;
  box-shadow: 0 0 0 2px #ffffff !important;
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
`;

let installed = false;

export function installWebAccessibility(): void {
  if (installed) return;
  installed = true;

  // Icons are decorative by default: screen readers would otherwise read the
  // icon font's private-use glyph. A button that shows only an icon must have
  // an accessibilityLabel; an icon that carries meaning on its own can pass
  // `aria-hidden={false}` together with a label.
  const IconComponent = Ionicons as unknown as { defaultProps?: Record<string, unknown> };
  IconComponent.defaultProps = { ...IconComponent.defaultProps, 'aria-hidden': true };

  if (Platform.OS !== 'web' || typeof document === 'undefined') return;

  if (!document.documentElement.lang) {
    document.documentElement.lang = 'en';
  }
  if (!document.getElementById('a11y-global-styles')) {
    const style = document.createElement('style');
    style.id = 'a11y-global-styles';
    style.textContent = GLOBAL_CSS;
    document.head.appendChild(style);
  }
}

/**
 * Contract tests for the WCAG 2.1 AA work (LIGH-575).
 *
 * - Theme text colors keep a 4.5:1 contrast ratio on the app's light
 *   backgrounds, and white text keeps it on primary buttons and the header.
 * - Every route gets a descriptive page title.
 * - Migration 080 only refreshes the Accessibility Statement text, never an
 *   admin-edited copy, and its text survives the optional sanitizer.
 *
 * Browser checks (axe, keyboard) live in tests/a11y (npm run test:a11y).
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { theme } from '../../src/styles/theme';
import { formatDocumentTitle } from '../../src/navigation/documentTitle';
import { linkingScreens } from '../../src/navigation/linking';

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('theme contrast (WCAG 1.4.3)', () => {
  const backgrounds = { white: '#ffffff', background: theme.colors.background, surfaceElevated: theme.colors.surfaceElevated };
  const textColors = ['text', 'textSecondary', 'primary', 'primaryDark', 'error', 'success', 'warning'] as const;

  it.each(textColors)('%s text is readable on light backgrounds', (name) => {
    for (const [bgName, bg] of Object.entries(backgrounds)) {
      expect({ color: name, on: bgName, ratio: contrast(theme.colors[name], bg) >= 4.5 }).toEqual({
        color: name,
        on: bgName,
        ratio: true,
      });
    }
  });

  it('white text is readable on primary buttons and across the header gradient', () => {
    for (const bg of [theme.colors.primary, theme.colors.primaryDark, ...theme.colors.gradient.primary]) {
      expect(contrast('#ffffff', bg)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('page titles (WCAG 2.4.2)', () => {
  it('names the site on every route and describes the home page', () => {
    expect(formatDocumentTitle(undefined, { name: 'Home' })).toBe('Preflightnet: Find a flight school');
    expect(formatDocumentTitle({ title: 'Login' }, { name: 'Login' })).toBe('Login | Preflightnet');
    expect(formatDocumentTitle({ title: 'Some School' }, { name: 'FlightSchoolDetail' })).toBe('Some School | Preflightnet');
  });

  it('gives every screen a title in the navigator', () => {
    const navigator = readFileSync(join(__dirname, '../../src/navigation/AppNavigator.tsx'), 'utf8');
    for (const screen of Object.keys(linkingScreens).filter((name) => name !== 'Home')) {
      expect(navigator).toMatch(new RegExp(`name="${screen}"[\\s\\S]*?options=\\{\\{ title: '[^']+' \\}\\}`));
    }
  });
});

describe('migration 080 (Accessibility Statement update)', () => {
  const sql = readFileSync(join(__dirname, '../../supabase/migrations/080_accessibility_statement_update.sql'), 'utf8');
  const statements = sql.replace(/--[^\n]*/g, '');
  const body = (sql.match(/\$accessibility\$\n([\s\S]*?)\n\$accessibility\$/) || [])[1] || '';

  it('only updates the accessibility row, and never an admin-edited copy', () => {
    const updates = statements.match(/UPDATE\s+public\.\w+/g) || [];
    expect(updates).toEqual(['UPDATE public.legal_documents']);
    expect(statements).toMatch(/WHERE slug = 'accessibility'\s+AND updated_by IS NULL/);
    expect(statements).toMatch(/content IS DISTINCT FROM/);
    expect(statements).not.toMatch(/\b(INSERT INTO|DELETE FROM|TRUNCATE)\b/);
    expect(statements).not.toMatch(/\b(CREATE|DROP|ALTER) (POLICY|TABLE|FUNCTION|TRIGGER)\b|\b(GRANT|REVOKE)\b/);
  });

  it('states the standard, the status and how to report a barrier', () => {
    expect(body.length).toBeGreaterThan(1000);
    expect(body.length).toBeLessThan(100000);
    expect(body).toContain('WCAG) 2.1');
    expect(body).toContain('level AA');
    expect(body).toMatch(/## \d+\. Known limitations/);
    expect(body).toContain('mailto:support@preflightnet.com');
  });

  it('uses text that the sanitizer leaves unchanged', () => {
    expect(body).not.toMatch(/<(?!(https?|mailto):[^>\s]+>)(?=[A-Za-z/!?])/);
    expect(body).not.toMatch(/(^|[^a-z0-9])(javascript|vbscript|livescript|mocha|data|file)\s*:/i);
    expect(body).not.toMatch(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/);
  });
});

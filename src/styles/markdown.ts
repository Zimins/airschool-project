import React from 'react';
import { Linking, Platform, StyleSheet, Text } from 'react-native';
import type { ASTNode, RenderRules } from 'react-native-markdown-display';
import { theme } from './theme';

const monospaceFont = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});

/** Themed styles for react-native-markdown-display, shared by every Markdown view. */
export const markdownStyles = StyleSheet.create({
  body: {
    fontSize: theme.fontSize.base,
    color: theme.colors.text,
    lineHeight: 24,
  },
  heading1: {
    fontSize: theme.fontSize.xxl,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginTop: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  heading2: {
    fontSize: theme.fontSize.xl,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginTop: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  heading3: {
    fontSize: theme.fontSize.lg,
    fontWeight: '600',
    color: theme.colors.text,
    marginTop: theme.spacing.sm,
    marginBottom: theme.spacing.xs,
  },
  paragraph: {
    marginTop: 0,
    marginBottom: theme.spacing.sm,
  },
  strong: {
    fontWeight: 'bold',
  },
  link: {
    color: theme.colors.primary,
    // Links must not rely on color alone inside body text (WCAG 1.4.1).
    textDecorationLine: 'underline',
  },
  blockquote: {
    backgroundColor: theme.colors.surfaceElevated,
    borderLeftWidth: 4,
    borderLeftColor: theme.colors.primary,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
    marginBottom: theme.spacing.sm,
  },
  code_inline: {
    backgroundColor: theme.colors.surfaceElevated,
    fontFamily: monospaceFont,
    fontSize: theme.fontSize.sm,
    borderRadius: theme.borderRadius.sm,
    paddingHorizontal: theme.spacing.xs,
  },
  fence: {
    backgroundColor: theme.colors.surfaceElevated,
    borderColor: theme.colors.border,
    fontFamily: monospaceFont,
    fontSize: theme.fontSize.sm,
    borderRadius: theme.borderRadius.sm,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  code_block: {
    backgroundColor: theme.colors.surfaceElevated,
    borderColor: theme.colors.border,
    fontFamily: monospaceFont,
    fontSize: theme.fontSize.sm,
    borderRadius: theme.borderRadius.sm,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  bullet_list: {
    marginBottom: theme.spacing.sm,
  },
  ordered_list: {
    marginBottom: theme.spacing.sm,
  },
  hr: {
    backgroundColor: theme.colors.border,
    marginVertical: theme.spacing.md,
  },
});

/**
 * Accessible render rules for react-native-markdown-display; pass them with
 * `rules={markdownRules}` next to `style={markdownStyles}` (WCAG 2.1 AA, LIGH-575):
 * - Markdown headings become real headings, one level below the page title:
 *   the page's own title is the only <h1>, so `#` is <h2>, `##` is <h3>, …
 * - Links are real links on the web (<a href>), so Tab reaches them and they
 *   show their address; like before they open in a new tab.
 */
const headingRule =
  (level: number) =>
  (node: ASTNode, children: React.ReactNode[], _parents: ASTNode[], styles: any) =>
    React.createElement(
      Text,
      {
        key: node.key,
        role: 'heading',
        'aria-level': Math.min(level + 1, 6),
        style: styles[`_VIEW_SAFE_heading${level}`],
      } as React.ComponentProps<typeof Text>,
      children,
    );

export const markdownRules: RenderRules = {
  heading1: headingRule(1),
  heading2: headingRule(2),
  heading3: headingRule(3),
  heading4: headingRule(4),
  heading5: headingRule(5),
  heading6: headingRule(6),
  link: (node, children, _parents, styles, onLinkPress) => {
    const href = String(node.attributes?.href ?? '');
    const linkProps =
      Platform.OS === 'web' && !onLinkPress
        ? { href, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } }
        : {
            onPress: () => {
              if (!href) return;
              if (!onLinkPress || onLinkPress(href)) Linking.openURL(href);
            },
          };
    return React.createElement(
      Text,
      // href/hrefAttrs are React Native Web props, missing from RN's Text types.
      { key: node.key, style: styles.link, accessibilityRole: 'link', ...linkProps } as unknown as React.ComponentProps<typeof Text>,
      children,
    );
  },
};

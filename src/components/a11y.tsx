/**
 * Small accessibility building blocks shared by every screen (WCAG 2.1 AA, LIGH-575).
 *
 * The app uses React Native's `role` / `aria-*` props, which React Native Web
 * turns into the matching HTML (role="heading" + aria-level=1 → <h1>,
 * role="main" → <main>, …). `accessibilityState` is NOT forwarded to the DOM
 * by React Native Web 0.21, so states must use `aria-selected`,
 * `aria-checked`, `aria-disabled`, `aria-expanded`.
 */
import React from 'react';
import { Platform, StyleSheet, Text, TextProps } from 'react-native';

type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

/**
 * A text heading. Renders <h1>…<h6> on the web, a header on iOS/Android.
 * Every screen should have exactly one level-1 heading.
 */
export function Heading({ level, ...props }: TextProps & { level: HeadingLevel }) {
  // `aria-level` is understood by React Native Web but missing from RN's types.
  const levelProps = { 'aria-level': level } as {};
  return <Text role="heading" {...levelProps} {...props} />;
}

/**
 * Hides content visually but keeps it for screen readers (e.g. a heading for
 * a section whose purpose is obvious on screen, or a live status message).
 */
export const visuallyHidden = StyleSheet.create({
  style: {
    position: 'absolute',
    width: 1,
    height: 1,
    margin: -1,
    padding: 0,
    overflow: 'hidden',
    borderWidth: 0,
  },
}).style;

export function VisuallyHidden(props: TextProps) {
  return <Text {...props} style={[visuallyHidden, props.style]} />;
}

/**
 * A polite live region: screen readers announce `message` whenever it
 * changes, without moving focus (WCAG 4.1.3 Status Messages).
 */
export function StatusMessage({ message }: { message: string }) {
  return (
    <VisuallyHidden role="status" aria-live="polite">
      {message}
    </VisuallyHidden>
  );
}

/**
 * Props for a text field: the accessible name, and when the field has an
 * error, `aria-invalid` plus `aria-describedby` pointing at the error text
 * (render the error with `fieldErrorProps(errorId)` so it is announced).
 */
export function fieldA11yProps(
  label: string,
  options: { errorId?: string; invalid?: boolean; required?: boolean; describedBy?: string } = {},
): {} {
  const describedBy = [options.invalid ? options.errorId : undefined, options.describedBy]
    .filter(Boolean)
    .join(' ');
  return {
    accessibilityLabel: label,
    'aria-invalid': options.invalid ? true : undefined,
    'aria-required': options.required ? true : undefined,
    'aria-describedby': describedBy || undefined,
  };
}

/** Props for an error message: an alert that screen readers read out at once. */
export function fieldErrorProps(id?: string): Pick<TextProps, 'role' | 'nativeID'> {
  return { role: 'alert', nativeID: id };
}

/**
 * React Native Web activates role="button" with Enter and Space, but other
 * widgets (checkbox, radio, tab, switch) only with Enter. Spread this on a
 * <Pressable> (TouchableOpacity drops custom onKeyDown handlers on the web)
 * so Space works too, as users of those widgets expect.
 */
export function activateOnSpace(onActivate: () => void): {} {
  if (Platform.OS !== 'web') return {};
  return {
    onKeyDown: (event: { key: string; preventDefault: () => void }) => {
      if (event.key === ' ' || event.key === 'Spacebar') {
        event.preventDefault();
        onActivate();
      }
    },
  };
}

/**
 * State of a toggle button, e.g. a filter chip ("toggle button, pressed").
 * Also sets accessibilityState for iOS/Android.
 */
export function pressedProps(pressed: boolean): {} {
  return { 'aria-pressed': pressed, accessibilityState: { selected: pressed } };
}

/**
 * Accessible name for a <Modal> (React Native Web renders it as
 * role="dialog" aria-modal="true" and forwards these props). Pass either the
 * nativeID of the visible dialog title or a label.
 */
export function dialogProps(name: { labelledBy: string } | { label: string }): {} {
  return 'labelledBy' in name ? { 'aria-labelledby': name.labelledBy } : { 'aria-label': name.label };
}

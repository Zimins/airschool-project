import React, { useRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { theme } from '../styles/theme';

/**
 * Star rating picker that works with a keyboard and a screen reader
 * (WAI-ARIA radio group pattern):
 * - the group is one Tab stop; Left/Down and Right/Up move the selection,
 *   Home/End jump to 1 and 5 stars, Space/Enter select the focused star;
 * - each star is announced as "N stars, radio button, checked/not checked".
 */
interface StarRatingInputProps {
  value: number;
  onChange: (value: number) => void;
  /** nativeID of the visible rating label. */
  labelledBy?: string;
  /** Accessible name when there is no visible label. */
  label?: string;
  /** Set when the rating is missing after a submission attempt. */
  invalid?: boolean;
}

const STARS = [1, 2, 3, 4, 5];

export default function StarRatingInput({ value, onChange, labelledBy, label = 'Rating', invalid }: StarRatingInputProps) {
  const starRefs = useRef<Array<View | null>>([]);

  const select = (star: number, moveFocus: boolean) => {
    onChange(star);
    if (moveFocus) {
      (starRefs.current[star - 1] as unknown as { focus?: () => void } | null)?.focus?.();
    }
  };

  const handleKeyDown = (star: number) => (event: { key: string; preventDefault: () => void }) => {
    const current = value || star;
    let next: number | null = null;
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        next = Math.min(5, current + (value ? 1 : 0));
        break;
      case 'ArrowLeft':
      case 'ArrowDown':
        next = Math.max(1, current - (value ? 1 : 0));
        break;
      case 'Home':
        next = 1;
        break;
      case 'End':
        next = 5;
        break;
      case ' ':
      case 'Spacebar':
        next = star;
        break;
      default:
        return;
    }
    event.preventDefault();
    select(next, true);
  };

  const groupLabelProps = labelledBy ? { 'aria-labelledby': labelledBy } : { accessibilityLabel: label };
  const invalidProps = invalid ? ({ 'aria-invalid': true } as {}) : {};

  return (
    <View role="radiogroup" aria-required {...groupLabelProps} {...invalidProps} style={styles.row}>
      {STARS.map((star) => {
        const checked = star === value;
        // Roving tab stop: only the checked star (or the first one) is in the Tab order.
        const inTabOrder = value ? checked : star === 1;
        const keyProps = Platform.OS === 'web' ? { onKeyDown: handleKeyDown(star) } : {};
        return (
          <Pressable
            key={star}
            ref={(el) => {
              starRefs.current[star - 1] = el;
            }}
            role="radio"
            tabIndex={inTabOrder ? 0 : -1}
            aria-checked={checked}
            accessibilityLabel={`${star} ${star === 1 ? 'star' : 'stars'}`}
            onPress={() => select(star, false)}
            style={({ pressed }) => [styles.starButton, pressed && styles.pressed]}
            {...keyProps}
          >
            <Text aria-hidden style={[styles.star, star <= value && styles.starActive]}>
              {star <= value ? '★' : '☆'}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexGrow: 1,
    maxWidth: 280,
    justifyContent: 'space-between',
  },
  starButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.borderRadius.sm,
  },
  pressed: {
    opacity: 0.7,
  },
  star: {
    fontSize: 30,
    lineHeight: 36,
    // Empty and filled stars both keep 3:1 against white (WCAG 1.4.11).
    color: '#64748b',
  },
  starActive: {
    color: '#d97706',
  },
});

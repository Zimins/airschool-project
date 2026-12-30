import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../styles/theme';
import type { SchoolReviewStats } from '../types/flightSchool';
import { formatRating, reviewCountLabel } from '../utils/schoolRatings';

interface Props {
  stats: SchoolReviewStats | null;
  variant: 'card' | 'hero' | 'overview';
}

export default function SchoolRating({ stats, variant }: Props) {
  const hero = variant === 'hero';
  const overview = variant === 'overview';
  if (!stats || stats.rating === null) {
    return (
      <Text style={hero ? styles.hero : styles.secondary}>
        {stats ? 'No reviews yet' : 'Reviews unavailable'}
      </Text>
    );
  }

  const score = formatRating(stats.rating);
  const stars = Math.round(stats.rating * 2) / 2;
  const count = reviewCountLabel(stats.reviewCount);
  return (
    <View
      style={[styles.rating, overview && styles.overview]}
      role="img"
      accessibilityLabel={`Rated ${score} out of 5, ${count}`}
    >
      <View style={styles.stars} aria-hidden>
        {[1, 2, 3, 4, 5].map(star => (
          <Ionicons
            key={star}
            name={stars >= star ? 'star' : stars >= star - 0.5 ? 'star-half' : 'star-outline'}
            size={variant === 'card' ? 16 : 18}
            color={hero ? '#fcd34d' : overview ? theme.colors.warning : theme.colors.secondary}
          />
        ))}
      </View>
      <Text style={[styles.score, hero && styles.hero, overview && styles.large]} aria-hidden>
        {score}
      </Text>
      <Text style={hero ? styles.hero : styles.secondary} aria-hidden>
        {overview ? count : `(${stats.reviewCount})`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  rating: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs },
  overview: { flexDirection: 'column', marginRight: theme.spacing.xl },
  stars: { flexDirection: 'row' },
  score: { fontSize: theme.fontSize.sm, fontWeight: 'bold', color: theme.colors.text },
  large: { fontSize: theme.fontSize.xxxl },
  hero: { color: '#fcd34d', fontSize: theme.fontSize.lg },
  secondary: { fontSize: theme.fontSize.sm, color: theme.colors.textSecondary },
});

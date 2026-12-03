import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FlightSchool } from '../data/mockData';
import { theme } from '../styles/theme';
import { VisuallyHidden } from './a11y';

interface FlightSchoolCardProps {
  school: FlightSchool;
  onPress: (schoolId: string) => void;
}

const FlightSchoolCard: React.FC<FlightSchoolCardProps> = ({ school, onPress }) => {
  const renderStars = (rating: number) => {
    return Array.from({ length: 5 }).map((_, index) => {
      const starValue = index + 1;
      // Round to the nearest half star so a 4.9 shows (almost) five stars
      // instead of four — Math.floor previously dropped the fractional part.
      const filled = rating >= starValue - 0.5;
      const name = rating >= starValue
        ? 'star'
        : rating >= starValue - 0.5
        ? 'star-half'
        : 'star-outline';
      return (
        <Ionicons
          key={index}
          name={name}
          size={16}
          // Decorative (the rating is also given as text), so the bright amber is fine.
          color={filled ? '#f59e0b' : theme.colors.textSecondary}
        />
      );
    });
  };

  return (
    <TouchableOpacity
      style={styles.card}
      onPress={() => onPress(school.id)}
      activeOpacity={0.95}
      accessibilityRole="button"
    >
      <View style={styles.content}>
        <View style={styles.header}>
          <Text style={styles.name} numberOfLines={1}>{school.name}</Text>
          <View style={styles.locationContainer}>
            <Ionicons name="location" size={14} color={theme.colors.textSecondary} />
            <Text style={styles.location}>{school.location}</Text>
          </View>
        </View>

        <Text style={styles.description} numberOfLines={2}>
          {school.description}
        </Text>

        <View style={styles.statsContainer}>
          <View style={styles.ratingContainer}>
            <View style={styles.stars}>{renderStars(school.rating)}</View>
            <VisuallyHidden>Rated</VisuallyHidden>
            <Text style={styles.ratingText}>{school.rating.toFixed(1)}</Text>
            <VisuallyHidden>out of 5,</VisuallyHidden>
            <Text style={styles.reviewCount}>({school.reviewCount})</Text>
            <VisuallyHidden>{school.reviewCount === 1 ? 'review' : 'reviews'}</VisuallyHidden>
          </View>
          
          <View style={styles.tagsContainer}>
            {school.features.slice(0, 2).map((feature, index) => (
              <View key={index} style={styles.tag}>
                <Text style={styles.tagText}>{feature}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    marginHorizontal: theme.spacing.lg,
    marginBottom: theme.spacing.lg,
    overflow: 'hidden',
    ...theme.shadow.lg,
    ...(Platform.OS === 'web' && {
      transition: 'transform 0.2s, box-shadow 0.2s',
      ':hover': {
        transform: 'translateY(-4px)',
        boxShadow: theme.shadow.xl.shadowOffset.height + 'px ' + theme.shadow.xl.shadowOffset.width + 'px ' + theme.shadow.xl.shadowRadius + 'px rgba(0,0,0,' + theme.shadow.xl.shadowOpacity + ')',
      },
    }),
  },
  content: {
    padding: theme.spacing.lg,
  },
  header: {
    marginBottom: theme.spacing.sm,
  },
  name: {
    fontSize: theme.fontSize.xl,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  locationContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  location: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
  },
  description: {
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
    lineHeight: 22,
    marginBottom: theme.spacing.md,
  },
  statsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  ratingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  stars: {
    flexDirection: 'row',
  },
  ratingText: {
    fontSize: theme.fontSize.sm,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginLeft: theme.spacing.xs,
  },
  reviewCount: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
  },
  tagsContainer: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  tag: {
    backgroundColor: theme.colors.primaryLight + '20',
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xs,
    borderRadius: theme.borderRadius.sm,
  },
  tagText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.primary,
    fontWeight: '500',
  },
});

export default React.memo(FlightSchoolCard);
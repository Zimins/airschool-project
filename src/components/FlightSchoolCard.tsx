import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { FlightSchoolListItem } from '../utils/schoolRatings';
import { theme } from '../styles/theme';
import SchoolRating from './SchoolRating';

interface FlightSchoolCardProps {
  school: FlightSchoolListItem;
  onPress: (schoolId: string) => void;
}

const FlightSchoolCard: React.FC<FlightSchoolCardProps> = ({ school, onPress }) => {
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
          <SchoolRating stats={school.reviewStats} variant="card" />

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
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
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
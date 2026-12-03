import React from 'react';
import { Image, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLinkProps } from '@react-navigation/native';
import { theme } from '../styles/theme';
import { RootStackParamList } from '../navigation/AppNavigator';
import { StudyPost, formatStudyDate, studyPostExcerpt } from '../services/StudyMaterialService';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** Badge and cover-placeholder colors per category (text on tint ≥ 7:1). */
const CATEGORY_STYLES: Record<string, { tint: string; ink: string; icon: IconName }> = {
  'Written Test': { tint: '#e0e7ff', ink: '#3730a3', icon: 'document-text-outline' },
  Language: { tint: '#d1fae5', ink: '#065f46', icon: 'chatbubbles-outline' },
  Navigation: { tint: '#e0f2fe', ink: '#075985', icon: 'compass-outline' },
  Weather: { tint: '#fef3c7', ink: '#92400e', icon: 'cloudy-outline' },
  Aircraft: { tint: '#ffe4e6', ink: '#9f1239', icon: 'airplane-outline' },
  Other: { tint: '#f1f5f9', ink: '#334155', icon: 'book-outline' },
};

export const categoryStyle = (category: string) => CATEGORY_STYLES[category] ?? CATEGORY_STYLES.Other;

/** Cover image, or a category-colored placeholder when the post has none. */
export const StudyCover: React.FC<{ post: Pick<StudyPost, 'cover_image_url' | 'category' | 'title'>; style?: StyleProp<ViewStyle> }> = ({
  post,
  style,
}) => {
  const { tint, ink, icon } = categoryStyle(post.category);
  return (
    <View style={[styles.cover, { backgroundColor: tint }, style]}>
      {post.cover_image_url ? (
        <Image
          source={{ uri: post.cover_image_url }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          accessibilityLabel={`Cover image for ${post.title}`}
        />
      ) : (
        <Ionicons name={icon} size={48} color={ink} accessibilityElementsHidden importantForAccessibility="no" />
      )}
    </View>
  );
};

export const CategoryBadge: React.FC<{ category: string }> = ({ category }) => {
  const { tint, ink } = categoryStyle(category);
  return (
    <View style={[styles.badge, { backgroundColor: tint }]}>
      <Text style={[styles.badgeText, { color: ink }]}>{category}</Text>
    </View>
  );
};

/** One post in the Study Materials list. A real link on web (/study/<slug>). */
const StudyPostCard: React.FC<{ post: StudyPost; style?: StyleProp<ViewStyle> }> = ({ post, style }) => {
  const linkProps = useLinkProps<RootStackParamList>({ screen: 'StudyPost', params: { slug: post.slug } });

  return (
    <Pressable
      {...(linkProps as object)}
      onPress={linkProps.onPress}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed, style]}
      accessibilityLabel={`${post.title}. ${post.category}, ${formatStudyDate(post.created_at)}`}
      testID={`study-post-card-${post.slug}`}
    >
      <StudyCover post={post} />
      <View style={styles.body}>
        <View style={styles.metaRow}>
          <CategoryBadge category={post.category} />
          <Text style={styles.date}>{formatStudyDate(post.created_at)}</Text>
        </View>
        <Text style={styles.title} numberOfLines={2}>
          {post.title}
        </Text>
        <Text style={styles.excerpt} numberOfLines={3}>
          {studyPostExcerpt(post)}
        </Text>
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadow.sm,
  },
  cardPressed: {
    opacity: 0.85,
  },
  cover: {
    width: '100%',
    aspectRatio: 16 / 9,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  body: {
    padding: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
  },
  badge: {
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  badgeText: {
    fontSize: theme.fontSize.xs,
    fontWeight: '600',
  },
  date: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
  },
  title: {
    fontSize: theme.fontSize.lg,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  excerpt: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    lineHeight: 20,
  },
});

export default StudyPostCard;

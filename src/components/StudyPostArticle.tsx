import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Markdown from 'react-native-markdown-display';
import { theme } from '../styles/theme';
import { markdownRules, markdownStyles } from '../styles/markdown';
import { Heading } from './a11y';
import StudyDisclaimer from './StudyDisclaimer';
import { CategoryBadge, StudyCover } from './StudyPostCard';
import { StudyPost, formatStudyDate, studyMarkdownForReaders } from '../services/StudyMaterialService';

export type StudyPostArticleData = Pick<
  StudyPost,
  'title' | 'author' | 'category' | 'content' | 'cover_image_url' | 'created_at'
>;

/**
 * A Study Materials post as readers see it: cover, category and date, title,
 * author, Markdown body and the disclaimer. The admin editor
 * (StudyMaterialsManagementScreen) lays out the same page with editable
 * fields; keep the two in step.
 */
const StudyPostArticle: React.FC<{ post: StudyPostArticleData }> = ({ post }) => (
  <>
    <StudyCover post={post} style={styles.cover} />
    <View style={styles.article}>
      <View style={styles.metaRow}>
        <CategoryBadge category={post.category} />
        <Text style={styles.meta}>{formatStudyDate(post.created_at)}</Text>
      </View>
      <Heading level={1} style={styles.title} testID="study-post-title">
        {post.title}
      </Heading>
      <Text style={styles.author}>By {post.author}</Text>
      <View style={styles.divider} />
      <Markdown style={markdownStyles} rules={markdownRules}>
        {studyMarkdownForReaders(post.content)}
      </Markdown>
      <StudyDisclaimer style={styles.disclaimer} />
    </View>
  </>
);

const styles = StyleSheet.create({
  cover: {
    aspectRatio: 2,
  },
  article: {
    padding: theme.spacing.lg,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.sm,
  },
  meta: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
  },
  title: {
    fontSize: theme.fontSize.xxxl,
    fontWeight: 'bold',
    color: theme.colors.text,
    lineHeight: 40,
    marginBottom: theme.spacing.xs,
  },
  author: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
  },
  divider: {
    height: 1,
    backgroundColor: theme.colors.border,
    marginVertical: theme.spacing.lg,
  },
  disclaimer: {
    marginTop: theme.spacing.xl,
  },
});

export default StudyPostArticle;

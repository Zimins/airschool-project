import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Markdown from 'react-native-markdown-display';
import { theme } from '../styles/theme';
import { markdownStyles } from '../styles/markdown';
import StudyDisclaimer from './StudyDisclaimer';
import { CategoryBadge, StudyCover } from './StudyPostCard';
import { StudyPost, formatStudyDate } from '../services/StudyMaterialService';

export type StudyPostArticleData = Pick<StudyPost, 'title' | 'author' | 'category' | 'content' | 'cover_image_url' | 'created_at'>;

interface StudyPostArticleProps {
  post: StudyPostArticleData;
  /**
   * Rendered inside the admin editor as a live preview: no page heading role
   * or test IDs (the editor has its own), placeholders for empty fields.
   */
  preview?: boolean;
}

/**
 * A Study Materials post as readers see it: cover, category and date, title,
 * author, Markdown body and the disclaimer. Shared by the public post page and
 * the editor's live preview, so the preview is exactly what gets published.
 */
const StudyPostArticle: React.FC<StudyPostArticleProps> = ({ post, preview = false }) => {
  const title = post.title.trim() || (preview ? 'Untitled post' : '');
  const author = post.author.trim() || (preview ? '…' : '');
  const content = post.content.trim() ? post.content : preview ? '_Start writing — the post appears here as you type._' : '';

  return (
    <>
      <StudyCover post={{ ...post, title }} style={styles.cover} />
      <View style={styles.article}>
        <View style={styles.metaRow}>
          <CategoryBadge category={post.category} />
          <Text style={styles.meta}>{formatStudyDate(post.created_at)}</Text>
        </View>
        <Text
          style={[styles.title, preview && !post.title.trim() && styles.placeholder]}
          {...(preview ? {} : { role: 'heading' as const, 'aria-level': 1, testID: 'study-post-title' })}
        >
          {title}
        </Text>
        <Text style={styles.author}>By {author}</Text>
        <View style={styles.divider} />
        <Markdown style={markdownStyles}>{content}</Markdown>
        <StudyDisclaimer style={styles.disclaimer} />
      </View>
    </>
  );
};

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
  placeholder: {
    color: theme.colors.textSecondary,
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

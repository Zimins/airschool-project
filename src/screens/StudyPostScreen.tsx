import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Platform,
  Share,
} from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import Markdown from 'react-native-markdown-display';
import { RootStackParamList } from '../navigation/AppNavigator';
import { theme } from '../styles/theme';
import { markdownStyles } from '../styles/markdown';
import StudyDisclaimer from '../components/StudyDisclaimer';
import { CategoryBadge, StudyCover } from '../components/StudyPostCard';
import {
  StudyMaterialService,
  StudyPost,
  formatStudyDate,
  studyPostPath,
} from '../services/StudyMaterialService';

type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'StudyPost'>;
type StudyPostRouteProp = RouteProp<RootStackParamList, 'StudyPost'>;

const studyMaterialService = new StudyMaterialService();

/** Absolute URL to share for a post: the web page on web, the app link on native. */
const shareUrlFor = (slug: string): string =>
  Platform.OS === 'web' && typeof window !== 'undefined'
    ? `${window.location.origin}${studyPostPath(slug)}`
    : Linking.createURL(studyPostPath(slug).slice(1));

/**
 * A single Study Materials post at /study/<slug>. Fetched on every visit, so
 * an admin's edit shows up on the next load and the URL can be shared.
 */
const StudyPostScreen = () => {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<StudyPostRouteProp>();
  const slug = route.params?.slug ?? '';

  const [post, setPost] = useState<StudyPost | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadPost = useCallback(async () => {
    try {
      setLoading(true);
      setFailed(false);
      setPost(await studyMaterialService.getPostBySlug(slug));
    } catch (error) {
      console.error('Error loading study material:', error);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadPost();
  }, [loadPost]);

  useEffect(() => () => {
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
  }, []);

  // Also sets the browser tab title on web.
  useEffect(() => {
    navigation.setOptions({ title: post ? `${post.title} · Study Materials` : 'Study Materials' });
  }, [navigation, post]);

  const handleBack = () => {
    // Opened from a shared link there is no history to go back to.
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate('StudyBoard');
    }
  };

  const handleShare = async () => {
    if (!post) return;
    const url = shareUrlFor(post.slug);
    try {
      if (Platform.OS !== 'web') {
        await Share.share({ title: post.title, message: `${post.title}\n${url}`, url });
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        window.prompt('Copy this link:', url);
        return;
      }
      setCopied(true);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 2500);
    } catch (error) {
      console.error('Error sharing study material:', error);
      if (Platform.OS === 'web') window.prompt('Copy this link:', url);
    }
  };

  const renderBody = () => {
    if (loading) {
      return <ActivityIndicator size="large" color={theme.colors.primary} style={styles.statusIndicator} />;
    }

    if (failed) {
      return (
        <View style={styles.statusContainer}>
          <Ionicons name="cloud-offline-outline" size={40} color={theme.colors.textSecondary} />
          <Text style={styles.statusText}>We couldn't load this post. Please try again.</Text>
          <TouchableOpacity style={styles.primaryButton} onPress={loadPost} accessibilityRole="button">
            <Text style={styles.primaryButtonText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      );
    }

    if (!post) {
      return (
        <View style={styles.statusContainer}>
          <Ionicons name="document-outline" size={40} color={theme.colors.textSecondary} />
          <Text style={styles.statusText}>This post doesn't exist or has been removed.</Text>
          <TouchableOpacity
            style={styles.primaryButton}
            onPress={() => navigation.navigate('StudyBoard')}
            accessibilityRole="button"
          >
            <Text style={styles.primaryButtonText}>Browse Study Materials</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <>
        <StudyCover post={post} style={styles.cover} />
        <View style={styles.article}>
          <View style={styles.metaRow}>
            <CategoryBadge category={post.category} />
            <Text style={styles.meta}>{formatStudyDate(post.created_at)}</Text>
          </View>
          <Text style={styles.title} role="heading" aria-level={1} testID="study-post-title">
            {post.title}
          </Text>
          <Text style={styles.author}>By {post.author}</Text>
          <View style={styles.divider} />
          <Markdown style={markdownStyles}>{post.content}</Markdown>
          <StudyDisclaimer style={styles.disclaimer} />
        </View>
      </>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={handleBack}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>
          Study Materials
        </Text>
        {post && (
          <TouchableOpacity
            onPress={handleShare}
            style={styles.shareButton}
            accessibilityRole="button"
            accessibilityLabel={Platform.OS === 'web' ? 'Copy link to this post' : 'Share this post'}
            testID="study-share-button"
          >
            <Ionicons name={copied ? 'checkmark' : Platform.OS === 'web' ? 'link-outline' : 'share-outline'} size={18} color={theme.colors.primaryDark} />
            <Text style={styles.shareButtonText} aria-live="polite">
              {copied ? 'Link copied' : Platform.OS === 'web' ? 'Copy link' : 'Share'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        <View style={styles.page}>{renderBody()}</View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.lg,
    paddingTop: Platform.OS === 'ios' ? 50 : 30,
    paddingBottom: theme.spacing.md,
    backgroundColor: theme.colors.surface,
    gap: theme.spacing.sm,
    ...theme.shadow.sm,
  },
  iconButton: {
    padding: theme.spacing.sm,
  },
  headerTitle: {
    flex: 1,
    fontSize: theme.fontSize.xl,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  shareButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  shareButtonText: {
    fontSize: theme.fontSize.sm,
    fontWeight: '600',
    color: theme.colors.primaryDark,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: theme.spacing.md,
    paddingBottom: theme.spacing.xxl,
  },
  page: {
    width: '100%',
    maxWidth: 800,
    alignSelf: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    overflow: 'hidden',
    ...theme.shadow.sm,
  },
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
  statusIndicator: {
    marginVertical: theme.spacing.xxl,
  },
  statusContainer: {
    alignItems: 'center',
    padding: theme.spacing.xxl,
    gap: theme.spacing.md,
  },
  statusText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  primaryButton: {
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.primary,
  },
  primaryButtonText: {
    color: theme.colors.white,
    fontWeight: '600',
  },
});

export default StudyPostScreen;

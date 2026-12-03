import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  FlatList,
  Platform,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { theme } from '../styles/theme';
import { RootStackParamList } from '../navigation/AppNavigator';
import { useAuth } from '../context/AuthContext';
import StudyPostCard from '../components/StudyPostCard';
import StudyDisclaimer from '../components/StudyDisclaimer';
import { STUDY_CATEGORIES, StudyMaterialService, StudyPost } from '../services/StudyMaterialService';
import { Heading, StatusMessage, pressedProps } from '../components/a11y';

// theme.colors.secondary (#f59e0b) is too light behind white text; amber 700 keeps 5:1.
const ACCENT = '#b45309';

type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'StudyBoard'>;

const CATEGORY_FILTERS = ['All', ...STUDY_CATEGORIES] as const;
const CONTENT_MAX_WIDTH = 1200;

const studyMaterialService = new StudyMaterialService();

/**
 * Study Materials: a blog of posts written by admins. Each card links to the
 * post's own page (/study/<slug>). Writing happens in Admin → Study Materials;
 * the "+" button is shown only to admins and RLS rejects everyone else.
 */
const StudyBoardScreen = () => {
  const navigation = useNavigation<NavigationProp>();
  const { state: authState } = useAuth();
  const isAdmin = authState.session?.role === 'admin';
  const { width } = useWindowDimensions();
  const columns = width >= 1100 ? 3 : width >= 700 ? 2 : 1;

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [posts, setPosts] = useState<StudyPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const loadPosts = useCallback(async () => {
    try {
      setLoading(true);
      setFailed(false);
      setPosts(await studyMaterialService.listPosts());
    } catch (error) {
      console.error('Error fetching study materials:', error);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPosts();
  }, [loadPosts]);

  const filteredPosts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return posts.filter((post) => {
      const matchesCategory = selectedCategory === 'All' || post.category === selectedCategory;
      const matchesSearch =
        !query ||
        post.title.toLowerCase().includes(query) ||
        (post.summary ?? '').toLowerCase().includes(query) ||
        post.content.toLowerCase().includes(query);
      return matchesCategory && matchesSearch;
    });
  }, [posts, searchQuery, selectedCategory]);

  const listHeader = (
    <View style={styles.listHeader}>
      <StudyDisclaimer />

      <View style={styles.searchContainer}>
        <Ionicons name="search" size={20} color={theme.colors.textSecondary} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search study materials..."
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholderTextColor={theme.colors.textSecondary}
          accessibilityLabel="Search study materials"
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categories}>
        {CATEGORY_FILTERS.map((category) => {
          const active = selectedCategory === category;
          return (
            <TouchableOpacity
              key={category}
              style={[styles.categoryButton, active && styles.categoryButtonActive]}
              onPress={() => setSelectedCategory(category)}
              accessibilityRole="button"
              {...pressedProps(active)}
            >
              <Text style={[styles.categoryText, active && styles.categoryTextActive]}>{category}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );

  const renderStatus = () => {
    if (loading) {
      return (
        <View style={styles.statusContainer}>
          <ActivityIndicator size="large" color={ACCENT} accessibilityLabel="Loading study materials" />
          <Text style={styles.statusText}>Loading study materials...</Text>
        </View>
      );
    }
    if (failed) {
      return (
        <View style={styles.statusContainer}>
          <Ionicons name="cloud-offline-outline" size={48} color={theme.colors.textSecondary} />
          <Text style={styles.statusText} role="alert">
            We couldn't load study materials. Please try again.
          </Text>
          <TouchableOpacity style={styles.retryButton} onPress={loadPosts} accessibilityRole="button">
            <Text style={styles.retryButtonText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return (
      <View style={styles.statusContainer}>
        <Ionicons name="book-outline" size={48} color={theme.colors.textSecondary} />
        <Text style={styles.statusText}>No study materials found</Text>
      </View>
    );
  };

  return (
    <View role="main" style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Home'))}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
        </TouchableOpacity>
        <Heading level={1} style={styles.headerTitle}>
          Study Materials
        </Heading>
        <TouchableOpacity
          style={styles.communityButton}
          onPress={() => navigation.navigate('CommunityBoard')}
          accessibilityRole="button"
        >
          <Text style={styles.communityText}>Community</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        key={`columns-${columns}`}
        data={loading || failed ? [] : filteredPosts}
        numColumns={columns}
        renderItem={({ item }) => (
          <View style={[styles.cell, { width: `${100 / columns}%` }]}>
            <StudyPostCard post={item} />
          </View>
        )}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={renderStatus()}
        style={styles.list}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      />

      <StatusMessage
        message={
          loading || failed
            ? ''
            : `${filteredPosts.length} ${filteredPosts.length === 1 ? 'post' : 'posts'} found`
        }
      />

      {isAdmin && (
        <TouchableOpacity
          style={styles.fab}
          onPress={() => navigation.navigate('Admin', { initialMenu: 'materials' })}
          accessibilityRole="button"
          accessibilityLabel="Write a study material post"
          testID="study-new-post-button"
        >
          <Ionicons name="add" size={24} color="white" />
        </TouchableOpacity>
      )}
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
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.lg,
    paddingTop: Platform.OS === 'ios' ? 50 : 30,
    paddingBottom: theme.spacing.md,
    backgroundColor: theme.colors.surface,
    ...theme.shadow.sm,
  },
  backButton: {
    padding: theme.spacing.sm,
  },
  headerTitle: {
    fontSize: theme.fontSize.xl,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  communityButton: {
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    // Light tint so the indigo label keeps 4.5:1 contrast.
    backgroundColor: '#eef2ff',
    borderRadius: theme.borderRadius.md,
  },
  communityText: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.sm,
    fontWeight: '600',
  },
  list: {
    flex: 1,
  },
  listContent: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: theme.spacing.md - theme.spacing.sm / 2,
    paddingBottom: theme.spacing.xxl * 2,
  },
  listHeader: {
    paddingHorizontal: theme.spacing.sm / 2,
    paddingTop: theme.spacing.md,
    gap: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: theme.spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: theme.fontSize.base,
    color: theme.colors.text,
  },
  categories: {
    gap: theme.spacing.sm,
  },
  categoryButton: {
    paddingHorizontal: theme.spacing.lg,
    height: 40,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  categoryButtonActive: {
    backgroundColor: ACCENT,
    borderColor: ACCENT,
  },
  categoryText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.text,
    fontWeight: '500',
  },
  categoryTextActive: {
    color: 'white',
  },
  cell: {
    padding: theme.spacing.sm / 2,
    marginBottom: theme.spacing.sm,
  },
  statusContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: theme.spacing.xxl,
    gap: theme.spacing.md,
  },
  statusText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  retryButton: {
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.primary,
  },
  retryButtonText: {
    color: theme.colors.white,
    fontWeight: '600',
  },
  fab: {
    position: 'absolute',
    bottom: theme.spacing.xl,
    right: theme.spacing.xl,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: ACCENT,
    justifyContent: 'center',
    alignItems: 'center',
    ...theme.shadow.lg,
  },
});

export default StudyBoardScreen;

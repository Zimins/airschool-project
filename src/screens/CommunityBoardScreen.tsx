import React, { useState, useEffect, useCallback } from 'react';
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
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { supabase } from '../lib/supabase';
import { theme } from '../styles/theme';
import { RootStackParamList } from '../navigation/AppNavigator';
import ContentDetailModal from '../components/ContentDetailModal';
import { stripMarkdown } from '../utils/markdown';
import { useAuth } from '../context/AuthContext';
import CreatePostModal, { NewPostData } from '../components/CreatePostModal';
import LoginRequiredModal from '../components/LoginRequiredModal';
import { Heading, StatusMessage, VisuallyHidden, fieldA11yProps, pressedProps } from '../components/a11y';

type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'CommunityBoard'>;

interface Post {
  id: string;
  title: string;
  author_name: string;
  category: string;
  content: string;
  created_at: string;
  likes: number;
  views: number;
}

interface PostWithComments extends Post {
  comments: number;
}

const CommunityBoardScreen = () => {
  const navigation = useNavigation<NavigationProp>();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [posts, setPosts] = useState<PostWithComments[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPost, setSelectedPost] = useState<PostWithComments | null>(null);
  const [createVisible, setCreateVisible] = useState(false);
  const [loginPromptVisible, setLoginPromptVisible] = useState(false);
  const { state: authState } = useAuth();

  // Initialize Supabase client

  const categories = ['All', 'Experience', 'Tips', 'Question', 'Discussion'];

  // Fetch community posts from Supabase
  const fetchPosts = useCallback(async () => {
    try {
      setLoading(true);

      // Fetch posts
      const { data: postsData, error: postsError } = await supabase
        .from('community_posts')
        .select('*')
        .order('created_at', { ascending: false });

      if (postsError) throw postsError;

      // Fetch comment counts for each post
      const postsWithComments: PostWithComments[] = await Promise.all(
        (postsData || []).map(async (post) => {
          const { count } = await supabase
            .from('community_comments')
            .select('*', { count: 'exact', head: true })
            .eq('post_id', post.id);

          return {
            ...post,
            comments: count || 0,
          };
        })
      );

      setPosts(postsWithComments);
    } catch (error) {
      console.error('Error fetching community posts:', error);
      setPosts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPosts();
  }, [fetchPosts]);

  const handleFabPress = () => {
    if (!authState.isAuthenticated) {
      setLoginPromptVisible(true);
      return;
    }
    setCreateVisible(true);
  };

  const handleCreatePost = async (data: NewPostData) => {
    const user = authState.user;
    if (!user) {
      throw new Error('Not authenticated');
    }
    const authorName = user.nickname?.trim() || user.email.split('@')[0];
    const { error } = await supabase.from('community_posts').insert({
      title: data.title,
      category: data.category,
      content: data.content,
      author_id: user.id,
      author_name: authorName,
    });
    if (error) throw error;

    // Make sure the new post is actually visible in the list.
    setSelectedCategory('All');
    setSearchQuery('');
    await fetchPosts();
  };

  const filteredPosts = posts.filter(post => {
    const matchesSearch = post.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                         post.content.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = selectedCategory === 'All' || post.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const renderPost = ({ item }: { item: PostWithComments }) => (
    <TouchableOpacity
      style={styles.postCard}
      onPress={() => setSelectedPost(item)}
      accessibilityRole="button"
    >
      <View style={styles.postHeader}>
        <Text style={styles.postCategory}>{item.category}</Text>
        <Text style={styles.postDate}>
          {new Date(item.created_at).toLocaleDateString()}
        </Text>
      </View>
      <Text style={styles.postTitle}>{item.title}</Text>
      <Text style={styles.postContent} numberOfLines={2}>{stripMarkdown(item.content)}</Text>
      <View style={styles.postFooter}>
        <Text style={styles.postAuthor}>by {item.author_name}</Text>
        <View style={styles.postStats}>
          <View style={styles.statItem}>
            <Ionicons name="heart-outline" size={16} color={theme.colors.textSecondary} />
            <Text style={styles.statText}>{item.likes}</Text>
            <VisuallyHidden> likes</VisuallyHidden>
          </View>
          <View style={styles.statItem}>
            <Ionicons name="chatbubble-outline" size={16} color={theme.colors.textSecondary} />
            <Text style={styles.statText}>{item.comments}</Text>
            <VisuallyHidden> comments</VisuallyHidden>
          </View>
          <View style={styles.statItem}>
            <Ionicons name="eye-outline" size={16} color={theme.colors.textSecondary} />
            <Text style={styles.statText}>{item.views}</Text>
            <VisuallyHidden> views</VisuallyHidden>
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );

  return (
    <View role="main" style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
        </TouchableOpacity>
        <Heading level={1} style={styles.headerTitle}>Community Board</Heading>
        <TouchableOpacity
          style={styles.studyBoardButton}
          onPress={() => navigation.navigate('StudyBoard')}
          accessibilityRole="button"
        >
          <Text style={styles.studyBoardText}>Study Board</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.searchContainer}>
        <Ionicons name="search" size={20} color={theme.colors.textSecondary} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search posts..."
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholderTextColor={theme.colors.textSecondary}
          {...fieldA11yProps('Search posts')}
        />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.categoriesContainer}
        contentContainerStyle={{ paddingTop: theme.spacing.xs, paddingBottom: 0 }}
      >
        {categories.map((category) => (
          <TouchableOpacity
            key={category}
            style={[
              styles.categoryButton,
              selectedCategory === category && styles.categoryButtonActive,
            ]}
            onPress={() => setSelectedCategory(category)}
            accessibilityRole="button"
            {...pressedProps(selectedCategory === category)}
          >
            <Text
              style={[
                styles.categoryText,
                selectedCategory === category && styles.categoryTextActive,
              ]}
            >
              {category}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.colors.primary} accessibilityLabel="Loading posts" />
          <Text style={styles.loadingText}>Loading posts...</Text>
        </View>
      ) : filteredPosts.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Ionicons name="chatbubbles-outline" size={64} color={theme.colors.textSecondary} />
          <Text style={styles.emptyText}>No posts found</Text>
        </View>
      ) : (
        <FlatList
          data={filteredPosts}
          renderItem={renderPost}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.postsList}
          showsVerticalScrollIndicator={false}
        />
      )}

      <StatusMessage
        message={loading ? '' : `${filteredPosts.length} ${filteredPosts.length === 1 ? 'post' : 'posts'} found`}
      />

      <TouchableOpacity
        style={styles.fab}
        onPress={handleFabPress}
        accessibilityRole="button"
        accessibilityLabel="Write a new post"
      >
        <Ionicons name="add" size={24} color="white" />
      </TouchableOpacity>

      <CreatePostModal
        visible={createVisible}
        onClose={() => setCreateVisible(false)}
        onSubmit={handleCreatePost}
      />

      <LoginRequiredModal
        visible={loginPromptVisible}
        action="write a post"
        onClose={() => setLoginPromptVisible(false)}
        onLogin={() => {
          setLoginPromptVisible(false);
          navigation.navigate('Login');
        }}
      />

      {selectedPost && (
        <ContentDetailModal
          visible={true}
          onClose={() => setSelectedPost(null)}
          title={selectedPost.title}
          category={selectedPost.category}
          author={selectedPost.author_name}
          date={new Date(selectedPost.created_at).toLocaleDateString()}
          content={selectedPost.content}
          reportTarget={{ type: 'community_post', id: selectedPost.id }}
        />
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
  studyBoardButton: {
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    // Light tint so the indigo label keeps 4.5:1 contrast.
    backgroundColor: '#eef2ff',
    borderRadius: theme.borderRadius.md,
  },
  studyBoardText: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.sm,
    fontWeight: '600',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    margin: theme.spacing.lg,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    gap: theme.spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: theme.fontSize.base,
    color: theme.colors.text,
  },
  categoriesContainer: {
    paddingHorizontal: theme.spacing.lg,
    maxHeight: 60,
    marginBottom: theme.spacing.md,
  },
  categoryButton: {
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
    marginRight: theme.spacing.sm,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    flexGrow: 0,
    flexShrink: 0,
  },
  categoryButtonActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  categoryText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.text,
    fontWeight: '500',
  },
  categoryTextActive: {
    color: 'white',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: theme.spacing.xl * 2,
  },
  loadingText: {
    marginTop: theme.spacing.md,
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: theme.spacing.xl * 2,
  },
  emptyText: {
    marginTop: theme.spacing.md,
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
  },
  postsList: {
    paddingHorizontal: theme.spacing.lg,
    paddingBottom: theme.spacing.lg,
    paddingTop: 0,
  },
  postCard: {
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.lg,
    borderRadius: theme.borderRadius.md,
    marginBottom: theme.spacing.md,
    ...theme.shadow.sm,
  },
  postHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.sm,
  },
  postCategory: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.primary,
    fontWeight: '600',
  },
  postDate: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
  },
  postTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
  },
  postContent: {
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
    lineHeight: 22,
    marginBottom: theme.spacing.md,
  },
  postFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  postAuthor: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
  },
  postStats: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  statItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  statText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
  },
  fab: {
    position: 'absolute',
    bottom: theme.spacing.xl,
    right: theme.spacing.xl,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    ...theme.shadow.lg,
  },
});

export default CommunityBoardScreen;
import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  Platform,
  Modal,
  Image,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { theme } from '../../styles/theme';
import { RootStackParamList } from '../../navigation/AppNavigator';
import { confirmDelete, deleteAccessibilityLabel } from '../../utils/confirmDelete';
import { useAuth } from '../../context/AuthContext';
import UploadRightsCheckbox from '../../components/UploadRightsCheckbox';
import StudyPostArticle, { StudyPostArticleData } from '../../components/StudyPostArticle';
import { CategoryBadge, StudyCover } from '../../components/StudyPostCard';
import { requestMediaLibraryPermission } from '../../services/ImageUploadService';
import {
  STUDY_CATEGORIES,
  STUDY_POST_LIMITS,
  StudyMaterialService,
  StudyPost,
  StudyPostDraft,
  formatStudyDate,
  slugifyStudyTitle,
  studyImagePathFromUrl,
  studyPostPath,
  validateStudyPostDraft,
} from '../../services/StudyMaterialService';

interface StudyMaterialsManagementScreenProps {
  onBack: () => void;
}

const emptyDraft = (author = ''): StudyPostDraft => ({
  title: '',
  slug: '',
  author,
  category: STUDY_CATEGORIES[0],
  summary: '',
  content: '',
  cover_image_url: null,
});

const toDraft = (post: StudyPost): StudyPostDraft => ({
  title: post.title,
  slug: post.slug,
  author: post.author,
  category: post.category,
  summary: post.summary ?? '',
  content: post.content,
  cover_image_url: post.cover_image_url,
});

// Alert.alert buttons do nothing on react-native-web, so the web build uses
// the browser dialogs (same approach as utils/confirmDelete).
const notify = (title: string, message: string) => {
  if (Platform.OS === 'web') {
    window.alert(message);
  } else {
    Alert.alert(title, message);
  }
};

/**
 * Admin → Study Materials: write, edit and delete the Study Materials blog
 * posts. Publishing is immediate (the public pages read the same rows). The
 * upload-rights confirmation must be checked before an image can be uploaded
 * or the post saved. Write access is enforced by RLS (is_admin()), not here.
 */
const StudyMaterialsManagementScreen: React.FC<StudyMaterialsManagementScreenProps> = ({ onBack }) => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { state: authState } = useAuth();
  const [service] = useState(() => new StudyMaterialService());

  const [posts, setPosts] = useState<StudyPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<StudyPost | null>(null);
  const [draft, setDraft] = useState<StudyPostDraft>(emptyDraft());
  const [slugTouched, setSlugTouched] = useState(false);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  // Images uploaded while this form was open; removed again if never saved.
  const uploadedThisSession = useRef<string[]>([]);

  useEffect(() => {
    loadPosts();
  }, []);

  const loadPosts = async () => {
    try {
      setLoading(true);
      setPosts(await service.listPosts());
    } catch (error) {
      console.error('Error fetching study materials:', error);
      notify('Error', 'Failed to load study materials');
    } finally {
      setLoading(false);
    }
  };

  const openForm = (post: StudyPost | null) => {
    setEditing(post);
    setDraft(post ? toDraft(post) : emptyDraft(authState.session?.nickname ?? ''));
    setSlugTouched(Boolean(post));
    // Confirm the rights again every time something is published.
    setRightsConfirmed(false);
    uploadedThisSession.current = [];
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditing(null);
    setDraft(emptyDraft());
    uploadedThisSession.current = [];
  };

  const deleteImages = (urls: (string | null | undefined)[]) => {
    for (const url of urls) {
      if (url && studyImagePathFromUrl(url)) service.deleteCoverImage(url);
    }
  };

  const handleCancel = () => {
    // Nothing was saved, so drop the images uploaded for this draft.
    deleteImages(uploadedThisSession.current);
    closeForm();
  };

  const updateDraft = (changes: Partial<StudyPostDraft>) => setDraft((prev) => ({ ...prev, ...changes }));

  const handleTitleChange = (title: string) => {
    updateDraft(slugTouched ? { title } : { title, slug: title.trim() ? slugifyStudyTitle(title) : '' });
  };

  const handlePickCover = async () => {
    if (!rightsConfirmed) return;
    try {
      if (!(await requestMediaLibraryPermission())) {
        notify('Permission needed', 'Allow access to your photos to upload a cover image.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
      if (result.canceled || !result.assets?.[0]) return;

      setUploading(true);
      const url = await service.uploadCoverImage(result.assets[0]);
      uploadedThisSession.current.push(url);
      updateDraft({ cover_image_url: url });
    } catch (error: any) {
      console.error('Error uploading cover image:', error);
      notify('Error', error?.message || 'Failed to upload the image.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async () => {
    if (!rightsConfirmed) return;
    // An emptied URL field keeps the post's current URL instead of re-deriving it.
    const result = validateStudyPostDraft(editing && !draft.slug.trim() ? { ...draft, slug: editing.slug } : draft);
    if (!result.ok) {
      notify('Error', result.error);
      return;
    }

    try {
      setSaving(true);
      const saved = await service.savePost(editing?.id ?? null, result.draft);

      // Clean up images this post no longer uses.
      deleteImages([
        editing?.cover_image_url !== saved.cover_image_url ? editing?.cover_image_url : null,
        ...uploadedThisSession.current.filter((url) => url !== saved.cover_image_url),
      ]);

      notify(
        'Published',
        `"${saved.title}" is ${editing ? 'updated' : 'published'} at ${studyPostPath(saved.slug)}.`,
      );
      closeForm();
      loadPosts();
    } catch (error: any) {
      console.error('Error saving study material:', error);
      notify('Error', error?.message || 'Failed to save the post.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (post: StudyPost) => {
    confirmDelete(
      post.title,
      async () => {
        try {
          await service.deletePost(post);
          notify('Deleted', 'Study material deleted successfully');
          loadPosts();
        } catch (error: any) {
          console.error('Error deleting study material:', error);
          notify('Error', error?.message || 'Failed to delete study material');
        }
      },
      'Delete Study Material',
    );
  };

  const handleView = (post: StudyPost) => {
    if (Platform.OS === 'web') {
      window.open(studyPostPath(post.slug), '_blank', 'noopener,noreferrer');
    } else {
      navigation.navigate('StudyPost', { slug: post.slug });
    }
  };

  const filteredPosts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return posts.filter((post) => {
      const matchesSearch =
        !query ||
        post.title.toLowerCase().includes(query) ||
        post.author.toLowerCase().includes(query) ||
        post.slug.includes(query) ||
        post.content.toLowerCase().includes(query);
      const matchesCategory = selectedCategory === 'All' || post.category === selectedCategory;
      return matchesSearch && matchesCategory;
    });
  }, [posts, searchQuery, selectedCategory]);

  const busy = saving || uploading;
  const slugPreview = draft.slug.trim()
    ? slugifyStudyTitle(draft.slug)
    : editing
      ? editing.slug
      : draft.title.trim()
        ? slugifyStudyTitle(draft.title)
        : '';

  // Two columns (form | live preview) when there is room, else the preview
  // sits right under the content field. Either way it re-renders as you type;
  // useDeferredValue keeps typing responsive on long posts.
  const { width } = useWindowDimensions();
  const wideEditor = width >= 1100;
  const previewDraft = useDeferredValue(draft);
  const previewPost: StudyPostArticleData = {
    title: previewDraft.title,
    author: previewDraft.author,
    category: previewDraft.category,
    content: previewDraft.content,
    cover_image_url: previewDraft.cover_image_url,
    created_at: editing?.created_at ?? new Date().toISOString(),
  };

  const renderLivePreview = () => (
    <View style={styles.previewPage} testID="study-live-preview">
      <StudyPostArticle post={previewPost} preview />
    </View>
  );

  const renderForm = () => (
    <Modal visible={showForm} animationType="slide" transparent onRequestClose={handleCancel}>
      <View style={styles.formOverlay}>
        <View style={[styles.formModal, wideEditor && styles.formModalWide]}>
          <View style={styles.formHeader}>
            <Text style={styles.formTitle}>{editing ? 'Edit Post' : 'New Post'}</Text>
            <TouchableOpacity onPress={handleCancel} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={28} color={theme.colors.text} />
            </TouchableOpacity>
          </View>
          <View style={[styles.formBody, wideEditor && styles.formBodyWide]}>
            <ScrollView
              style={[styles.formScroll, wideEditor && styles.formScrollWide]}
              contentContainerStyle={styles.formContent}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.formGroup}>
                <Text style={styles.label}>Title *</Text>
                <TextInput
                  style={styles.input}
                  value={draft.title}
                  onChangeText={handleTitleChange}
                  placeholder="e.g. Reading a METAR in 5 minutes"
                  maxLength={STUDY_POST_LIMITS.title}
                  accessibilityLabel="Title"
                  testID="study-form-title"
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.label}>URL</Text>
                <View style={styles.slugRow}>
                  <Text style={styles.slugPrefix}>/study/</Text>
                  <TextInput
                    style={[styles.input, styles.slugInput]}
                    value={draft.slug}
                    onChangeText={(slug) => {
                      setSlugTouched(true);
                      updateDraft({ slug });
                    }}
                    onBlur={() => draft.slug.trim() && updateDraft({ slug: slugifyStudyTitle(draft.slug) })}
                    placeholder="generated-from-the-title"
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={STUDY_POST_LIMITS.slug}
                    accessibilityLabel="URL slug"
                    testID="study-form-slug"
                  />
                </View>
                <Text style={styles.helperText}>
                  {slugPreview ? `Shareable link: ${studyPostPath(slugPreview)}. ` : ''}
                  {editing
                    ? 'Changing it breaks links that were already shared.'
                    : 'Lowercase letters, numbers and hyphens.'}
                </Text>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.label}>Author *</Text>
                <TextInput
                  style={styles.input}
                  value={draft.author}
                  onChangeText={(author) => updateDraft({ author })}
                  placeholder="Author name"
                  maxLength={STUDY_POST_LIMITS.author}
                  accessibilityLabel="Author"
                  testID="study-form-author"
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.label}>Category *</Text>
                <View style={styles.categoryGrid}>
                  {STUDY_CATEGORIES.map((category) => {
                    const active = draft.category === category;
                    return (
                      <TouchableOpacity
                        key={category}
                        style={[styles.categoryButton, active && styles.categoryButtonActive]}
                        onPress={() => updateDraft({ category })}
                        accessibilityRole="radio"
                        aria-checked={active}
                      >
                        <Text style={[styles.categoryButtonText, active && styles.categoryButtonTextActive]}>{category}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.label}>Summary</Text>
                <TextInput
                  style={[styles.input, styles.summaryInput]}
                  value={draft.summary}
                  onChangeText={(summary) => updateDraft({ summary })}
                  placeholder="One or two sentences shown in the list. If empty, the start of the post is used."
                  multiline
                  textAlignVertical="top"
                  maxLength={STUDY_POST_LIMITS.summary}
                  accessibilityLabel="Summary"
                  testID="study-form-summary"
                />
                <Text style={styles.helperText}>
                  {draft.summary.length} / {STUDY_POST_LIMITS.summary} characters
                </Text>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.label}>Cover image</Text>
                {draft.cover_image_url ? (
                  <StudyCover post={{ ...draft, title: draft.title || 'this post' }} style={styles.coverPreview} />
                ) : (
                  <Text style={styles.helperText}>No cover image. The list shows a placeholder for the category.</Text>
                )}
                <View style={styles.coverActions}>
                  <TouchableOpacity
                    style={[styles.secondaryButton, (!rightsConfirmed || busy) && styles.buttonDisabled]}
                    onPress={handlePickCover}
                    disabled={!rightsConfirmed || busy}
                    accessibilityRole="button"
                    testID="study-form-upload-cover"
                  >
                    {uploading ? (
                      <ActivityIndicator size="small" color={theme.colors.text} />
                    ) : (
                      <Ionicons name="image-outline" size={18} color={theme.colors.text} />
                    )}
                    <Text style={styles.secondaryButtonText}>
                      {draft.cover_image_url ? 'Replace image' : 'Upload image'}
                    </Text>
                  </TouchableOpacity>
                  {draft.cover_image_url && (
                    <TouchableOpacity
                      style={[styles.secondaryButton, busy && styles.buttonDisabled]}
                      onPress={() => updateDraft({ cover_image_url: null })}
                      disabled={busy}
                      accessibilityRole="button"
                    >
                      <Ionicons name="trash-outline" size={18} color={theme.colors.error} />
                      <Text style={styles.secondaryButtonText}>Remove</Text>
                    </TouchableOpacity>
                  )}
                </View>
                <Text style={styles.helperText}>JPEG, PNG, WebP or GIF, up to 5 MB. Wide images (16:9) work best.</Text>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.label}>Content *</Text>
                <TextInput
                  style={[styles.input, styles.textArea, wideEditor && styles.textAreaWide]}
                  value={draft.content}
                  onChangeText={(content) => updateDraft({ content })}
                  placeholder="Write the post in Markdown"
                  multiline
                  textAlignVertical="top"
                  accessibilityLabel="Content"
                  testID="study-form-content"
                />
                <Text style={styles.helperText}>
                  Markdown: ## Heading, **bold**, *italic*, - list item, &gt; quote, [link](https://…),
                  ![image](https://…). HTML is not rendered. The disclaimer is added under every post automatically.
                </Text>
                {!wideEditor && (
                  <View style={styles.inlinePreview}>
                    <View style={styles.previewLabelRow}>
                      <Ionicons name="eye-outline" size={16} color={theme.colors.textSecondary} />
                      <Text style={styles.previewLabel}>Live preview</Text>
                    </View>
                    {renderLivePreview()}
                  </View>
                )}
              </View>

              <View style={styles.rightsBox}>
                <UploadRightsCheckbox checked={rightsConfirmed} onChange={setRightsConfirmed} disabled={busy} />
                {!rightsConfirmed && (
                  <Text style={styles.helperText}>Required before you upload an image or publish.</Text>
                )}
              </View>

              <View style={styles.formActions}>
                <TouchableOpacity style={styles.cancelButton} onPress={handleCancel} disabled={saving} accessibilityRole="button">
                  <Text style={styles.cancelButtonText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.submitButton, (!rightsConfirmed || busy) && styles.buttonDisabled]}
                  onPress={handleSubmit}
                  disabled={!rightsConfirmed || busy}
                  accessibilityRole="button"
                  testID="study-form-submit"
                >
                  {saving ? (
                    <ActivityIndicator size="small" color="white" />
                  ) : (
                    <Text style={styles.submitButtonText}>{editing ? 'Update' : 'Publish'}</Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
            {wideEditor && (
              <ScrollView style={styles.previewPane} contentContainerStyle={styles.previewPaneContent}>
                <View style={styles.previewLabelRow}>
                  <Ionicons name="eye-outline" size={16} color={theme.colors.textSecondary} />
                  <Text style={styles.previewLabel}>Live preview</Text>
                  <Text style={styles.previewHint}>Updates as you type — this is how the post will look.</Text>
                </View>
                {renderLivePreview()}
              </ScrollView>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.backButton} accessibilityLabel="Back to dashboard">
          <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>Study Materials</Text>
        <TouchableOpacity
          onPress={() => openForm(null)}
          style={styles.newPostButton}
          accessibilityRole="button"
          testID="study-admin-new-post"
        >
          <Ionicons name="add" size={20} color={theme.colors.white} />
          <Text style={styles.newPostButtonText}>New Post</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.searchSection}>
        <View style={styles.searchBar}>
          <Ionicons name="search" size={20} color={theme.colors.textSecondary} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search posts..."
            value={searchQuery}
            onChangeText={setSearchQuery}
            accessibilityLabel="Search posts"
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.categoryScroll}>
          {['All', ...STUDY_CATEGORIES].map((category) => (
            <TouchableOpacity
              key={category}
              style={[styles.categoryChip, selectedCategory === category && styles.categoryChipActive]}
              onPress={() => setSelectedCategory(category)}
            >
              <Text style={[styles.categoryChipText, selectedCategory === category && styles.categoryChipTextActive]}>
                {category}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {renderForm()}

      <ScrollView style={styles.content}>
        {loading ? (
          <ActivityIndicator size="large" color={theme.colors.primary} style={{ marginTop: 50 }} />
        ) : filteredPosts.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="document-text-outline" size={64} color={theme.colors.textSecondary} />
            <Text style={styles.emptyText}>No study materials found</Text>
            <Text style={styles.emptySubtext}>
              {searchQuery || selectedCategory !== 'All' ? 'Try adjusting your filters' : 'Write your first post'}
            </Text>
          </View>
        ) : (
          filteredPosts.map((post) => (
            <View key={post.id} style={styles.postCard} testID={`study-admin-row-${post.slug}`}>
              <StudyCover post={post} style={styles.thumbnail} />
              <View style={styles.postInfo}>
                <View style={styles.postHeader}>
                  <CategoryBadge category={post.category} />
                  <View style={styles.postActions}>
                    <TouchableOpacity
                      onPress={() => handleView(post)}
                      style={styles.iconButton}
                      accessibilityRole="button"
                      accessibilityLabel={`View ${post.title}`}
                    >
                      <Ionicons name="open-outline" size={20} color={theme.colors.textSecondary} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => openForm(post)}
                      style={styles.iconButton}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${post.title}`}
                    >
                      <Ionicons name="pencil" size={20} color={theme.colors.primary} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => handleDelete(post)}
                      style={styles.iconButton}
                      accessibilityRole="button"
                      accessibilityLabel={deleteAccessibilityLabel(post.title)}
                    >
                      <Ionicons name="trash" size={20} color="#ef4444" />
                    </TouchableOpacity>
                  </View>
                </View>
                <Text style={styles.postTitle} numberOfLines={2}>
                  {post.title}
                </Text>
                <Text style={styles.postMeta} numberOfLines={1}>
                  {studyPostPath(post.slug)} · By {post.author} · {formatStudyDate(post.created_at)}
                </Text>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 20,
    backgroundColor: theme.colors.white,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  backButton: {
    padding: 8,
  },
  title: {
    flex: 1,
    fontSize: 20,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginLeft: 12,
  },
  newPostButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: theme.colors.primaryDark,
  },
  newPostButtonText: {
    color: theme.colors.white,
    fontWeight: '600',
  },
  searchSection: {
    backgroundColor: theme.colors.white,
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 14,
    color: theme.colors.text,
  },
  categoryScroll: {
    flexDirection: 'row',
  },
  categoryChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#f5f5f5',
    marginRight: 8,
  },
  categoryChipActive: {
    backgroundColor: theme.colors.primary,
  },
  categoryChipText: {
    fontSize: 14,
    color: theme.colors.textSecondary,
  },
  categoryChipTextActive: {
    color: theme.colors.white,
    fontWeight: '600',
  },
  content: {
    flex: 1,
    padding: 16,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  emptyText: {
    fontSize: 18,
    fontWeight: '600',
    color: theme.colors.text,
    marginTop: 16,
  },
  emptySubtext: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginTop: 8,
  },
  postCard: {
    flexDirection: 'row',
    backgroundColor: theme.colors.white,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  thumbnail: {
    width: 128,
    borderRadius: 8,
  },
  postInfo: {
    flex: 1,
    gap: 6,
  },
  postHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  postActions: {
    flexDirection: 'row',
    gap: 4,
  },
  iconButton: {
    padding: 8,
  },
  postTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  postMeta: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  // Form
  formOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    zIndex: 1000,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  formModal: {
    backgroundColor: theme.colors.white,
    borderRadius: 12,
    height: '92%',
    width: '100%',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 10,
    ...(Platform.OS === 'web' && {
      maxWidth: 760,
    }),
  },
  formModalWide: {
    maxWidth: 1440,
  },
  formBody: {
    flex: 1,
    minHeight: 0,
  },
  formBodyWide: {
    flexDirection: 'row',
  },
  formScroll: {
    flex: 1,
  },
  formScrollWide: {
    flexGrow: 0,
    flexBasis: 560,
    borderRightWidth: 1,
    borderRightColor: theme.colors.border,
  },
  formContent: {
    padding: 20,
  },
  formHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  formTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  formGroup: {
    marginBottom: 20,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: 8,
  },
  helperText: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 8,
    padding: 12,
    fontSize: 14,
    color: theme.colors.text,
    backgroundColor: theme.colors.white,
  },
  slugRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  slugPrefix: {
    fontSize: 14,
    color: theme.colors.textSecondary,
  },
  slugInput: {
    flex: 1,
  },
  summaryInput: {
    height: 72,
  },
  textArea: {
    height: 260,
    textAlignVertical: 'top',
    lineHeight: 22,
  },
  textAreaWide: {
    height: 420,
  },
  coverPreview: {
    borderRadius: 8,
    maxWidth: 480,
  },
  coverActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  categoryButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#f5f5f5',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  categoryButtonActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  categoryButtonText: {
    fontSize: 14,
    color: theme.colors.text,
  },
  categoryButtonTextActive: {
    color: theme.colors.white,
    fontWeight: '600',
  },
  previewPane: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  previewPaneContent: {
    padding: 24,
  },
  previewLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  previewLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  previewHint: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  previewPage: {
    width: '100%',
    maxWidth: 800,
    alignSelf: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
  },
  inlinePreview: {
    marginTop: 16,
  },
  rightsBox: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceElevated,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginBottom: 20,
  },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.white,
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  formActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
  },
  cancelButton: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: '#f5f5f5',
  },
  cancelButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
  },
  submitButton: {
    minWidth: 110,
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: theme.colors.primaryDark,
  },
  submitButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.white,
  },
});

export default StudyMaterialsManagementScreen;

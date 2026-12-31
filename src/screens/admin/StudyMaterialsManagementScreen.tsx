import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  Image,
  Platform,
  Modal,
  Pressable,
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
import { Heading, activateOnSpace, dialogProps, fieldA11yProps, pressedProps } from '../../components/a11y';
import StudyDisclaimer from '../../components/StudyDisclaimer';
import { CategoryBadge, StudyCover } from '../../components/StudyPostCard';
import { requestMediaLibraryPermission } from '../../services/ImageUploadService';
import type { StudyRichEditorHandle } from '../../components/StudyRichEditor.types';
import {
  STUDY_CATEGORIES,
  STUDY_IMAGE_TYPES,
  STUDY_POST_LIMITS,
  StudyMaterialService,
  StudyPost,
  StudyPostDraft,
  formatStudyDate,
  slugifyStudyTitle,
  studyImageUrlsIn,
  studyPostPath,
  validateStudyPostDraft,
} from '../../services/StudyMaterialService';

// The Notion-style editor (Milkdown) is only needed here, so it loads on
// demand instead of growing the bundle every visitor downloads. The app entry
// does not load @expo/metro-runtime, so install its chunk loader for import().
import '@expo/metro-runtime/async-require';
const StudyRichEditor = React.lazy(() => import('../../components/StudyRichEditor'));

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

const RIGHTS_REQUIRED_MESSAGE =
  'Check "I created this material or have permission to share it." at the bottom first, then add the image again.';

const pickNativeCover = async () => {
  if (!(await requestMediaLibraryPermission())) {
    throw new Error('Allow access to your photos to upload a cover image.');
  }
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
  return result.assets?.[0];
};

/**
 * Admin → Study Materials: write, edit and delete the Study Materials blog
 * posts. The editor is the post itself, Notion style: cover, title, author and
 * the body are edited in place on a page that looks like the published one;
 * URL, category and summary sit in the side panel. Publishing is immediate.
 * The upload-rights confirmation must be checked before any image (cover or
 * in the body) can be uploaded or the post saved. Write access is enforced by
 * RLS (is_admin()), not here.
 */
const StudyMaterialsManagementScreen: React.FC<StudyMaterialsManagementScreenProps> = ({ onBack }) => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { state: authState } = useAuth();
  const [service] = useState(() => new StudyMaterialService());
  const { width } = useWindowDimensions();
  const wideEditor = width >= 1100;

  const [posts, setPosts] = useState<StudyPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<StudyPost | null>(null);
  const [draft, setDraft] = useState<StudyPostDraft>(emptyDraft());
  // What the form opened with, to tell whether closing would lose changes.
  const [initialDraft, setInitialDraft] = useState<StudyPostDraft>(emptyDraft());
  // Remounts the rich editor with the right document each time the form opens.
  const [editorKey, setEditorKey] = useState(0);
  const [titleHeight, setTitleHeight] = useState(44);
  const [slugTouched, setSlugTouched] = useState(false);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const busy = saving || uploading;
  // The editor reads this when an image is added to the body.
  const rightsConfirmedRef = useRef(false);
  rightsConfirmedRef.current = rightsConfirmed;
  // Images uploaded while this form was open; removed again if never used.
  const uploadedThisSession = useRef<string[]>([]);
  const editorRef = useRef<StudyRichEditorHandle>(null);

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
    const start = post ? toDraft(post) : emptyDraft(authState.session?.nickname ?? '');
    setDraft(start);
    setInitialDraft(start);
    setSlugTouched(Boolean(post));
    // Confirm the rights again every time something is published.
    setRightsConfirmed(false);
    uploadedThisSession.current = [];
    setEditorKey((key) => key + 1);
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setUploading(false);
    setEditing(null);
    setDraft(emptyDraft());
    uploadedThisSession.current = [];
  };

  const isDirty = () => {
    const current = { ...draft, content: editorRef.current?.getMarkdown() ?? draft.content };
    return (Object.keys(current) as (keyof StudyPostDraft)[]).some((key) => current[key] !== initialDraft[key]);
  };

  /** Cancel / close: confirm first when there is something to lose. */
  const requestClose = () => {
    if (saving) return;
    if (!isDirty()) {
      handleCancel();
      return;
    }
    const message = 'Discard this post? Your changes will be lost.';
    if (Platform.OS === 'web') {
      if (window.confirm(message)) handleCancel();
      return;
    }
    Alert.alert('Discard changes?', message, [
      { text: 'Keep Editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: handleCancel },
    ]);
  };

  /**
   * The modal's Escape / back handler. Escape inside the editor closes the
   * editor's own menus (the "/" menu, the link box), not the whole form.
   */
  const handleRequestClose = () => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const active = document.activeElement as HTMLElement | null;
      if (active?.closest?.('.study-rich-editor')) return;
    }
    requestClose();
  };

  const handleCancel = () => {
    // Nothing was saved, so drop the images uploaded for this draft.
    service.deleteUnusedImages(uploadedThisSession.current);
    closeForm();
  };

  const updateDraft = (changes: Partial<StudyPostDraft>) => setDraft((prev) => ({ ...prev, ...changes }));

  const handleTitleChange = (title: string) => {
    updateDraft(slugTouched ? { title } : { title, slug: title.trim() ? slugifyStudyTitle(title) : '' });
  };

  const handlePickCover = () => {
    if (!rightsConfirmed || busy) return;
    // Each open form owns a different upload list. A late result must never
    // change the next draft or clear its busy state.
    const session = uploadedThisSession.current;
    const isCurrent = () => uploadedThisSession.current === session;

    const upload = async (file?: File) => {
      if (!isCurrent() || !rightsConfirmedRef.current) return;
      setUploading(true);
      try {
        const image = file ?? (await pickNativeCover());
        if (!image || !isCurrent()) return;
        const url = await service.uploadCoverImage(image);
        if (!isCurrent()) {
          void service.deleteUnusedImages([url]);
          return;
        }
        session.push(url);
        // Keep the previous cover until the public URL can actually be displayed.
        // RN Web resolves with void on success, native can return a boolean.
        const loaded = await Image.prefetch(url).catch(() => false);
        if (loaded === false) {
          throw new Error('The uploaded image could not be previewed. Check the file and try again.');
        }
        if (isCurrent()) updateDraft({ cover_image_url: url });
      } catch (error: any) {
        if (isCurrent()) notify('Cover image', `Could not set the cover. ${error?.message || 'Please try again.'}`);
      } finally {
        if (isCurrent()) setUploading(false);
      }
    };

    if (Platform.OS === 'web') {
      // Take the File immediately on selection. Expo's web picker first reads
      // and decodes a data URL, leaving time to publish without the new cover.
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = STUDY_IMAGE_TYPES.join(',');
      input.onchange = () => {
        const file = input.files?.[0];
        if (file) void upload(file);
      };
      input.click();
    } else {
      void upload();
    }
  };

  /** Images added inside the body (drag & drop, paste, "/" → Image). */
  const handleBodyImageUpload = async (file: File): Promise<string> => {
    if (!rightsConfirmedRef.current) {
      notify('Confirm your rights', RIGHTS_REQUIRED_MESSAGE);
      throw new Error(RIGHTS_REQUIRED_MESSAGE);
    }
    try {
      const url = await service.uploadBodyImage(file);
      uploadedThisSession.current.push(url);
      return url;
    } catch (error: any) {
      notify('Error', error?.message || 'Failed to upload the image.');
      throw error;
    }
  };

  const handleSubmit = async () => {
    if (!rightsConfirmed || busy) return;
    // Read the body from the editor itself: its change events are debounced.
    const content = editorRef.current?.getMarkdown() ?? draft.content;
    // An emptied URL field keeps the post's current URL instead of re-deriving it.
    const result = validateStudyPostDraft({
      ...draft,
      content,
      slug: editing && !draft.slug.trim() ? editing.slug : draft.slug,
    });
    if (!result.ok) {
      notify('Error', result.error);
      return;
    }

    try {
      setSaving(true);
      const saved = await service.savePost(editing?.id ?? null, result.draft);

      // Clean up images this post no longer uses (replaced cover, images
      // removed from the body, uploads that never made it in).
      const retained = new Set([saved.cover_image_url, ...studyImageUrlsIn(saved.content)]);
      const candidates = [
        editing?.cover_image_url,
        ...(editing ? studyImageUrlsIn(editing.content) : []),
        ...uploadedThisSession.current,
      ];
      void service.deleteUnusedImages(candidates.filter((url) => url && !retained.has(url)));

      notify('Published', `"${saved.title}" is ${editing ? 'updated' : 'published'} at ${studyPostPath(saved.slug)}.`);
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

  const slugPreview = draft.slug.trim()
    ? slugifyStudyTitle(draft.slug)
    : editing
      ? editing.slug
      : draft.title.trim()
        ? slugifyStudyTitle(draft.title)
        : '';

  /** The post as it will be published, edited in place. */
  const renderPage = () => (
    <View style={styles.page}>
      <View>
        <StudyCover post={{ ...draft, title: draft.title || 'this post' }} style={styles.pageCover} />
        <View style={styles.coverActions}>
          <TouchableOpacity
            style={[styles.coverButton, (!rightsConfirmed || busy) && styles.buttonDisabled]}
            onPress={handlePickCover}
            disabled={!rightsConfirmed || busy}
            aria-disabled={!rightsConfirmed || busy}
            accessibilityRole="button"
            accessibilityHint={rightsConfirmed ? undefined : 'Confirm your rights at the bottom first'}
            testID="study-form-upload-cover"
          >
            {uploading ? (
              <ActivityIndicator size="small" color={theme.colors.text} accessibilityLabel="Uploading" />
            ) : (
              <Ionicons name="image-outline" size={16} color={theme.colors.text} />
            )}
            <Text style={styles.coverButtonText}>{draft.cover_image_url ? 'Change cover' : 'Add cover'}</Text>
          </TouchableOpacity>
          {draft.cover_image_url && (
            <TouchableOpacity
              style={[styles.coverButton, busy && styles.buttonDisabled]}
              onPress={() => updateDraft({ cover_image_url: null })}
              disabled={busy}
              aria-disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Remove cover"
            >
              <Ionicons name="trash-outline" size={16} color={theme.colors.error} />
              <Text style={styles.coverButtonText}>Remove</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View style={[styles.article, wideEditor && styles.articleWide]}>
        <View style={styles.metaRow}>
          <CategoryBadge category={draft.category} />
          <Text style={styles.meta}>{formatStudyDate(editing?.created_at ?? new Date().toISOString())}</Text>
        </View>
        <TextInput
          style={[styles.titleInput, { height: Math.max(44, titleHeight) }]}
          value={draft.title}
          onChangeText={handleTitleChange}
          onContentSizeChange={(e) => setTitleHeight(e.nativeEvent.contentSize.height)}
          placeholder="Untitled"
          // Large text: 3:1 is enough for the placeholder (WCAG 1.4.3).
          placeholderTextColor="#7c8aa0"
          multiline
          maxLength={STUDY_POST_LIMITS.title}
          accessibilityLabel="Post title"
          testID="study-form-title"
        />
        <View style={styles.authorRow}>
          <Text style={styles.authorLabel}>By</Text>
          <TextInput
            style={styles.authorInput}
            value={draft.author}
            onChangeText={(author) => updateDraft({ author })}
            placeholder="Author name"
            placeholderTextColor="#64748b"
            maxLength={STUDY_POST_LIMITS.author}
            accessibilityLabel="Author name"
            testID="study-form-author"
          />
        </View>
        <View style={styles.divider} />
        <Suspense
          fallback={
            <ActivityIndicator color={theme.colors.primary} style={styles.editorLoading} accessibilityLabel="Loading editor" />
          }
        >
          <StudyRichEditor
            key={editorKey}
            ref={editorRef}
            initialMarkdown={editing?.content ?? ''}
            onChange={(content) => updateDraft({ content })}
            onUploadImage={handleBodyImageUpload}
            testID="study-form-content"
          />
        </Suspense>
        <StudyDisclaimer style={styles.disclaimer} />
      </View>
    </View>
  );

  /** URL, category and summary: things readers see outside the post body. */
  const renderSettings = () => (
    <View style={[styles.settings, wideEditor && styles.settingsWide]}>
      <Heading level={3} style={styles.settingsTitle}>
        Post settings
      </Heading>

      <View style={styles.formGroup}>
        <Text style={styles.label} nativeID="study-form-category-label">
          Category
        </Text>
        <View style={styles.categoryGrid} role="radiogroup" aria-labelledby="study-form-category-label">
          {STUDY_CATEGORIES.map((category) => {
            const active = draft.category === category;
            const select = () => updateDraft({ category });
            return (
              <Pressable
                key={category}
                style={({ pressed }) => [
                  styles.categoryButton,
                  active && styles.categoryButtonActive,
                  pressed && styles.pressed,
                ]}
                onPress={select}
                role="radio"
                aria-checked={active}
                {...activateOnSpace(select)}
              >
                <Text style={[styles.categoryButtonText, active && styles.categoryButtonTextActive]}>{category}</Text>
              </Pressable>
            );
          })}
        </View>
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
            placeholder="from-the-title"
            placeholderTextColor={theme.colors.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={STUDY_POST_LIMITS.slug}
            {...fieldA11yProps('URL', { describedBy: 'study-form-slug-help' })}
            testID="study-form-slug"
          />
        </View>
        <Text style={styles.helperText} nativeID="study-form-slug-help">
          {slugPreview ? `Shareable link: ${studyPostPath(slugPreview)}. ` : ''}
          {editing ? 'Changing it breaks links that were already shared.' : 'Follows the title until you edit it.'}
        </Text>
      </View>

      <View style={styles.formGroup}>
        <Text style={styles.label}>Summary</Text>
        <TextInput
          style={[styles.input, styles.summaryInput]}
          value={draft.summary}
          onChangeText={(summary) => updateDraft({ summary })}
          placeholder="One or two sentences for the list. If empty, the start of the post is used."
          placeholderTextColor={theme.colors.textSecondary}
          multiline
          textAlignVertical="top"
          maxLength={STUDY_POST_LIMITS.summary}
          {...fieldA11yProps('Summary', { describedBy: 'study-form-summary-count' })}
          testID="study-form-summary"
        />
        <Text style={styles.helperText} nativeID="study-form-summary-count">
          {draft.summary.length} / {STUDY_POST_LIMITS.summary} characters
        </Text>
      </View>

      <View style={styles.tips}>
        <Heading level={3} style={styles.tipsTitle}>
          Writing tips
        </Heading>
        <Text style={styles.tipsText}>Type / for headings, lists, quotes, code, dividers and images.</Text>
        <Text style={styles.tipsText}>Select text to make it bold, italic or a link.</Text>
        <Text style={styles.tipsText}>Drag the handle left of a block to move it.</Text>
      </View>
    </View>
  );

  const renderForm = () => (
    <Modal
      visible={showForm}
      animationType="slide"
      transparent
      onRequestClose={handleRequestClose}
      {...dialogProps({ labelledBy: 'study-form-dialog-title' })}
    >
      <View style={styles.formOverlay}>
        <View style={[styles.formModal, wideEditor && styles.formModalWide]}>
          <View style={styles.formHeader}>
            <Heading level={2} style={styles.formTitle} nativeID="study-form-dialog-title">
              {editing ? 'Edit Post' : 'New Post'}
            </Heading>
            <TouchableOpacity onPress={requestClose} disabled={saving} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={28} color={theme.colors.text} />
            </TouchableOpacity>
          </View>

          {wideEditor ? (
            <View style={styles.formBodyWide}>
              <ScrollView style={styles.canvas} contentContainerStyle={styles.canvasContent}>
                {renderPage()}
              </ScrollView>
              <ScrollView style={styles.settingsPane}>{renderSettings()}</ScrollView>
            </View>
          ) : (
            <ScrollView style={styles.canvas} contentContainerStyle={styles.canvasContent}>
              {renderPage()}
              {renderSettings()}
            </ScrollView>
          )}

          <View style={styles.formFooter}>
            <View style={styles.footerRights}>
              <UploadRightsCheckbox checked={rightsConfirmed} onChange={setRightsConfirmed} disabled={busy} />
              {!rightsConfirmed && (
                <Text style={styles.helperText} nativeID="study-form-rights-help">
                  Required before you upload an image or publish.
                </Text>
              )}
            </View>
            <View style={styles.formActions}>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={requestClose}
                disabled={saving}
                accessibilityRole="button"
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.submitButton, (!rightsConfirmed || busy) && styles.buttonDisabled]}
                onPress={handleSubmit}
                disabled={!rightsConfirmed || busy}
                aria-disabled={!rightsConfirmed || busy}
                accessibilityRole="button"
                accessibilityLabel={editing ? 'Update' : 'Publish'}
                {...(rightsConfirmed ? {} : ({ 'aria-describedby': 'study-form-rights-help' } as {}))}
                testID="study-form-submit"
              >
                {saving ? (
                  <ActivityIndicator size="small" color="white" aria-hidden />
                ) : (
                  <Text style={styles.submitButtonText}>{editing ? 'Update' : 'Publish'}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={onBack}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Back to dashboard"
        >
          <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
        </TouchableOpacity>
        <Heading level={1} style={styles.title}>
          Study Materials
        </Heading>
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
            placeholderTextColor={theme.colors.textSecondary}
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
              accessibilityRole="button"
              {...pressedProps(selectedCategory === category)}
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
          <ActivityIndicator
            size="large"
            color={theme.colors.primary}
            style={{ marginTop: 50 }}
            accessibilityLabel="Loading study materials"
          />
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
                      <Ionicons name="trash" size={20} color={theme.colors.error} />
                    </TouchableOpacity>
                  </View>
                </View>
                <Heading level={2} style={styles.postTitle} numberOfLines={2}>
                  {post.title}
                </Heading>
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
  // Editor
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
    height: '94%',
    width: '100%',
    maxWidth: 900,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 10,
  },
  formModalWide: {
    maxWidth: 1360,
  },
  formHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  formTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  formBodyWide: {
    flex: 1,
    minHeight: 0,
    flexDirection: 'row',
  },
  canvas: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  canvasContent: {
    padding: 24,
    gap: 24,
  },
  page: {
    width: '100%',
    maxWidth: 800,
    alignSelf: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
  },
  pageCover: {
    aspectRatio: 2,
  },
  coverActions: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    flexDirection: 'row',
    gap: 8,
  },
  coverButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  coverButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.text,
  },
  article: {
    padding: theme.spacing.lg,
  },
  // Room on the left for the editor's block handle (+ / drag), like Notion.
  articleWide: {
    paddingLeft: 72,
    paddingRight: 56,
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
  titleInput: {
    fontSize: theme.fontSize.xxxl,
    fontWeight: 'bold',
    color: theme.colors.text,
    lineHeight: 40,
    padding: 0,
    marginBottom: theme.spacing.xs,
    // The keyboard focus ring comes from the global :focus-visible style.
    ...(Platform.OS === 'web' ? ({ resize: 'none' } as object) : {}),
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  authorLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
  },
  authorInput: {
    flex: 1,
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    padding: 0,
  },
  divider: {
    height: 1,
    backgroundColor: theme.colors.border,
    marginVertical: theme.spacing.lg,
  },
  editorLoading: {
    marginVertical: theme.spacing.xl,
  },
  disclaimer: {
    marginTop: theme.spacing.xl,
  },
  settingsPane: {
    flexGrow: 0,
    flexBasis: 360,
    borderLeftWidth: 1,
    borderLeftColor: theme.colors.border,
  },
  settings: {
    width: '100%',
    maxWidth: 800,
    alignSelf: 'center',
  },
  settingsWide: {
    padding: 20,
  },
  settingsTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 16,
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
    borderColor: theme.colors.inputBorder,
    borderRadius: 8,
    padding: 10,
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
    height: 88,
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  categoryButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#f5f5f5',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  pressed: {
    opacity: 0.7,
  },
  categoryButtonActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  categoryButtonText: {
    fontSize: 13,
    color: theme.colors.text,
  },
  categoryButtonTextActive: {
    color: theme.colors.white,
    fontWeight: '600',
  },
  tips: {
    borderRadius: 8,
    backgroundColor: theme.colors.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 12,
    gap: 4,
  },
  tipsTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: 2,
  },
  tipsText: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    lineHeight: 18,
  },
  formFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceElevated,
  },
  footerRights: {
    flexShrink: 1,
    minWidth: 260,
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
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#eef2f7',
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
    paddingVertical: 10,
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

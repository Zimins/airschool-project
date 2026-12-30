import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
} from 'react-native';
import { theme } from '../styles/theme';
import type { ReviewRatings, ReviewSubmission } from '../types/flightSchool';
import { REVIEW_RATINGS, isStarRating, ratingError } from '../utils/reviewRatings';
import StarRatingInput from './StarRatingInput';
import { Heading, dialogProps, fieldA11yProps } from './a11y';

interface ReviewModalProps {
  visible: boolean;
  onClose: () => void;
  schoolName: string;
  onSubmit: (data: ReviewSubmission) => Promise<void>;
}

// Zero represents an unchecked StarRatingInput and is never submitted.
const EMPTY_RATINGS: ReviewRatings = {
  rating: 0,
  managementRating: 0,
  instructorRating: 0,
  aircraftRating: 0,
};

const notify = (message: string) => {
  if (Platform.OS === 'web') {
    window.alert(message);
  } else {
    Alert.alert(message);
  }
};

const ReviewModal: React.FC<ReviewModalProps> = ({
  visible,
  onClose,
  schoolName,
  onSubmit,
}) => {
  const [ratings, setRatings] = useState(EMPTY_RATINGS);
  const [showRatingErrors, setShowRatingErrors] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    const errorMessage = ratingError(ratings);
    if (errorMessage) {
      setShowRatingErrors(true);
      notify(errorMessage);
      return;
    }
    if (!title.trim()) {
      notify('Please enter a title');
      return;
    }
    if (!content.trim()) {
      notify('Please enter review content');
      return;
    }

    try {
      setSubmitting(true);
      await onSubmit({ ...ratings, title: title.trim(), content: content.trim() });
      notify('Review submitted successfully!');
      resetForm();
      onClose();
    } catch (error) {
      console.error('Error submitting review:', error);
      notify(
        error instanceof Error && error.name === 'ReviewSubmitError'
          ? error.message
          : 'Failed to submit review. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setRatings(EMPTY_RATINGS);
    setShowRatingErrors(false);
    setTitle('');
    setContent('');
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={true}
      onRequestClose={handleClose}
      {...dialogProps({ labelledBy: 'review-modal-title' })}
    >
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.backdrop} onTouchEnd={handleClose} />
        
        <View style={styles.modalContent}>
          <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
            <View style={styles.header}>
              <Heading level={2} nativeID="review-modal-title" style={styles.modalTitle}>
                Write Review for {schoolName}
              </Heading>
              <TouchableOpacity
                onPress={handleClose}
                style={styles.closeButton}
                accessibilityRole="button"
                accessibilityLabel="Close"
              >
                <Text style={styles.closeButtonText} aria-hidden>✕</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.ratingSection}>
              <Text style={styles.ratingHint}>Choose 1 to 5 stars for each rating.</Text>
              {REVIEW_RATINGS.map(({ key, label }) => {
                const labelId = `review-${key}-label`;
                const invalid = showRatingErrors && !isStarRating(ratings[key]);
                return (
                  <View key={key} style={styles.ratingRow}>
                    <Text nativeID={labelId} style={[styles.ratingLabel, invalid && styles.invalidLabel]}>
                      {label}
                    </Text>
                    <StarRatingInput
                      labelledBy={labelId}
                      value={ratings[key]}
                      invalid={invalid}
                      onChange={(value) => setRatings((prev) => ({ ...prev, [key]: value }))}
                    />
                  </View>
                );
              })}
            </View>

            <View style={styles.inputSection}>
              <Text style={styles.inputLabel}>Title</Text>
              <TextInput
                style={styles.titleInput}
                placeholder="Enter review title"
                value={title}
                onChangeText={setTitle}
                placeholderTextColor={theme.colors.textSecondary}
                {...fieldA11yProps('Title', { required: true })}
              />
            </View>

            <View style={styles.inputSection}>
              <Text style={styles.inputLabel}>Review Content</Text>
              <TextInput
                style={styles.contentInput}
                placeholder="Share your experience in detail"
                value={content}
                onChangeText={setContent}
                multiline
                numberOfLines={6}
                textAlignVertical="top"
                placeholderTextColor={theme.colors.textSecondary}
                {...fieldA11yProps('Review Content', { required: true })}
              />
            </View>

            <View style={styles.buttonContainer}>
              <TouchableOpacity
                style={[styles.button, styles.cancelButton]}
                onPress={handleClose}
                accessibilityRole="button"
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              
              <TouchableOpacity
                style={[styles.button, styles.submitButton, submitting && styles.submitButtonDisabled]}
                onPress={handleSubmit}
                disabled={submitting}
                accessibilityRole="button"
              >
                <Text style={styles.submitButtonText}>{submitting ? 'Submitting...' : 'Submit'}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  modalContent: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 600,
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.borderRadius.xl,
    borderTopRightRadius: theme.borderRadius.xl,
    overflow: 'hidden',
    maxHeight: '80%',
  },
  form: {
    padding: theme.spacing.lg,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.lg,
  },
  modalTitle: {
    flex: 1,
    marginRight: theme.spacing.sm,
    fontSize: theme.fontSize.xl,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  closeButton: {
    padding: theme.spacing.sm,
  },
  closeButtonText: {
    fontSize: theme.fontSize.xl,
    color: theme.colors.textSecondary,
  },
  ratingSection: {
    marginBottom: theme.spacing.lg,
    gap: theme.spacing.sm,
  },
  ratingHint: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
  },
  ratingRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: theme.spacing.sm,
  },
  ratingLabel: {
    minWidth: 112,
    fontSize: theme.fontSize.base,
    fontWeight: '600',
    color: theme.colors.text,
  },
  invalidLabel: {
    color: theme.colors.error,
  },
  inputSection: {
    marginBottom: theme.spacing.lg,
  },
  inputLabel: {
    fontSize: theme.fontSize.base,
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
    fontWeight: '600',
  },
  titleInput: {
    borderWidth: 1,
    borderColor: theme.colors.inputBorder,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    fontSize: theme.fontSize.base,
    color: theme.colors.text,
  },
  contentInput: {
    borderWidth: 1,
    borderColor: theme.colors.inputBorder,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    fontSize: theme.fontSize.base,
    color: theme.colors.text,
    minHeight: 120,
  },
  buttonContainer: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  button: {
    flex: 1,
    paddingVertical: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    alignItems: 'center',
  },
  cancelButton: {
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  cancelButtonText: {
    color: theme.colors.text,
    fontSize: theme.fontSize.base,
    fontWeight: '600',
  },
  submitButton: {
    backgroundColor: theme.colors.primary,
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitButtonText: {
    color: 'white',
    fontSize: theme.fontSize.base,
    fontWeight: '600',
  },
});

export default ReviewModal;

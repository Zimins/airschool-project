import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import Markdown from 'react-native-markdown-display';
import { theme } from '../styles/theme';
import { markdownRules, markdownStyles } from '../styles/markdown';
import { Heading, dialogProps } from './a11y';
import ReportContentMenu from './ReportContentMenu';
import { ReportTarget } from '../services/ReportService';

interface ContentDetailModalProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  category: string;
  author: string;
  /** Pre-formatted display date. */
  date: string;
  /** Markdown source; rendered with the app theme. */
  content: string;
  /** Shows a "…" menu with Report for user-generated content. */
  reportTarget?: ReportTarget;
}

/**
 * Full-content viewer shared by the Study and Community boards.
 * Renders the body as Markdown so authors can use headings, lists,
 * emphasis, links and code blocks.
 */
const ContentDetailModal: React.FC<ContentDetailModalProps> = ({
  visible,
  onClose,
  title,
  category,
  author,
  date,
  content,
  reportTarget,
}) => (
  <Modal
    visible={visible}
    animationType="slide"
    transparent={true}
    onRequestClose={onClose}
    {...dialogProps({ labelledBy: 'content-detail-title' })}
  >
    <View style={styles.container}>
      <View style={styles.backdrop} onTouchEnd={onClose} />

      <View style={styles.modalContent}>
        <View style={styles.header}>
          <View style={styles.headerInfo}>
            <View style={styles.metaRow}>
              <Text style={styles.category}>{category}</Text>
              <Text style={styles.date}>{date}</Text>
            </View>
            <Heading level={2} nativeID="content-detail-title" style={styles.title}>
              {title}
            </Heading>
            <Text style={styles.author}>by {author}</Text>
          </View>
          {reportTarget && (
            <View style={styles.moreButton}>
              <ReportContentMenu target={reportTarget} targetNoun="post" onLeave={onClose} />
            </View>
          )}
          <TouchableOpacity
            onPress={onClose}
            style={styles.closeButton}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <Text aria-hidden style={styles.closeButtonText}>✕</Text>
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
          <Markdown style={markdownStyles} rules={markdownRules}>
            {content}
          </Markdown>
        </ScrollView>
      </View>
    </View>
  </Modal>
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: theme.colors.overlay,
  },
  modalContent: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.borderRadius.xl,
    borderTopRightRadius: theme.borderRadius.xl,
    maxHeight: '85%',
    minHeight: '50%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: theme.spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  headerInfo: {
    flex: 1,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.sm,
  },
  category: {
    fontSize: theme.fontSize.sm,
    // Darker amber than theme.secondary: 4.5:1 on white.
    color: '#b45309',
    fontWeight: '600',
  },
  date: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
  },
  title: {
    fontSize: theme.fontSize.xl,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  author: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
  },
  moreButton: {
    marginLeft: theme.spacing.sm,
    paddingTop: theme.spacing.xs,
  },
  closeButton: {
    padding: theme.spacing.sm,
    marginLeft: theme.spacing.sm,
  },
  closeButtonText: {
    fontSize: theme.fontSize.lg,
    color: theme.colors.textSecondary,
  },
  body: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing.xl,
  },
});

export default ContentDetailModal;

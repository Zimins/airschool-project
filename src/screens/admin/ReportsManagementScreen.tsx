import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../styles/theme';
import { confirmDelete } from '../../utils/confirmDelete';
import { stripMarkdown } from '../../utils/markdown';
import {
  REPORT_LIMITS,
  REPORT_REASONS,
  REPORT_REASON_LABELS,
  REPORT_TARGET_LABELS,
  ReportGroup,
  groupReports,
  reportService,
} from '../../services/ReportService';
import { Heading, activateOnSpace } from '../../components/a11y';

interface ReportsManagementScreenProps {
  onBack: () => void;
}

type Filter = 'open' | 'resolved';

type Notice = { kind: 'success' | 'warning' | 'error'; text: string };

const formatDateTime = (value: string | null | undefined) =>
  value
    ? new Date(value).toLocaleString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : '';

const STATUS_LABELS = { open: 'Open', removed: 'Content removed', dismissed: 'Dismissed' } as const;

/**
 * Admin → Reports: reports grouped by the reported review/post. Admins can
 * delete the content (and the files it linked to) or dismiss the reports.
 */
const ReportsManagementScreen: React.FC<ReportsManagementScreenProps> = ({ onBack }) => {
  const [filter, setFilter] = useState<Filter>('open');
  const [groups, setGroups] = useState<ReportGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const load = useCallback(async (which: Filter) => {
    setLoading(true);
    setLoadError(null);
    try {
      const rows = await reportService.listReports(which);
      setGroups(groupReports(rows));
    } catch (e) {
      setGroups([]);
      setLoadError(e instanceof Error ? e.message : 'Could not load reports.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(filter);
  }, [filter, load]);

  const resolve = async (group: ReportGroup, action: 'remove' | 'dismiss') => {
    setBusyKey(group.key);
    setNotice(null);
    try {
      const result = await reportService.resolve(group.target, action, notes[group.key] ?? '');
      const noun = REPORT_TARGET_LABELS[group.target.type].toLowerCase();
      if (action === 'dismiss') {
        setNotice({ kind: 'success', text: `Dismissed ${result.resolved} report${result.resolved === 1 ? '' : 's'}. The ${noun} stays visible.` });
      } else if (result.failedAttachments.length > 0) {
        setNotice({
          kind: 'warning',
          text:
            `The ${noun} was deleted, but ${result.failedAttachments.length} attached file(s) could not be deleted from storage: ` +
            result.failedAttachments.map((f) => `${f.bucket}/${f.path}`).join(', '),
        });
      } else {
        const files = result.attachments.length
          ? ` and ${result.attachments.length} attached file${result.attachments.length === 1 ? '' : 's'}`
          : '';
        setNotice({
          kind: 'success',
          text: result.contentDeleted
            ? `Deleted the ${noun}${files}. ${result.resolved} report${result.resolved === 1 ? '' : 's'} closed.`
            : `The ${noun} had already been deleted. ${result.resolved} report${result.resolved === 1 ? '' : 's'} closed.`,
        });
      }
      setNotes((prev) => {
        const next = { ...prev };
        delete next[group.key];
        return next;
      });
      await load(filter);
    } catch (e) {
      setNotice({ kind: 'error', text: e instanceof Error ? e.message : 'Could not update the reports.' });
    } finally {
      setBusyKey(null);
    }
  };

  const confirmRemove = (group: ReportGroup) => {
    const noun = REPORT_TARGET_LABELS[group.target.type].toLowerCase();
    const label = group.snapshot.title?.trim() || `this ${noun}`;
    confirmDelete(label, () => resolve(group, 'remove'), `Delete ${noun}`);
  };

  const renderGroup = (group: ReportGroup) => {
    const snap = group.snapshot;
    const busy = busyKey === group.key;
    const isOpen = group.status === 'open';
    const showReports = expanded[group.key];

    return (
      <View key={group.key} style={styles.card} testID={`report-group-${group.target.id}`}>
        <View style={styles.cardHeader}>
          <View style={styles.badgeRow}>
            <View style={styles.typeBadge}>
              <Text style={styles.typeBadgeText}>{REPORT_TARGET_LABELS[group.target.type]}</Text>
            </View>
            <View style={[styles.statusBadge, statusStyle[group.status]]}>
              <Text style={styles.statusBadgeText}>{STATUS_LABELS[group.status]}</Text>
            </View>
          </View>
          <Text style={styles.countBadge}>
            <Ionicons name="flag" size={14} color={theme.colors.error} /> {group.reports.length}{' '}
            report{group.reports.length === 1 ? '' : 's'}
          </Text>
        </View>

        <Heading level={2} style={styles.targetTitle}>
          {snap.title?.trim() || '(no title)'}
        </Heading>
        <Text style={styles.metaText}>
          by {snap.author_name || 'Unknown'}
          {snap.rating ? ` · Rating ${snap.rating}/5` : ''}
          {snap.category ? ` · ${snap.category}` : ''}
        </Text>
        <Text style={styles.excerpt} numberOfLines={4}>
          {stripMarkdown(snap.excerpt ?? '') || '(no text)'}
        </Text>

        <View style={styles.reasonRow}>
          {REPORT_REASONS.filter((r) => group.reasonCounts[r]).map((r) => (
            <View key={r} style={styles.reasonChip}>
              <Text style={styles.reasonChipText}>
                {REPORT_REASON_LABELS[r].label} × {group.reasonCounts[r]}
              </Text>
            </View>
          ))}
        </View>

        <Text style={styles.metaText}>
          First reported {formatDateTime(group.firstReportedAt)}
          {group.reports.length > 1 ? ` · Last ${formatDateTime(group.lastReportedAt)}` : ''}
        </Text>
        {!isOpen && (
          <Text style={styles.metaText}>
            {STATUS_LABELS[group.status]} {formatDateTime(group.resolvedAt)}
            {group.resolutionNote ? ` · Note: ${group.resolutionNote}` : ''}
          </Text>
        )}

        <TouchableOpacity
          onPress={() => setExpanded((prev) => ({ ...prev, [group.key]: !prev[group.key] }))}
          style={styles.toggle}
          accessibilityRole="button"
          aria-expanded={!!showReports}
        >
          <Ionicons name={showReports ? 'chevron-up' : 'chevron-down'} size={16} color={theme.colors.primary} />
          <Text style={styles.toggleText}>{showReports ? 'Hide reports' : 'Show reports'}</Text>
        </TouchableOpacity>

        {showReports &&
          group.reports.map((r) => (
            <View key={r.id} style={styles.reportItem}>
              <Text style={styles.reportItemHead}>
                {REPORT_REASON_LABELS[r.reason].label} · {formatDateTime(r.created_at)}
              </Text>
              {r.details ? <Text style={styles.reportItemDetails}>{r.details}</Text> : null}
            </View>
          ))}

        {isOpen && (
          <>
            <TextInput
              style={styles.noteInput}
              value={notes[group.key] ?? ''}
              onChangeText={(t) => setNotes((prev) => ({ ...prev, [group.key]: t }))}
              placeholder="Note for the record (optional)"
              placeholderTextColor={theme.colors.textSecondary}
              maxLength={REPORT_LIMITS.note}
              editable={!busy}
              accessibilityLabel="Resolution note"
            />
            <View style={styles.actions}>
              <TouchableOpacity
                style={[styles.actionButton, styles.dismissButton, busy && styles.disabled]}
                onPress={() => resolve(group, 'dismiss')}
                disabled={busy}
                aria-disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={`Dismiss reports on ${snap.title?.trim() || 'this item'}`}
              >
                <Ionicons name="checkmark-done-outline" size={18} color={theme.colors.text} />
                <Text style={styles.dismissText}>Dismiss</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionButton, styles.removeButton, busy && styles.disabled]}
                onPress={() => confirmRemove(group)}
                disabled={busy}
                aria-disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={`Delete ${REPORT_TARGET_LABELS[group.target.type].toLowerCase()}`}
              >
                {busy ? (
                  <ActivityIndicator color="white" aria-hidden />
                ) : (
                  <>
                    <Ionicons name="trash-outline" size={18} color="white" />
                    <Text style={styles.removeText}>
                      Delete {REPORT_TARGET_LABELS[group.target.type].toLowerCase()}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </>
        )}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.backButton} accessibilityRole="button">
          <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
          <Text style={styles.backText}>Back to Dashboard</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.content}>
        <View style={styles.topBar}>
          <Heading level={1} style={styles.title}>
            Reports
          </Heading>
          <TouchableOpacity style={styles.refreshButton} onPress={() => load(filter)} accessibilityRole="button">
            <Ionicons name="refresh" size={20} color={theme.colors.primary} />
            <Text style={styles.refreshText}>Refresh</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.help}>
          Reports from members about reviews and community posts. Deleting removes the content for everyone, along
          with files it linked to that its author uploaded. Dismissing keeps it visible.
        </Text>

        <View style={styles.tabs} role="tablist">
          {(['open', 'resolved'] as Filter[]).map((f) => {
            const select = () => {
              setFilter(f);
              setNotice(null);
            };
            return (
              <Pressable
                key={f}
                style={({ pressed }) => [styles.tab, filter === f && styles.tabActive, pressed && styles.pressed]}
                onPress={select}
                role="tab"
                aria-selected={filter === f}
                {...activateOnSpace(select)}
              >
                <Text style={[styles.tabText, filter === f && styles.tabTextActive]}>
                  {f === 'open' ? 'Open' : 'Resolved'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Always mounted so screen readers announce the result of an action. */}
        <View aria-live="polite">
          {notice && (
            <View style={[styles.notice, noticeStyle[notice.kind]]}>
              <Text style={styles.noticeText} role={notice.kind === 'error' ? 'alert' : undefined}>
                {notice.text}
              </Text>
            </View>
          )}
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.colors.primary} accessibilityLabel="Loading reports" />
          </View>
        ) : loadError ? (
          <View style={styles.center}>
            <Text style={styles.errorText} role="alert">
              {loadError}
            </Text>
          </View>
        ) : groups.length === 0 ? (
          <View style={styles.center}>
            <Ionicons name="flag-outline" size={48} color={theme.colors.textSecondary} />
            <Text style={styles.emptyText}>{filter === 'open' ? 'No open reports.' : 'No resolved reports yet.'}</Text>
          </View>
        ) : (
          <ScrollView style={styles.list}>
            <Text style={styles.countText} role="status">
              {groups.length} item{groups.length === 1 ? '' : 's'} ·{' '}
              {groups.reduce((n, g) => n + g.reports.length, 0)} report(s)
            </Text>
            {groups.map(renderGroup)}
          </ScrollView>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  header: {
    backgroundColor: theme.colors.white,
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  backText: {
    marginLeft: 8,
    fontSize: 16,
    color: theme.colors.text,
  },
  content: {
    flex: 1,
    padding: 20,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  refreshButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.primary,
  },
  refreshText: {
    color: theme.colors.primary,
    fontWeight: '600',
  },
  help: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginBottom: 16,
    lineHeight: 20,
  },
  tabs: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  tab: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.white,
  },
  tabActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  tabText: {
    color: theme.colors.text,
    fontWeight: '500',
  },
  tabTextActive: {
    color: 'white',
  },
  notice: {
    padding: 12,
    borderRadius: 8,
    marginBottom: 16,
    borderWidth: 1,
  },
  notice_success: {
    backgroundColor: '#ecfdf5',
    borderColor: '#a7f3d0',
  },
  notice_warning: {
    backgroundColor: '#fffbeb',
    borderColor: '#fde68a',
  },
  notice_error: {
    backgroundColor: '#fef2f2',
    borderColor: '#fecaca',
  },
  noticeText: {
    color: theme.colors.text,
    fontSize: 14,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
  },
  emptyText: {
    marginTop: 12,
    color: theme.colors.textSecondary,
    fontSize: 16,
  },
  errorText: {
    color: theme.colors.error,
    fontSize: 16,
  },
  list: {
    flex: 1,
  },
  countText: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginBottom: 12,
  },
  card: {
    backgroundColor: theme.colors.white,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    ...theme.shadow.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  typeBadge: {
    backgroundColor: `${theme.colors.primary}15`,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  typeBadgeText: {
    color: theme.colors.primaryDark,
    fontSize: 12,
    fontWeight: '600',
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  status_open: {
    backgroundColor: '#fee2e2',
  },
  status_removed: {
    backgroundColor: '#e2e8f0',
  },
  status_dismissed: {
    backgroundColor: '#dcfce7',
  },
  statusBadgeText: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '600',
  },
  countBadge: {
    color: theme.colors.error,
    fontWeight: '700',
    fontSize: 14,
  },
  targetTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: theme.colors.text,
  },
  metaText: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginTop: 4,
  },
  excerpt: {
    fontSize: 14,
    color: theme.colors.text,
    marginTop: 8,
    lineHeight: 20,
  },
  reasonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  reasonChip: {
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.full,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  reasonChipText: {
    fontSize: 12,
    color: theme.colors.text,
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 10,
    alignSelf: 'flex-start',
  },
  toggleText: {
    color: theme.colors.primary,
    fontSize: 13,
    fontWeight: '600',
  },
  reportItem: {
    borderLeftWidth: 3,
    borderLeftColor: theme.colors.border,
    paddingLeft: 10,
    marginTop: 8,
  },
  reportItemHead: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.text,
  },
  reportItemDetails: {
    fontSize: 13,
    color: theme.colors.text,
    marginTop: 2,
  },
  noteInput: {
    borderWidth: 1,
    borderColor: theme.colors.inputBorder,
    borderRadius: 8,
    padding: 10,
    marginTop: 12,
    fontSize: 14,
    color: theme.colors.text,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 12,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
    minWidth: 120,
    justifyContent: 'center',
    ...(Platform.OS === 'web' && ({ cursor: 'pointer' } as any)),
  },
  dismissButton: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.white,
  },
  dismissText: {
    color: theme.colors.text,
    fontWeight: '600',
  },
  removeButton: {
    backgroundColor: theme.colors.error,
  },
  removeText: {
    color: 'white',
    fontWeight: '600',
  },
  disabled: {
    opacity: 0.6,
  },
  pressed: {
    opacity: 0.7,
  },
});

const statusStyle = { open: styles.status_open, removed: styles.status_removed, dismissed: styles.status_dismissed };
const noticeStyle = { success: styles.notice_success, warning: styles.notice_warning, error: styles.notice_error };

export default ReportsManagementScreen;

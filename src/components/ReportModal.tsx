import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../styles/theme';
import {
  ALREADY_REPORTED_MESSAGE,
  REPORT_LIMITS,
  REPORT_REASONS,
  REPORT_REASON_LABELS,
  ReportReason,
  ReportTarget,
  reportService,
  validateReport,
} from '../services/ReportService';
import { Heading, activateOnSpace, dialogProps, fieldA11yProps, fieldErrorProps } from './a11y';

interface ReportModalProps {
  visible: boolean;
  target: ReportTarget;
  /** Lower-case noun for the copy, e.g. "review" or "post". */
  targetNoun: string;
  onClose: () => void;
}

type Phase = 'checking' | 'form' | 'sending' | 'done' | 'already';

/** Reason picker + optional details for reporting a review or post. */
const ReportModal: React.FC<ReportModalProps> = ({ visible, target, targetNoun, onClose }) => {
  const [phase, setPhase] = useState<Phase>('checking');
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    setReason(null);
    setDetails('');
    setError(null);
    setPhase('checking');
    reportService.hasReported(target).then((reported) => {
      if (!cancelled) setPhase(reported ? 'already' : 'form');
    });
    return () => {
      cancelled = true;
    };
  }, [visible, target.type, target.id]);

  const submit = async () => {
    const check = validateReport(reason, details);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(null);
    setPhase('sending');
    const message = await reportService.submitReport(target, check.reason, check.details);
    if (!message) {
      setPhase('done');
    } else if (message === ALREADY_REPORTED_MESSAGE) {
      setPhase('already');
    } else {
      setError(message);
      setPhase('form');
    }
  };

  const renderBody = () => {
    if (phase === 'checking') {
      return <ActivityIndicator color={theme.colors.primary} style={styles.spinner} accessibilityLabel="Loading" />;
    }
    if (phase === 'done' || phase === 'already') {
      return (
        <View style={styles.result}>
          <Ionicons name="checkmark-circle" size={48} color={theme.colors.success} />
          <View role="alert" style={styles.resultMessage}>
            <Text style={styles.resultTitle}>{phase === 'done' ? 'Thanks for letting us know' : 'Already reported'}</Text>
            <Text style={styles.resultText}>
              {phase === 'done'
                ? `Our team will review this ${targetNoun} and remove it if it breaks our Community Guidelines.`
                : ALREADY_REPORTED_MESSAGE}
            </Text>
          </View>
          <Pressable style={[styles.button, styles.primaryButton]} onPress={onClose} accessibilityRole="button">
            <Text style={styles.primaryButtonText}>Close</Text>
          </Pressable>
        </View>
      );
    }

    const sending = phase === 'sending';
    const detailsLabel = `Details ${reason === 'other' ? '(required)' : '(optional)'}`;
    return (
      <>
        <Text nativeID="report-reason-label" style={styles.subtitle}>Why are you reporting this {targetNoun}?</Text>
        <View role="radiogroup" aria-labelledby="report-reason-label" style={styles.reasons}>
          {REPORT_REASONS.map((r) => {
            const selected = reason === r;
            return (
              <Pressable
                key={r}
                onPress={() => {
                  setReason(r);
                  setError(null);
                }}
                style={[styles.reason, selected && styles.reasonSelected]}
                role="radio"
                aria-checked={selected}
                disabled={sending}
                {...activateOnSpace(() => {
                  if (sending) return;
                  setReason(r);
                  setError(null);
                })}
              >
                <Ionicons
                  name={selected ? 'radio-button-on' : 'radio-button-off'}
                  size={20}
                  color={selected ? theme.colors.primary : theme.colors.textSecondary}
                />
                <View style={styles.reasonTextBox}>
                  <Text style={styles.reasonLabel}>{REPORT_REASON_LABELS[r].label}</Text>
                  <Text style={styles.reasonDescription}>{REPORT_REASON_LABELS[r].description}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.inputLabel}>{detailsLabel}</Text>
        <TextInput
          style={styles.input}
          value={details}
          onChangeText={(t) => {
            setDetails(t);
            setError(null);
          }}
          placeholder={
            reason === 'copyright'
              ? 'Which work is yours, and where can we see the original?'
              : 'Tell us more (optional)'
          }
          placeholderTextColor={theme.colors.textSecondary}
          multiline
          maxLength={REPORT_LIMITS.details}
          editable={!sending}
          {...fieldA11yProps(detailsLabel, { errorId: 'report-error', invalid: Boolean(error), required: reason === 'other' })}
        />
        <Text style={styles.counter}>
          {details.trim().length}/{REPORT_LIMITS.details}
        </Text>

        {error && (
          <Text style={styles.error} {...fieldErrorProps('report-error')}>
            {error}
          </Text>
        )}

        <View style={styles.buttons}>
          <Pressable
            style={[styles.button, styles.secondaryButton]}
            onPress={onClose}
            disabled={sending}
            accessibilityRole="button"
          >
            <Text style={styles.secondaryButtonText}>Cancel</Text>
          </Pressable>
          <Pressable
            style={[styles.button, styles.dangerButton, (!reason || sending) && styles.buttonDisabled]}
            onPress={submit}
            disabled={!reason || sending}
            accessibilityRole="button"
            aria-disabled={!reason || sending}
            accessibilityLabel={sending ? 'Sending report' : undefined}
          >
            {sending ? <ActivityIndicator color="white" accessibilityLabel="Sending" /> : <Text style={styles.primaryButtonText}>Submit report</Text>}
          </Pressable>
        </View>
      </>
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      {...dialogProps({ labelledBy: 'report-modal-title' })}
    >
      <View style={styles.overlay}>
        <View style={styles.container} accessibilityViewIsModal>
          <View style={styles.header}>
            <Heading level={2} nativeID="report-modal-title" style={styles.title}>
              Report {targetNoun}
            </Heading>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8}>
              <Ionicons name="close" size={22} color={theme.colors.textSecondary} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled">{renderBody()}</ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: theme.spacing.lg,
  },
  container: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.lg,
    width: '100%',
    maxWidth: 440,
    maxHeight: '90%',
    ...theme.shadow.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.sm,
  },
  title: {
    fontSize: theme.fontSize.xl,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  subtitle: {
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.md,
  },
  spinner: {
    marginVertical: theme.spacing.xl,
  },
  reasons: {
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.md,
  },
  reason: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing.sm,
    padding: theme.spacing.sm + 2,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    ...(Platform.OS === 'web' && ({ cursor: 'pointer' } as any)),
  },
  reasonSelected: {
    borderColor: theme.colors.primary,
    backgroundColor: `${theme.colors.primary}10`,
  },
  reasonTextBox: {
    flex: 1,
  },
  reasonLabel: {
    fontSize: theme.fontSize.base,
    fontWeight: '600',
    color: theme.colors.text,
  },
  reasonDescription: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  inputLabel: {
    fontSize: theme.fontSize.sm,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  input: {
    minHeight: 80,
    borderWidth: 1,
    borderColor: theme.colors.inputBorder,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.sm,
    fontSize: theme.fontSize.base,
    color: theme.colors.text,
    textAlignVertical: 'top',
  },
  counter: {
    alignSelf: 'flex-end',
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    marginTop: theme.spacing.xs,
  },
  error: {
    color: theme.colors.error,
    fontSize: theme.fontSize.sm,
    marginTop: theme.spacing.sm,
  },
  buttons: {
    flexDirection: 'row',
    gap: theme.spacing.md,
    marginTop: theme.spacing.lg,
  },
  button: {
    flex: 1,
    paddingVertical: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' && ({ cursor: 'pointer' } as any)),
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  secondaryButton: {
    backgroundColor: theme.colors.border,
  },
  secondaryButtonText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.text,
    fontWeight: '600',
  },
  primaryButton: {
    backgroundColor: theme.colors.primary,
    alignSelf: 'stretch',
    marginTop: theme.spacing.lg,
  },
  dangerButton: {
    backgroundColor: theme.colors.error,
  },
  primaryButtonText: {
    fontSize: theme.fontSize.base,
    color: 'white',
    fontWeight: '600',
  },
  result: {
    alignItems: 'center',
    paddingVertical: theme.spacing.md,
  },
  resultMessage: {
    alignItems: 'center',
  },
  resultTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginTop: theme.spacing.md,
  },
  resultText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginTop: theme.spacing.sm,
    lineHeight: 22,
  },
});

export default ReportModal;

import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../styles/theme';
import { Heading, dialogProps } from './a11y';

/** Seconds before "Resend" can be pressed again (Supabase also rate-limits). */
const RESEND_COOLDOWN_SECONDS = 60;

interface EmailVerificationModalProps {
  visible: boolean;
  /** Address the verification link goes to. */
  email: string;
  onClose: () => void;
  /** Sends the confirmation e-mail again; throws with a user-facing message. */
  onResend: () => Promise<void>;
  /** Re-checks the address with the server; resolves to true once verified. */
  onCheckAgain: () => Promise<boolean>;
}

/**
 * Shown when a signed-in member whose e-mail address is not verified tries to
 * write a review. Reviews are limited to verified members, in the app and by
 * the reviews INSERT policy (migration 060).
 */
const EmailVerificationModal: React.FC<EmailVerificationModalProps> = ({
  visible,
  email,
  onClose,
  onResend,
  onCheckAgain,
}) => {
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [status, setStatus] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!visible) {
      setStatus(null);
    }
  }, [visible]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown(c => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const handleResend = async () => {
    setSending(true);
    setStatus(null);
    try {
      await onResend();
      setStatus({ kind: 'info', text: `We sent a new verification link to ${email}.` });
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (error) {
      setStatus({
        kind: 'error',
        text: error instanceof Error ? error.message : 'We could not send the verification email. Please try again later.',
      });
    } finally {
      setSending(false);
    }
  };

  const handleCheckAgain = async () => {
    setChecking(true);
    setStatus(null);
    try {
      const verified = await onCheckAgain();
      if (!verified) {
        setStatus({
          kind: 'error',
          text: 'Your email address is not verified yet. Open the link in the email we sent you, then try again.',
        });
      }
    } finally {
      setChecking(false);
    }
  };

  const resendDisabled = sending || cooldown > 0;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      {...dialogProps({ labelledBy: 'email-verification-title' })}
    >
      <View style={styles.overlay}>
        <View style={styles.container} accessibilityViewIsModal testID="email-verification-modal">
          <Ionicons name="mail-unread-outline" size={48} color={theme.colors.primary} />
          <Heading level={2} nativeID="email-verification-title" style={styles.title}>
            Verify your email to write reviews
          </Heading>
          <Text style={styles.message}>
            To keep reviews trustworthy, only members with a verified email address can write them. We sent a
            verification link to <Text style={styles.email}>{email}</Text>. Open the link, then come back and tap
            “I've verified”.
          </Text>

          {/* Always mounted so screen readers announce the message when it appears. */}
          <View aria-live="polite">
            {status ? (
              <Text
                style={[styles.status, status.kind === 'error' ? styles.statusError : styles.statusInfo]}
                role={status.kind === 'error' ? 'alert' : 'status'}
              >
                {status.text}
              </Text>
            ) : null}
          </View>

          <TouchableOpacity
            style={[styles.button, styles.primaryButton, checking && styles.disabled]}
            onPress={handleCheckAgain}
            disabled={checking}
            accessibilityRole="button"
            accessibilityLabel="I've verified my email"
          >
            {checking ? <ActivityIndicator color="white" accessibilityLabel="Checking" /> : <Text style={styles.primaryText}>I've verified</Text>}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.button, styles.secondaryButton, resendDisabled && styles.disabled]}
            onPress={handleResend}
            disabled={resendDisabled}
            accessibilityRole="button"
            // Only while the spinner replaces the text; otherwise the visible text is the name.
            accessibilityLabel={sending ? 'Resend verification email' : undefined}
          >
            {sending ? (
              <ActivityIndicator color={theme.colors.primary} accessibilityLabel="Sending" />
            ) : (
              <Text style={styles.secondaryText}>
                {cooldown > 0 ? `Resend verification email (${cooldown}s)` : 'Resend verification email'}
              </Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.linkButton}
            onPress={onClose}
            accessibilityRole="button"
          >
            <Text style={styles.linkText}>Close</Text>
          </TouchableOpacity>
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
    padding: theme.spacing.xl,
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    ...theme.shadow.xl,
  },
  title: {
    fontSize: theme.fontSize.xl,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginTop: theme.spacing.md,
    marginBottom: theme.spacing.sm,
    textAlign: 'center',
  },
  message: {
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginBottom: theme.spacing.lg,
    lineHeight: 22,
  },
  email: {
    color: theme.colors.text,
    fontWeight: '600',
  },
  status: {
    fontSize: theme.fontSize.sm,
    textAlign: 'center',
    marginBottom: theme.spacing.md,
    lineHeight: 20,
  },
  statusInfo: {
    color: theme.colors.success,
  },
  statusError: {
    color: theme.colors.error,
  },
  button: {
    width: '100%',
    paddingVertical: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    marginBottom: theme.spacing.sm,
  },
  primaryButton: {
    backgroundColor: theme.colors.primary,
  },
  primaryText: {
    fontSize: theme.fontSize.base,
    color: 'white',
    fontWeight: '600',
  },
  secondaryButton: {
    borderWidth: 1,
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.surface,
  },
  secondaryText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.primary,
    fontWeight: '600',
  },
  disabled: {
    opacity: 0.6,
  },
  linkButton: {
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
  },
  linkText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
    fontWeight: '500',
  },
});

export default EmailVerificationModal;

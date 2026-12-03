import React from 'react';
import { Text, StyleSheet, Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../styles/theme';
import { activateOnSpace } from './a11y';

/** Wording of the confirmation; keep it the same on every upload screen. */
export const UPLOAD_RIGHTS_LABEL = 'I created this material or have permission to share it.';

interface UploadRightsCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

/**
 * Required confirmation on every screen that uploads files or images or
 * publishes material. Keep the upload and publish buttons disabled until it is
 * checked, and reset it each time the form opens.
 */
// A Pressable, not a TouchableOpacity: on the web TouchableOpacity drops the
// Space key handler that checkboxes need.
const UploadRightsCheckbox: React.FC<UploadRightsCheckboxProps> = ({ checked, onChange, disabled }) => (
  <Pressable
    style={({ pressed }) => [styles.row, disabled && styles.disabled, pressed && styles.pressed]}
    onPress={() => onChange(!checked)}
    disabled={disabled}
    role="checkbox"
    aria-checked={checked}
    aria-disabled={disabled}
    accessibilityLabel={UPLOAD_RIGHTS_LABEL}
    testID="upload-rights-checkbox"
    {...activateOnSpace(() => {
      if (!disabled) onChange(!checked);
    })}
  >
    <View style={[styles.box, checked && styles.boxChecked]}>
      {checked && <Ionicons name="checkmark" size={16} color={theme.colors.white} />}
    </View>
    <Text style={styles.label}>{UPLOAD_RIGHTS_LABEL}</Text>
  </Pressable>
);

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingVertical: theme.spacing.sm,
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.7,
  },
  box: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: theme.colors.textSecondary,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.white,
  },
  boxChecked: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  label: {
    flex: 1,
    fontSize: theme.fontSize.sm,
    color: theme.colors.text,
  },
});

export default UploadRightsCheckbox;

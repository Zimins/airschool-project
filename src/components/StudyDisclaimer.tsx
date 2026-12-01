import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../styles/theme';
import { STUDY_MATERIALS_DISCLAIMER } from '../services/StudyMaterialService';

/** The Study Materials disclaimer, shown above the list and under each post. */
const StudyDisclaimer: React.FC<{ style?: StyleProp<ViewStyle> }> = ({ style }) => (
  <View style={[styles.container, style]} role="note" testID="study-disclaimer">
    <Ionicons name="information-circle-outline" size={18} color="#92400e" />
    <Text style={styles.text}>{STUDY_MATERIALS_DISCLAIMER}</Text>
  </View>
);

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.secondaryLight,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
  },
  text: {
    flex: 1,
    fontSize: theme.fontSize.sm,
    // Amber 800 on amber 100: 7.2:1 contrast.
    color: '#92400e',
  },
});

export default StudyDisclaimer;

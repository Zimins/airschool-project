import React, { forwardRef, useImperativeHandle, useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import { theme } from '../styles/theme';
import type { StudyRichEditorHandle, StudyRichEditorProps } from './StudyRichEditor.types';

/**
 * Native fallback for the Study Materials editor: plain Markdown. The admin
 * screens are used on the web, where StudyRichEditor.web.tsx provides the
 * Notion-style editor.
 */
const StudyRichEditor = forwardRef<StudyRichEditorHandle, StudyRichEditorProps>(function StudyRichEditor(
  { initialMarkdown, onChange, placeholder, testID },
  ref,
) {
  const [value, setValue] = useState(initialMarkdown);
  useImperativeHandle(ref, () => ({ getMarkdown: () => value }), [value]);
  return (
    <TextInput
      style={styles.input}
      value={value}
      onChangeText={(text) => {
        setValue(text);
        onChange(text);
      }}
      placeholder={placeholder}
      multiline
      textAlignVertical="top"
      accessibilityLabel="Post body"
      testID={testID}
    />
  );
});

const styles = StyleSheet.create({
  input: {
    minHeight: 260,
    fontSize: theme.fontSize.base,
    lineHeight: 24,
    color: theme.colors.text,
  },
});

export default StudyRichEditor;

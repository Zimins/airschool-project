import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { CrepeBuilder } from '@milkdown/crepe/builder';
import { editorViewOptionsCtx } from '@milkdown/kit/core';
import { blockEdit } from '@milkdown/crepe/feature/block-edit';
import { imageBlock } from '@milkdown/crepe/feature/image-block';
import { linkTooltip } from '@milkdown/crepe/feature/link-tooltip';
import { listItem } from '@milkdown/crepe/feature/list-item';
import { placeholder as placeholderFeature } from '@milkdown/crepe/feature/placeholder';
import { toolbar } from '@milkdown/crepe/feature/toolbar';
// Feature styles one by one (the theme's aggregate style.css relies on CSS
// @import chains and also pulls in LaTeX/CodeMirror styles we do not use).
import '@milkdown/kit/prose/view/style/prosemirror.css';
import '@milkdown/crepe/theme/common/reset.css';
import '@milkdown/crepe/theme/common/block-edit.css';
import '@milkdown/crepe/theme/common/image-block.css';
import '@milkdown/crepe/theme/common/link-tooltip.css';
import '@milkdown/crepe/theme/common/list-item.css';
import '@milkdown/crepe/theme/common/placeholder.css';
import '@milkdown/crepe/theme/common/toolbar.css';
import '@milkdown/crepe/theme/frame.css';
import './StudyRichEditor.css';
import type { StudyRichEditorHandle, StudyRichEditorProps } from './StudyRichEditor.types';

/**
 * Notion-style editor for Study Materials posts (web). The document is stored
 * as Markdown, the same format the public page renders, so what the admin
 * sees while typing is what readers get.
 *
 * - Markdown shortcuts turn into formatting as you type ("## ", "- ", "1. ",
 *   "> ", "```", "**bold**", "---").
 * - "/" opens the block menu; the handle left of a block adds or moves blocks.
 * - Selecting text shows a toolbar (bold, italic, strikethrough, code, link).
 *
 * Only blocks the public page renders well are offered (no H1 — the post title
 * is the H1 —, tables, task lists or math).
 */
const StudyRichEditor = forwardRef<StudyRichEditorHandle, StudyRichEditorProps>(function StudyRichEditor(
  { initialMarkdown, onChange, onUploadImage, placeholder = "Type '/' for blocks, or just start writing…", testID },
  ref,
) {
  const rootRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<CrepeBuilder | null>(null);
  const readyRef = useRef(false);
  const lastMarkdownRef = useRef(initialMarkdown);
  // The editor is created once; read the latest callbacks through refs.
  const onChangeRef = useRef(onChange);
  const uploadRef = useRef(onUploadImage);
  onChangeRef.current = onChange;
  uploadRef.current = onUploadImage;

  // markdownUpdated is debounced; saving reads the document directly so the
  // last keystrokes are never lost.
  useImperativeHandle(ref, () => ({
    getMarkdown: () =>
      editorRef.current && readyRef.current ? editorRef.current.getMarkdown() : lastMarkdownRef.current,
  }));

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;

    const upload = async (file: File): Promise<string> => {
      try {
        if (!uploadRef.current) throw new Error('Image uploads are not available here.');
        return await uploadRef.current(file);
      } catch (error) {
        // Let the admin pick the same file again (the browser fires no change
        // event for an unchanged file input).
        root.querySelectorAll<HTMLInputElement>('input[type="file"]').forEach((input) => {
          input.value = '';
        });
        throw error;
      }
    };

    const editor = new CrepeBuilder({ root, defaultValue: initialMarkdown })
      .addFeature(blockEdit, {
        textGroup: { h1: null, h4: null, h5: null, h6: null },
        listGroup: { taskList: null },
        advancedGroup: { table: null, math: null },
      })
      .addFeature(toolbar)
      .addFeature(linkTooltip)
      .addFeature(listItem)
      .addFeature(placeholderFeature, { text: placeholder, mode: 'block' })
      .addFeature(imageBlock, {
        onUpload: upload,
        inlineOnUpload: upload,
        blockOnUpload: upload,
        blockCaptionPlaceholderText: 'Write image caption',
      });

    // Milkdown gives the editable area role="textbox" but no name; screen
    // readers announce it as "Post body, edit text, multi-line".
    editor.editor.config((ctx) => {
      ctx.update(editorViewOptionsCtx, (options) => ({
        ...options,
        attributes: { 'aria-label': 'Post body', 'aria-multiline': 'true' },
      }));
    });

    editor.on((listener) => {
      listener.markdownUpdated((_ctx, markdown, previous) => {
        lastMarkdownRef.current = markdown;
        if (markdown !== previous) onChangeRef.current(markdown);
      });
    });

    editorRef.current = editor;
    let disposed = false;
    const created = editor.create().then(
      () => {
        if (disposed) editor.destroy();
        else readyRef.current = true;
      },
      (error) => console.error('Failed to start the editor:', error),
    );

    return () => {
      disposed = true;
      readyRef.current = false;
      editorRef.current = null;
      created.then(() => editor.destroy()).catch(() => undefined);
    };
    // initialMarkdown/placeholder are read once on mount (remount to reload).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={rootRef} className="study-rich-editor" data-testid={testID} />;
});

export default StudyRichEditor;

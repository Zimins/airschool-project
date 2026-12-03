export interface StudyRichEditorProps {
  /** Markdown shown when the editor mounts. Remount (change `key`) to load another post. */
  initialMarkdown: string;
  /** Called with the document as Markdown after every change. */
  onChange: (markdown: string) => void;
  /**
   * Upload an image dropped, pasted or picked in the editor and resolve to its
   * public URL. Reject (with a message) to refuse the upload.
   */
  onUploadImage?: (file: File) => Promise<string>;
  placeholder?: string;
  testID?: string;
}

/** Read the current document directly (change events are debounced). */
export interface StudyRichEditorHandle {
  getMarkdown: () => string;
}

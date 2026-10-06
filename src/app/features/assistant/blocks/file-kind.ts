/** A file-type tile's kind (design-system §4): its glyph and its `--ct-file-<kind>-bg/fg` pair. */
export type FileKind =
  | 'pdf'
  | 'word'
  | 'sheet'
  | 'slides'
  | 'image'
  | 'video'
  | 'audio'
  | 'archive'
  | 'text'
  | 'email'
  | 'form';

const GLYPHS: Record<FileKind, string> = {
  pdf: 'picture_as_pdf',
  word: 'description',
  sheet: 'table_chart',
  slides: 'slideshow',
  image: 'image',
  video: 'movie',
  audio: 'audio_file',
  archive: 'folder_zip',
  text: 'article',
  email: 'mail',
  form: 'dynamic_form',
};

const BY_EXTENSION: Record<string, FileKind> = {
  pdf: 'pdf',
  doc: 'word',
  docx: 'word',
  odt: 'word',
  rtf: 'word',
  xls: 'sheet',
  xlsx: 'sheet',
  ods: 'sheet',
  csv: 'sheet',
  ppt: 'slides',
  pptx: 'slides',
  odp: 'slides',
  zip: 'archive',
  '7z': 'archive',
  tar: 'archive',
  gz: 'archive',
  rar: 'archive',
  txt: 'text',
  md: 'text',
  json: 'text',
  xml: 'text',
  html: 'text',
  js: 'text',
  ts: 'text',
  eml: 'email',
  msg: 'email',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  svg: 'image',
  mp4: 'video',
  mov: 'video',
  webm: 'video',
  mp3: 'audio',
  wav: 'audio',
  ogg: 'audio',
};

/**
 * The tile kind of a file, from its MIME type first and its extension second. A record without a
 * file is a form. An unknown file reads as text.
 */
export function fileKind(fileName: string | null, mimeType: string | null = null): FileKind {
  if (!fileName && !mimeType) return 'form';
  const mime = (mimeType ?? '').toLowerCase();
  if (mime === 'application/pdf') return 'pdf';
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  const extension = (fileName ?? '').toLowerCase().split('.').pop() ?? '';
  return BY_EXTENSION[extension] ?? 'text';
}

export function fileGlyph(kind: FileKind): string {
  return GLYPHS[kind];
}

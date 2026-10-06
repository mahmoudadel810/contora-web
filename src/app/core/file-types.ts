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

export interface FileTypeInfo {
  kind: FileKind;
  glyph: string;
  label: string;
}

export const FILE_TYPES = {
  pdf: { kind: 'pdf', glyph: 'picture_as_pdf', label: 'PDF document' },
  word: { kind: 'word', glyph: 'description', label: 'Word document' },
  sheet: { kind: 'sheet', glyph: 'table_chart', label: 'Spreadsheet' },
  slides: { kind: 'slides', glyph: 'slideshow', label: 'Presentation' },
  image: { kind: 'image', glyph: 'image', label: 'Image' },
  video: { kind: 'video', glyph: 'movie', label: 'Video' },
  audio: { kind: 'audio', glyph: 'audio_file', label: 'Audio file' },
  archive: { kind: 'archive', glyph: 'folder_zip', label: 'Archive' },
  text: { kind: 'text', glyph: 'article', label: 'Text document' },
  email: { kind: 'email', glyph: 'mail', label: 'Email' },
  form: { kind: 'form', glyph: 'dynamic_form', label: 'Form' },
} as const satisfies Record<FileKind, FileTypeInfo>;

export const TAG_TONES = [
  'pdf',
  'word',
  'sheet',
  'slides',
  'image',
  'video',
  'audio',
  'archive',
  'text',
  'email',
] as const satisfies readonly FileKind[];

const BY_MIME: Readonly<Record<string, FileKind>> = {
  'application/pdf': 'pdf',
  'application/msword': 'word',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'word',
  'application/vnd.oasis.opendocument.text': 'word',
  'application/rtf': 'word',
  'text/rtf': 'word',
  'application/vnd.ms-excel': 'sheet',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'sheet',
  'application/vnd.oasis.opendocument.spreadsheet': 'sheet',
  'text/csv': 'sheet',
  'application/vnd.ms-powerpoint': 'slides',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'slides',
  'application/vnd.oasis.opendocument.presentation': 'slides',
  'application/zip': 'archive',
  'application/x-zip-compressed': 'archive',
  'application/x-7z-compressed': 'archive',
  'application/x-tar': 'archive',
  'application/gzip': 'archive',
  'application/x-gzip': 'archive',
  'application/vnd.rar': 'archive',
  'application/x-rar-compressed': 'archive',
  'message/rfc822': 'email',
  'application/vnd.ms-outlook': 'email',
  'application/json': 'text',
  'application/xml': 'text',
  'text/xml': 'text',
  'text/html': 'text',
  'text/markdown': 'text',
  'text/javascript': 'text',
  'application/javascript': 'text',
};

const BY_EXTENSION: Readonly<Record<string, FileKind>> = {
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
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  svg: 'image',
  bmp: 'image',
  tif: 'image',
  tiff: 'image',
  heic: 'image',
  mp4: 'video',
  mov: 'video',
  webm: 'video',
  mkv: 'video',
  avi: 'video',
  mp3: 'audio',
  wav: 'audio',
  ogg: 'audio',
  m4a: 'audio',
  flac: 'audio',
  zip: 'archive',
  '7z': 'archive',
  tar: 'archive',
  gz: 'archive',
  tgz: 'archive',
  rar: 'archive',
  txt: 'text',
  md: 'text',
  json: 'text',
  xml: 'text',
  html: 'text',
  htm: 'text',
  js: 'text',
  ts: 'text',
  eml: 'email',
  msg: 'email',
};

const MEDIA_PREFIXES: readonly [string, FileKind][] = [
  ['image/', 'image'],
  ['video/', 'video'],
  ['audio/', 'audio'],
];

export function fileExtension(fileName: string | null | undefined): string {
  if (!fileName) return '';
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0 || dot === fileName.length - 1) return '';
  return fileName.slice(dot + 1).toLowerCase();
}

export function fileKind(mime: string | null | undefined, fileName?: string | null): FileKind {
  const type = (mime ?? '').split(';')[0].trim().toLowerCase();
  if (!type && !fileName) return 'form';
  const exact = BY_MIME[type];
  if (exact) return exact;
  for (const [prefix, kind] of MEDIA_PREFIXES) if (type.startsWith(prefix)) return kind;
  const byExtension = BY_EXTENSION[fileExtension(fileName)];
  if (byExtension) return byExtension;
  return 'text';
}

export function fileTypeOf(
  mime: string | null | undefined,
  fileName?: string | null,
): FileTypeInfo {
  return FILE_TYPES[fileKind(mime, fileName)];
}

const DEFAULT_BADGE: Readonly<Record<Exclude<FileKind, 'form'>, string>> = {
  pdf: 'PDF',
  word: 'DOC',
  sheet: 'XLS',
  slides: 'PPT',
  image: 'IMG',
  video: 'VID',
  audio: 'AUD',
  archive: 'ZIP',
  text: 'TXT',
  email: 'EML',
};

export function extensionBadge(kind: FileKind, fileName?: string | null): string {
  if (kind === 'form') return 'Form';
  const extension = fileExtension(fileName);
  if (extension && extension.length <= 4) return extension.toUpperCase();
  return DEFAULT_BADGE[kind];
}

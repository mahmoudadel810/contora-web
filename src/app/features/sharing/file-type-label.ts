const LABELS: Readonly<Record<string, string>> = {
  'application/pdf': 'PDF',
  'application/json': 'JSON',
  'application/xml': 'XML',
  'text/xml': 'XML',
  'text/csv': 'CSV',
  'text/html': 'HTML',
  'text/markdown': 'Markdown',
  'text/plain': 'Text',
  'application/zip': 'ZIP archive',
  'image/jpeg': 'JPEG image',
  'image/svg+xml': 'SVG image',
  'image/webp': 'WebP image',
  'application/msword': 'Word document',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word document',
  'application/vnd.ms-excel': 'Excel spreadsheet',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel spreadsheet',
  'application/vnd.ms-powerpoint': 'PowerPoint presentation',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation':
    'PowerPoint presentation',
};

export function fileTypeLabel(mimeType: string | null | undefined): string {
  const type = (mimeType ?? '').split(';')[0].trim().toLowerCase();
  if (!type) return '';
  if (Object.hasOwn(LABELS, type)) return LABELS[type];
  const [group, subtype] = type.split('/');
  if (group === 'image' && subtype && /^[a-z0-9.-]+$/.test(subtype)) {
    return `${subtype.toUpperCase()} image`;
  }
  if (group === 'text') return 'Text';
  return type;
}

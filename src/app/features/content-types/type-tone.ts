export const TYPE_TONES = [
  'form',
  'word',
  'sheet',
  'slides',
  'image',
  'audio',
  'archive',
  'email',
  'video',
  'text',
] as const;

export type TypeTone = (typeof TYPE_TONES)[number];

export function typeTone(id: string): TypeTone {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return TYPE_TONES[hash % TYPE_TONES.length];
}

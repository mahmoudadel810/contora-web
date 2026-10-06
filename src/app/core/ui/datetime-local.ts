const pad = (n: number) => String(n).padStart(2, '0');

export function utcToLocalInput(iso: string): string {
  const date = new Date(iso);
  if (iso === '' || Number.isNaN(date.getTime())) return '';
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return `${day}T${time}${date.getSeconds() ? `:${pad(date.getSeconds())}` : ''}`;
}

export function localInputToUtc(local: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(local)) return null;
  const date = new Date(local);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().replace('.000Z', 'Z');
}

const storedUtc = new WeakMap<object, string>();

export function rememberStoredUtc(control: object, iso: string): void {
  storedUtc.set(control, iso);
}

export function utcForSave(control: object, local: string): string | null {
  const stored = storedUtc.get(control);
  if (stored !== undefined && local !== '' && utcToLocalInput(stored) === local) return stored;
  return localInputToUtc(local);
}

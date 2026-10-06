const SHARE_TOKEN = /^[A-Za-z0-9_-]{43}$/;

export function tokenFromHash(hash: string): string | null {
  const token = hash.startsWith('#') ? hash.slice(1) : hash;
  return SHARE_TOKEN.test(token) ? token : null;
}

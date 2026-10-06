export function returnUrlOf(url: string | null | undefined): string | undefined {
  const withoutFragment = (url ?? '').split('#')[0];
  return withoutFragment && withoutFragment !== '/' ? withoutFragment : undefined;
}

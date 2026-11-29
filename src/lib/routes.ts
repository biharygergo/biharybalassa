import map from '../data/routes.json' with { type: 'json' };
import type { Language } from '../content/schema';

// Content uses stable English IDs; only this map defines public URLs.
export const routeMap: Record<string, Partial<Record<Language, string>>> = map;
const aliases = new Map<string, string>();
for (const [id, translations] of Object.entries(routeMap)) {
  for (const [lang, path] of Object.entries(translations)) {
    const previous = `${lang === 'hu' ? '/' : `/${lang}/`}${id === 'home' ? '' : `${id}/`}`;
    aliases.set(previous, path);
  }
}
export function localizePath(value: string): string {
  const match = value.match(/^([^?#]*)(.*)$/)!;
  return (aliases.get(match[1]) ?? match[1]) + match[2];
}
export function localizeContent<T>(value: T): T {
  if (typeof value === 'string') return localizePath(value) as T;
  if (Array.isArray(value)) return value.map(localizeContent) as T;
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, localizeContent(item)]),
    ) as T;
  return value;
}
export function pageId(path: string): string {
  return (
    Object.entries(routeMap).find(([, translations]) =>
      Object.values(translations).includes(path),
    )?.[0] ?? path
  );
}
const navigation = [
  'home',
  'about',
  'team',
  'news',
  'contact',
  'careers',
  'expertise',
] as const;
export const routes = Object.fromEntries(
  (['hu', 'en', 'de'] as const).map((lang) => [
    lang,
    {
      ...Object.fromEntries(navigation.map((id) => [id, routeMap[id][lang]!])),
      network: routeMap.telfa[lang]!,
    },
  ]),
) as Record<Language, Record<(typeof navigation)[number] | 'network', string>>;

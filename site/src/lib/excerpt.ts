const MARKDOWN: [RegExp, string][] = [
  [/!\[[^\]]*\]\([^)]*\)/g, ''],
  [/<[^>]+>/g, ''],
  [/\[([^\]]*)\]\([^)]*\)/g, '$1'],
  [/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, ''],
  [/^\s*([-*_]\s*){3,}$/gm, ''],
  [/[*_~`]/g, ''],
  [/\s+/g, ' '],
];

export function excerpt(description: string, body: string, max = 90): string {
  const text = description.trim() || MARKDOWN.reduce((s, [re, to]) => s.replace(re, to), body).trim();
  const chars = [...text];
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : text;
}

export const cellMeta = (date: string, cameras: readonly string[]) => [date, cameras.join(' / ')].filter(Boolean).join(' · ');

import { getLocale, resolveLocale, saveLang, tr, type Lang, type Locale } from "./i18n";
import { LOCALE_NAME, LOCALE_SHORT } from "./locales/names";

export const LANG_ORDER: Lang[] = ["system", "zh", "en"];

export function langLabel(l: Lang, sys: string | undefined): string {
  return l === "system" ? tr("跟系統（目前是 {cur}）", { cur: LOCALE_NAME[resolveLocale("system", sys)] }) : LOCALE_NAME[l];
}

export function localeShort(): string {
  return LOCALE_SHORT[getLocale()];
}

export function needsReload(v: Lang, sys: string | undefined, cur: Locale): boolean {
  return resolveLocale(v, sys) !== cur;
}

export const sysLang = () => globalThis.navigator?.language;

export function switchLang(v: Lang) {
  saveLang(v);
  if (needsReload(v, sysLang(), getLocale())) location.reload();
}

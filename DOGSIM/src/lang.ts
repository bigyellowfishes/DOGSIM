// Two languages: Brazilian Portuguese (the default, for the game's main audience) and English.
// Text in the code is written as t('English', 'Português'); data tables carry both. The choice is
// saved with your profile.

export type Lang = 'pt' | 'en'
let lang: Lang = 'pt'
const listeners: (() => void)[] = []

export function getLang(): Lang {
  return lang
}

export function setLang(l: Lang) {
  if (l === lang) return
  lang = l
  listeners.forEach((f) => f())
}

export function onLangChange(f: () => void) {
  listeners.push(f)
}

/** Picks the line for the current language. */
export function t(en: string, pt: string): string {
  return lang === 'pt' ? pt : en
}

/** Text kept in both languages. */
export type Bi = { en: string; pt: string }
export const bi = (en: string, pt: string): Bi => ({ en, pt })
export const tr = (b: Bi) => (lang === 'pt' ? b.pt : b.en)

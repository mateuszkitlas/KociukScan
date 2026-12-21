// The page's languages: English and Polish. Texts are written in English in the code; a dictionary (English text → its
// translation; what it has not stays English) puts them in the language chosen: what is drawn, by client/translate.ts
// (every text node, title, placeholder and aria-label as it appears: nothing to wrap), what is not drawn (the page's
// title, a confirm's question) by `t(text)`. A text with values in it is a pattern: "Hide {name}" in the dictionary
// matches "Hide Files", its values themselves translated if the dictionary has them (patterns too; the pattern saying
// most of a text is tried first). A count's words (client/format.ts `count`) are looked up as "one|few|many" and chosen
// by the language's plural rule. The language is chosen per device (`languageItem` in ui/viewMenu.ts), at first the
// browser's. An app adds its dictionary at its start (`addDictionary`), before `installTranslation`;
// `dictionaryProblems` checks it in its tests. A dictionary may be given as what loads it (`() =>
// import("./i18n/pl.ts").then((m) => m.PL)`: a part of the bundle of its own), so a page loads only its language's: the
// app waits for it before it first draws (`await loadLanguage()`), and a language chosen later is switched to once its
// dictionaries have come.
import {useSyncExternalStore} from "react";
import {appKey} from "./server.ts";

export type Language = "en" | "pl";

/** the languages, each by its own name */
export const LANGUAGES: {id: Language; name: string}[] = [
  {id: "en", name: "English"},
  {id: "pl", name: "Polski"},
];

/** English text → its translation */
export type Dictionary = Record<string, string>;

const dictionaries: Record<Language, Dictionary> = {en: {}, pl: {}};

/** what loads a dictionary (a part of the bundle of its own) */
export type DictionaryLoader = () => Promise<Dictionary>;
/** each language's dictionaries still to come; `under`: what the language has already wins over it */
const loaders: Record<Language, {load: DictionaryLoader; under: boolean}[]> = {en: [], pl: []};
/** each language's dictionaries being loaded now */
const running: Partial<Record<Language, Promise<void>>> = {};
/** the languages whose dictionaries are on their way */
const coming = new Set<Language>();

/** whether a language's dictionaries are all here (none to load, none on their way) */
export const languageLoaded = (which: Language) => !loaders[which].length && !coming.has(which);

const merge = (language: Language, dictionary: Dictionary, under: boolean) => {
  dictionaries[language] = under
    ? {...dictionary, ...dictionaries[language]}
    : Object.assign(dictionaries[language], dictionary);
  patterns[language] = null;
  found.clear();
};

/**
 * an app's (or the kit's) translations into a language, added to what it has — or what loads them, when the
 * language is first wanted (`loadLanguage`). `under`: what the language has (an app's own translation) wins
 */
export const addDictionary = (language: Language, dictionary: Dictionary | DictionaryLoader, under = false) => {
  if (typeof dictionary === "function") loaders[language].push({load: dictionary, under});
  else merge(language, dictionary, under);
};

/**
 * a language's dictionaries still to come (the one chosen when none is named), loaded; done at once when there are
 * none. One that cannot be loaded is left out (its texts stay English)
 */
export const loadLanguage = (which: Language = language): Promise<void> => {
  const going = running[which];
  if (going) return going;
  if (!loaders[which].length) return Promise.resolve();
  coming.add(which);
  const done = (async () => {
    // what is added meanwhile comes too
    while (loaders[which].length) {
      const waiting = loaders[which].splice(0);
      const got = await Promise.all(waiting.map(({load}) => load().catch((): Dictionary => ({}))));
      got.forEach((dictionary, i) => merge(which, dictionary, waiting[i].under));
    }
    coming.delete(which);
    delete running[which];
    // came after the language was chosen (or the translation installed): drawn again
    if (language === which) for (const listener of listeners) listener();
  })();
  running[which] = done;
  return done;
};

/** the texts translated lately in the language chosen (a text drawn again and again is looked up once) */
const found = new Map<string, string | null>();
const FOUND_MAX = 5000;

/** each language's patterns (texts with {names}), made when first wanted */
const patterns: Record<Language, {match: RegExp; names: string[]; to: string; fixed: number}[] | null> = {
  en: null,
  pl: null,
};
const escape = (text: string) => text.replace(/[.*+?^$()|[\]\\]/g, "\\$&");
const patternsOf = (language: Language) =>
  (patterns[language] ??= Object.entries(dictionaries[language])
    .filter(([english]) => /\{\w+\}/.test(english))
    .map(([english, to]) => {
      const names: string[] = [];
      const source = english
        .split(/(\{\w+\})/)
        .map((part) => {
          const name = /^\{(\w+)\}$/.exec(part)?.[1];
          if (!name) return escape(part);
          names.push(name);
          return "(.+?)";
        })
        .join("");
      return {match: new RegExp(`^${source}$`, "s"), names, to, fixed: english.replace(/\{\w+\}/g, "").length};
    })
    // the one that says most of a text first: "{name}: drag it…; × hides it" before "{name}: drag it…"
    .sort((a, b) => b.fixed - a.fixed));

/** a text's core put in by `put`, the spaces around it kept (as it is when `put` has nothing) */
const spaced = (text: string, put: (core: string) => string | null) => {
  const core = text.trim();
  const shown = core ? put(core) : null;
  if (shown === null) return text;
  const start = text.length - text.trimStart().length;
  return text.slice(0, start) + shown + text.slice(start + core.length);
};

/** a whole text (no spaces around it) in the language chosen, or null when it has none */
const lookUp = (core: string): string | null => {
  const own = dictionaries[language][core];
  if (own !== undefined) return own;
  if (!/[A-Za-z]/.test(core)) return null;
  for (const {match, names, to} of patternsOf(language)) {
    const parts = match.exec(core);
    if (!parts) continue;
    // each value translated as a text of its own (a note in "{state} — the server's address" is a pattern too); a
    // value is shorter than the text, so this ends
    return names.reduce((all, name, i) => all.replace(`{${name}}`, () => spaced(parts[i + 1], lookUp)), to);
  }
  return null;
};

/**
 * a text as the language chosen has it: the dictionary's own, else a pattern's (its values translated too), else as
 * it is; the spaces around it kept
 */
export const translated = (text: string): string =>
  language === "en"
    ? text
    : spaced(text, (core) => {
        let shown = found.get(core);
        if (shown === undefined) {
          shown = lookUp(core);
          if (found.size >= FOUND_MAX) found.clear();
          found.set(core, shown);
        }
        return shown;
      });

const isLanguage = (value: unknown): value is Language => LANGUAGES.some((language) => language.id === value);

const storageKey = () => appKey("language");

/** this browser's: the first of its languages that is one of ours, else English */
const ofBrowser = (): Language => {
  if (typeof navigator === "undefined") return "en";
  const codes = (navigator.languages ?? [navigator.language]).map((tag) => tag?.split("-")[0].toLowerCase());
  return codes.find(isLanguage) ?? "en";
};

const kept = (): Language | null => {
  try {
    const value = typeof localStorage === "undefined" ? null : localStorage.getItem(storageKey());
    return isLanguage(value) ? value : null;
  } catch {
    return null;
  }
};

let language: Language = kept() ?? ofBrowser();
const listeners = new Set<() => void>();

export const getLanguage = () => language;

/** the last language asked for: one asked for while another's dictionaries come wins */
let wanted: Language | null = null;

/** the language chosen (kept on this device); everything drawn again in it, once its dictionaries have come */
export const setLanguage = (next: Language) => {
  wanted = next;
  if (loaders[next].length || running[next]) {
    void loadLanguage(next).then(() => wanted === next && switchTo(next));
    return;
  }
  switchTo(next);
};

const switchTo = (next: Language) => {
  if (next === language) return;
  language = next;
  found.clear();
  try {
    localStorage.setItem(storageKey(), next);
  } catch {
    // no storage: for this page only
  }
  for (const listener of listeners) listener();
};

/** told each time the language changes; gives what stops it */
export const onLanguage = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** the language now, in a component: drawn again when it changes */
export const useLanguage = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => language,
    () => language,
  );

/** what a language's dictionary has now (the kit's own put under an app's) */
export const dictionaryOf = (language: Language): Dictionary => ({...dictionaries[language]});

/** a text in the language chosen (one not drawn: drawn ones are translated as they appear): with `values`, the
 * dictionary's own filled in by them ({names}); without, as `translated` (a pattern's too) */
export const t = (text: string, values?: Record<string, string | number>): string => {
  if (!values) return translated(text);
  const shown = language === "en" ? text : (ownOf(text) ?? text);
  return shown.replace(/\{(\w+)\}/g, (all, name: string) => (name in values ? String(values[name]) : all));
};

/** a text's own translation (not a pattern's) in the language chosen */
const ownOf = (text: string): string | undefined => dictionaries[language][text];

/** which of a count's three words: one, few (2–4 in Slavic languages), many; by the rule of the language they are in
 * (the one chosen when none is named) */
export const pluralForm = (n: number, which: Language = language): 0 | 1 | 2 => {
  const rule = new Intl.PluralRules(which).select(n);
  return rule === "one" ? 0 : rule === "few" ? 1 : 2;
};

/** a count's three words in the language chosen ("tag|tags|tags" in the dictionary: "tag|tagi|tagów"), else as
 * given; with the language whose plural rule chooses one (`pluralForm`) */
export const countWords = (forms: [string, string, string]): {words: [string, string, string]; language: Language} => {
  const words = language === "en" ? undefined : ownOf(forms.join("|"))?.split("|");
  return {words: words?.length === 3 ? (words as [string, string, string]) : forms, language};
};

/** what is wrong with a set of dictionaries (one per language), for an app's test: a text one language has and
 * another not, a translation without its pattern's {names}, a count without its three words, a language's own name
 * (never translated) */
export const dictionaryProblems = (set: Partial<Record<Language, Dictionary>>): string[] => {
  const problems: string[] = [];
  const all = new Set(Object.values(set).flatMap((dictionary) => Object.keys(dictionary ?? {})));
  const names = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join(" ");
  for (const [language, dictionary = {}] of Object.entries(set)) {
    for (const english of all) {
      const to = dictionary[english];
      if (to === undefined) problems.push(`${language}: no “${english}”`);
      else if (names(to) !== names(english)) problems.push(`${language}: “${english}” → “${to}”: not its {names}`);
      else if (/^[^|\s]+(\|[^|\s]+){2}$/.test(english) && to.split("|").length !== 3)
        problems.push(`${language}: “${english}” → “${to}”: not three words`);
    }
  }
  for (const {name} of LANGUAGES) if (all.has(name)) problems.push(`“${name}” is a language's own name`);
  return problems;
};

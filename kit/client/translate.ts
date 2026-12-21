// The page shown in the language chosen (client/i18n.ts) without each text wrapped in `t`: what is drawn is watched
// (a MutationObserver over the whole document) and every text node, title, placeholder and aria-label whose text is in
// the dictionary is put in its translation as it appears; its English kept beside it, so another language (or English
// again) puts it anew. A text that is several (a count and its word) is the code's to make with `t` or `count`; one
// made of a known text and values matches a dictionary pattern ("Hide {name}"). What is the user's own — names,
// file names — is left alone where it is marked `translate="no"` (the HTML attribute), and so are fields'
// values. Installed once by an app at its start (`installTranslation`), after its dictionaries are added.
import {addDictionary, getLanguage, loadLanguage, onLanguage, translated} from "./i18n.ts";

const ATTRIBUTES = ["title", "placeholder", "aria-label", "data-tip"];

/** each node's or attribute's English, and what was last put there */
const textOf = new WeakMap<Text, {english: string; shown: string}>();
const attributesOf = new WeakMap<Element, Map<string, {english: string; shown: string}>>();

/** what is the user's own, or code: not translated (a field's typed text is its own too — a textarea's text — but its
 * placeholder, title and label are the app's) */
const leftAlone = (element: Element | null) => !element || element.closest('[translate="no"], script, style') !== null;
const textLeftAlone = (element: Element | null) => leftAlone(element) || element!.closest("textarea") !== null;

/** a text node in the language chosen (its English kept); one the code changed since: its new English taken */
const putText = (node: Text) => {
  const known = textOf.get(node);
  // in English, only what was once in another language has anything to do
  if (!known && getLanguage() === "en") return;
  const now = node.data;
  const english = known && now === known.shown ? known.english : now;
  if (!english.trim() || textLeftAlone(node.parentElement)) return;
  const shown = translated(english);
  textOf.set(node, {english, shown});
  if (shown !== now) node.data = shown;
};

const putAttribute = (element: Element, name: string) => {
  const now = element.getAttribute(name);
  let kept = attributesOf.get(element);
  if (now === null || (!kept && getLanguage() === "en") || leftAlone(element)) return;
  // one made from another as it was shown (ui/Tooltip.tsx: the title moved to data-tip, and to aria-label): its English
  const known = kept?.get(name) ?? [...(kept?.values() ?? [])].find((other) => other.shown === now);
  const english = known && now === known.shown ? known.english : now;
  const shown = translated(english);
  if (!kept) attributesOf.set(element, (kept = new Map()));
  kept.set(name, {english, shown});
  if (shown !== now) element.setAttribute(name, shown);
};

/** everything under a node put in the language chosen */
const putAll = (root: Node) => {
  if (root.nodeType === Node.TEXT_NODE) return putText(root as Text);
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let node: Node | null = root; node; node = walker.nextNode()) {
    if (node.nodeType === Node.TEXT_NODE) putText(node as Text);
    else if (node.nodeType === Node.ELEMENT_NODE)
      for (const name of ATTRIBUTES) if ((node as Element).hasAttribute(name)) putAttribute(node as Element, name);
  }
};

/** what a text node says in English (as the code wrote it), whatever the language shown */
const englishOf = (node: Text) => {
  const known = textOf.get(node);
  return known && known.shown === node.data ? known.english : node.data;
};

/** an element's text in English, as `textContent` would be */
export const englishText = (element: Element | null | undefined): string | null => {
  if (!element) return null;
  if (typeof document === "undefined") return element.textContent;
  let text = "";
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) text += englishOf(node as Text);
  return text;
};

/** an attribute's English (a title, an aria-label), whatever the language shown */
export const englishAttribute = (element: Element, name: string): string | null => {
  const now = element.getAttribute(name);
  const known = attributesOf.get(element)?.get(name);
  return known && now === known.shown ? known.english : now;
};

let installed = false;

/** the page watched and put in the language chosen, now and whenever it changes */
let kitAdded = false;
/** the kit's own texts, under the app's (an app's own translation of one of them wins), each language's a part of
 * the bundle of its own, loaded when the language is wanted (client/i18n.ts `loadLanguage`) */
export const addKitDictionaries = () => {
  if (kitAdded) return;
  kitAdded = true;
  addDictionary("pl", () => import("../i18n/pl.ts").then((m) => m.KIT_PL), true);
};

export const installTranslation = () => {
  if (installed || typeof document === "undefined") return;
  installed = true;
  addKitDictionaries();
  // the language chosen: its own at once (an app waits for them before it draws: `await loadLanguage()`)
  void loadLanguage();
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "characterData") putText(record.target as Text);
      else if (record.type === "attributes") putAttribute(record.target as Element, record.attributeName!);
      else for (const node of record.addedNodes) putAll(node);
    }
    // what was just put in is not looked at again (nothing else changes the page while this runs)
    observer.takeRecords();
  });
  observer.observe(document, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ATTRIBUTES,
  });
  // the page's language (an app not translated yet keeps its own)
  document.documentElement.lang = getLanguage();
  if (getLanguage() !== "en") putAll(document.body);
  onLanguage(() => {
    document.documentElement.lang = getLanguage();
    putAll(document.body);
  });
};

// What a searched menu offers for what is typed: the options that have it, those starting with it first;
// and whether what is typed is new (then it is offered to be used as it is). Pure, for the unit tests.

export type ComboOption = {value: string; hint?: string};

/** small letters without marks ("Łódź" and "lodz" alike); an app may give its own (another alphabet folded too) */
export const plainFold = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").replace(/ł/gi, "l").toLowerCase().trim();

export const comboChoices = (
  options: (string | ComboOption)[],
  typed: string,
  fold: (text: string) => string = plainFold,
): {shown: ComboOption[]; isNew: boolean} => {
  const all = options.map((o) => (typeof o === "string" ? {value: o} : o));
  const query = fold(typed);
  if (!query) return {shown: all, isNew: false};
  const starts: ComboOption[] = [];
  const within: ComboOption[] = [];
  let exact = false;
  for (const option of all) {
    const folded = fold(option.value);
    if (folded === query) exact = true;
    if (folded.startsWith(query)) starts.push(option);
    else if (folded.includes(query) || (option.hint && fold(option.hint).includes(query))) within.push(option);
  }
  return {shown: [...starts, ...within], isNew: !exact};
};

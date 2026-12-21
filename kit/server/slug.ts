// A name as one path segment, so that an app's or a site's default address reads as its name: Polish letters
// without their marks, words joined by "-".

/** "Żółta książka" → "zolta-ksiazka"; "" when nothing of it is left */
export const toSlug = (name: string): string =>
  name
    .replace(/ł/g, "l")
    .replace(/Ł/g, "L")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");

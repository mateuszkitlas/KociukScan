// Run by the pre-commit hook on the staged files: ESLint's fixes go into the commit; an error (not a warning) stops it,
// and so does a type error, looked for in the whole project, as a changed file can break another.
export default {
  "*.{js,mjs,cjs,jsx,ts,tsx,json,css}": "eslint --fix --no-warn-ignored",
  "*.{js,mjs,cjs,jsx,ts,tsx,json}": () => "tsc --noEmit",
};

// The apps' ESLint config (TS, React, JSON, CSS; Prettier through it). Every rule is a warning, so only real errors
// (syntax, a crashed rule) stop a commit; keep an app at no warnings all the same. An app's eslint.config.mjs:
//   import {appEslint} from "./kit/config/eslint.mjs";
//   export default appEslint({ignores: ["public/vendor/**"]});
// `.dev/` (the dev server's lock and logs) and `data/` (the server's files) are never linted, nor `.claude/`
// (Claude Code's worktrees: other checkouts, each linted in itself).
// The lint script keeps ESLint's cache (`--cache --cache-strategy content --cache-location node_modules/.cache/eslint/`):
// a lint again in the same checkout looks again only at what changed.
import {defineConfig, globalIgnores} from "eslint/config";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import globals from "globals";
import jsonc from "eslint-plugin-jsonc";
import prettierRecommended from "eslint-plugin-prettier/recommended";
import css from "@eslint/css";

/** every rule of these configs as a warning (those turned off stay off) */
export const asWarnings = (configs) =>
  configs.map((config) => ({
    ...config,
    ...(config.rules && {
      rules: Object.fromEntries(
        Object.entries(config.rules).map(([name, setting]) => {
          if (setting === "off" || setting === 0) {
            return [name, setting];
          }

          return [name, Array.isArray(setting) ? ["warn", ...setting.slice(1)] : "warn"];
        }),
      ),
    }),
  }));

const codeFiles = ["**/*.{js,mjs,cjs,jsx,ts,tsx}"];
const jsonFiles = ["**/*.json", "**/*.json5", "**/*.jsonc"];

/** configs whose rules come with no `files` would run on every file (and crash on CSS or JSON): kept to `files` */
export const only = (files, configs) =>
  configs.map((config) => (config.rules && !config.files ? {...config, files} : config));

/** the config, with more paths to leave out (`ignores`) */
export const appEslint = ({ignores = []} = {}) =>
  defineConfig([
    globalIgnores(["dist/**", "**/node_modules/**", ".dev/**", "data/**", ".claude/**", ...ignores]),
    {
      files: codeFiles,
      languageOptions: {
        globals: {...globals.browser, ...globals.node},
        // the app's folder (ESLint runs there): with the kit in it, typescript-eslint sees two tsconfig.json and
        // would not pick one
        parserOptions: {tsconfigRootDir: process.cwd()},
      },
    },
    ...only(codeFiles, asWarnings(tseslint.configs.recommended)),
    // `const {gone, ...rest} = o` drops a key
    {files: codeFiles, rules: {"@typescript-eslint/no-unused-vars": ["warn", {ignoreRestSiblings: true}]}},
    ...only(
      codeFiles,
      asWarnings([reactHooks.configs.flat["recommended-latest"] ?? reactHooks.configs.flat.recommended]),
    ),
    ...only(codeFiles, asWarnings([reactRefresh.configs.vite])),
    ...only(jsonFiles, asWarnings(jsonc.configs["flat/recommended-with-json"])),
    ...only(jsonFiles, asWarnings(jsonc.configs["flat/prettier"])),
    ...asWarnings([prettierRecommended]),
    {
      files: ["**/*.css"],
      language: "css/css",
      plugins: {css},
      extends: ["css/recommended"],
      rules: {
        // the variables are defined in kit/css/colors-fonts.css and kit/css/base.css, which a module cannot see
        "css/no-invalid-properties": ["error", {allowUnknownVariables: true}],
        // tools for current browsers (Chromium and Firefox, on the desktop and Android): newly available features
        // are fine, and these, which they have, though not every browser yet
        "css/use-baseline": [
          "warn",
          {
            available: "newly",
            allowProperties: ["user-select", "accent-color", "overscroll-behavior", "resize", "field-sizing"],
            allowPropertyValues: {"font-family": ["ui-monospace"]},
            allowSelectors: ["selection"],
          },
        ],
      },
    },
  ]);

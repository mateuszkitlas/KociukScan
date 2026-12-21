// What kit/server/app.ts's `appPlugin` gives the page
interface ImportMetaEnv {
  /** the app's name (package.json "appKit"), checked at the address the page talks to (kit/client/server.ts) */
  readonly APP_KIT_NAME?: string;
  /** the app's development checkout (its title and icons say DEV), not the one in use */
  readonly APP_KIT_DEV?: boolean;
}

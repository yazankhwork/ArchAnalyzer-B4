/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Address of the API. Default: http://localhost:4000 */
  readonly VITE_API_URL?: string;
  /** Comma-separated services that answer with example data: auth, projects, analyses. */
  readonly VITE_STAND_IN?: string;
}

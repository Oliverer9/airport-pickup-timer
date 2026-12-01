/**
 * When may the app use mock data instead of a live API?
 *
 * Only while developing (`npm run dev`) and in tests. The public site
 * (`npm run build` + `npm start`, and every Vercel deployment) always runs
 * with NODE_ENV=production, so it only ever shows live data. If a key is
 * missing there, the API client throws and the page shows an error state,
 * never invented data.
 */
export function mocksAllowed(): boolean {
  return process.env.NODE_ENV !== "production";
}

/**
 * Use mock data when mocks are allowed and either the key is missing or the
 * service's *_MOCK flag is "1" (to save API calls while working).
 */
export function shouldUseMock(key: string | undefined, mockFlag: string | undefined): boolean {
  return mocksAllowed() && (!key || mockFlag === "1");
}

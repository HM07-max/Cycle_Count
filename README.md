# Cycle Count

## Free GitHub Pages deployment

After enabling **Settings → Pages → Build and deployment → GitHub Actions** and pushing to `main`, the app is published at:

**Mobile / app URL:** <https://hm07-max.github.io/Cycle_Count/>

To enable Google sign-in, add the Firebase Web app configuration as repository Actions **variables** (recommended for public web config) or **secrets**. The workflow checks secrets first, then variables, and inserts the values at build time:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_APP_ID`

The browser app does not use Gemini or require Google AI Studio billing. Firebase web configuration is visible to users of a browser app; restrict its API key by HTTP referrer in Google Cloud and limit enabled APIs.

### Google OAuth setup

In Google Cloud Console → **APIs & Services → Credentials** → the OAuth 2.0 Web client:

- Add `https://hm07-max.github.io` under **Authorized JavaScript origins** (origins contain no repository path).
- Keep/add the exact Firebase Auth handler URI `https://<VITE_FIREBASE_AUTH_DOMAIN>/__/auth/handler` under **Authorized redirect URIs**. Use the handler URL shown by Firebase Authentication; do not substitute the Pages URL.
- In Firebase Authentication → **Settings → Authorized domains**, add `hm07-max.github.io`.

For a custom domain, add its HTTPS origin and Firebase-authorized domain too, and set the repository Actions variable `VITE_BASE_PATH` to `/`. Without that variable, GitHub Pages uses `/Cycle_Count/`; a root/custom-domain build uses `/`.

### QA and production spreadsheets

Keep QA spreadsheets in a separate QA folder and use only QA accounts/data for provisioning and test runs. Never point QA workflows at production sheets. For production, use the restricted Apps Script `/exec` integration and production access controls; direct Sheets API mode is for isolated QA.

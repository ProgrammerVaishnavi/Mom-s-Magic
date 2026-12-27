# Mom's Magic — Landing Page Setup

## Google Sign-In Configuration

Both `login.html` and `signup.html` use **Google Identity Services** (`https://accounts.google.com/gsi/client`).

### 1. Where to paste your Google OAuth Client ID
If you ever need to update the Client ID, replace it in **both** places inside `login.html` and `signup.html`:

1. The `GOOGLE_CLIENT_ID` constant at the top of the `<script>` tag:
   ```js
   // Replace with your Google OAuth Client ID.
   const GOOGLE_CLIENT_ID = "YOUR_GOOGLE_CLIENT_ID";
   ```
2. The `data-client_id` attribute on `<div id="g_id_onload">`.

Currently configured with the public **Web Client ID** extracted from your `client_secret_*.json` file:
`5009906061-12q3vpok9oksn10ua2h08967qhrb9i4d.apps.googleusercontent.com`

### 2. Important Security Note — Do NOT load `client_secret_*.json` in the browser
Your `client_secret_*.json` file contains a **private `client_secret`**. Frontend JavaScript must **never** fetch or read that file, and it must **never** be copied into `landing-page/` or deployed to a public website (or committed to Git). Only the **public `client_id`** belongs in client-side HTML/JS.

### 3. Authorized JavaScript Origins (required to fix "origin not allowed")
Your OAuth JSON file currently has no `javascript_origins` configured. In **Google Cloud Console**:

1. Go to **APIs & Services → Credentials**.
2. Open your OAuth 2.0 Web Client ID (`5009906061-12q3vpok9oksn10ua2h08967qhrb9i4d...`).
3. Under **Authorized JavaScript origins**, add:
   - `http://localhost:8080`
   - `http://localhost`
4. Save your changes (changes can take a few minutes to propagate).
5. When deploying to a live domain later, add that exact HTTPS origin too (e.g., `https://yourdomain.com`).

### 4. Production Verification Note
`handleGoogleCredential(response)` currently decodes the JWT on the frontend and stores `{ name, email, picture }` in `localStorage` under `"momsMagicUser"` as a **frontend-only demo**. Before going to production, send `response.credential` to a backend server and verify its signature and claims with Google's official library.

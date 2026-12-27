# Mom's Magic: Agent Rules

## Project
Homestyle meal and daily tiffin ordering site for students and hostel/PG residents in India.
Read `progress.md` before any task. It describes the current code.

## Stack
- Frontend: plain HTML, CSS and vanilla JavaScript in `landing-page/`. No framework, no bundler.
- Frontend Hosting: Vercel (static site, output directory `landing-page/` only via `vercel.json`).
- Backend: Node.js + Express API in `backend/`, hosted on Render (`render.yaml`).
- Database & Auth: Supabase (Postgres, Auth, Row Level Security, database RPC functions in `supabase/`).
- Contact form: keep Web3Forms.
- Payments: Cash on Delivery for version 1.

## Working rules
1. Do one phase at a time. Show a short plan and wait for my approval before editing.
2. Keep the current design, layout and mobile behaviour unless I ask for a change.
3. Change only what the phase needs. Do not rewrite working files.
4. Ask me if something is unclear. Do not invent prices, areas, policies or contact details.
5. I am not a programmer. Give exact click-by-click steps for anything I must do in a dashboard.
6. Test your work, say what you tested and what you could not test.
7. After each phase, update `progress.md` and suggest a Git commit message.

## Security rules (never break)
- Never commit, print or deploy `client_secret_*.json`, passwords or private keys.
- The Supabase service role key must never appear in `landing-page/`.
  Only the project URL and publishable (anon) key may be there.
- Enable Row Level Security on every table. Users see only their own data.
- Calculate prices and totals on the server. Never trust values from the browser.
- Check admin rights in the database, not just by hiding buttons.
- Users must not be able to change their own role, order status or payment status.
- Escape user-entered text before showing it on any page.
- Ask before deleting files, dropping tables or changing live data.

## Done means
The feature works on desktop and at 375px width, has loading and error states,
has no console errors, and `progress.md` is updated.

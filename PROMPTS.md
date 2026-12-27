# Mom's Magic: Phase-wise Prompts

Paste one prompt at a time into Antigravity. Test, commit, then move to the next.

## Phase 0: Safety and backup
```text
Follow AGENTS.md and read progress.md. Do Phase 0 only.
Create a .gitignore that excludes client_secret_*.json, .env files and zip files.
Set up Git if missing, confirm the secret file is not tracked or in history, then commit the current site.
Tell me how to move the secret file outside the project and whether I should reset the Google client secret.
```

## Phase 1: Cleanup
```text
Follow AGENTS.md. Do Phase 1 only.
Fix the 375px horizontal scroll on order.html, make the copyright year 2026 everywhere, and compress large images.
List unused and duplicate files and delete them only after I approve.
Ask me for my Instagram link and support email. Do not guess them.
```

## Phase 2: Database
```text
Follow AGENTS.md. Do Phase 2 only.
Guide me to create a free Supabase project. Write SQL migrations in supabase/ for profiles, addresses,
dishes, add-ons, daily tiffin menus, orders, order items and tiffin subscriptions.
Add constraints and Row Level Security. Customers access only their own data; public can only read the menu;
only admins can change the menu and order status.
Seed the tables from the files in landing-page/assets/data/ and mark sample data clearly.
```

## Phase 3: Login
```text
Follow AGENTS.md. Do Phase 3 only.
Replace the demo localStorage login with Supabase Auth: email/password, email verification,
password reset and Google sign-in. Save name and phone at signup.
Remove the fake +91 quick login and send guests to the login page, keeping their cart.
Update the profile menu and logout. Give me the exact Google and Supabase settings for localhost.
```

## Phase 4: Menu from database
```text
Follow AGENTS.md. Do Phase 4 only.
Load dishes, add-ons and today's tiffin menu from Supabase on order.html, explore.html and tiffin.html.
Keep all filters, search, customiser and cart working. Add loading, empty and error states.
```

## Phase 5: Orders and addresses
```text
Follow AGENTS.md. Do Phase 5 only.
Save addresses and orders in Supabase with Cash on Delivery. A server-side function must validate items,
availability and quantity and calculate the total. Prevent duplicate orders from double clicks.
Show the order ID and status in My Orders. Ask me for delivery fee, service area and cancellation rule.
Replace "demo" and "payment not connected" wording with accurate text.
```

## Phase 6: Daily tiffin
```text
Follow AGENTS.md. Do Phase 6 only.
Save tiffin plans in Supabase with server-calculated price, weekdays, slots and customisations.
Add view, pause/skip and cancel in My Tiffin Plan. Use India time.
Ask me for the order cut-off time and pause and cancellation rules first.
```

## Phase 7: Admin page
```text
Follow AGENTS.md. Do Phase 7 only.
Build admin.html in the same design, for me only: manage dishes and availability, publish the daily
tiffin menu, see orders and plans, and change their status.
Protect it with an admin role enforced by Row Level Security. Tell me how to make my account admin.
```

## Phase 8: Testing and security check
```text
Follow AGENTS.md. Do Phase 8 only.
Test signup, login, reset, ordering, tiffin, admin and the contact form on desktop and mobile.
Using two test customers, prove one cannot read or change the other's data, and neither can use admin actions.
Check for exposed secrets and unsafe display of user text. Report issues by severity, then fix after approval.
```

## Phase 9: Deployment
```text
Follow AGENTS.md. Do Phase 9 only.
Guide me step by step to deploy as a Render Static Site from a private GitHub repository,
with landing-page/ as the publish directory and no build step. Do not create a Render web service or database.
Set the live URL in Supabase Auth and Google Cloud, set up email sending for verification and reset mails,
update the privacy and terms text, add a 404 page, and give me a go-live checklist and rollback steps.
```

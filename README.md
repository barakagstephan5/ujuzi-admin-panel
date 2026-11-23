# Ujuzi Kidigitali Admin Panel

Standalone responsive React/Vite admin application. It lives beside the
learner application and never stores a Supabase service-role key in the UI.

## Included

- admin sign-in backed by the `admins` table and `is_admin()` RPC
- overview counts for users, paid users, courses, enrollments, and audiences
- publish/unpublish course controls
- consent-based email and SMS campaign composer
- campaign audience preview and typed `SEND` confirmation
- campaign history and delivery-result counts

## Security rules

- Never put a service-role or secret key in this panel. The old HTML admin
  page (`admin.html/Admin.html`) asked for one and kept it in localStorage. It
  was removed on 21 Nov 2026; see `../Learning App/docs/API_KEY_ROTATION.md`.
- Every admin must set up two-step sign-in (an authenticator app) before the
  panel opens. Turn on "Require it for every admin" once everyone is ready, so
  the server also refuses admin sessions without a code.
- The session lives in this browser tab only (sessionStorage). Closing the tab
  signs out, and 30 minutes without activity signs out.
- Links that learners or instructors supply open only if they are http(s)
  addresses (`src/security.js`).

## Local setup

1. Copy `.env.example` to `.env.local`.
2. Add the public Supabase URL and anon key.
3. Run `npm install`.
4. Run `npm run dev` or `npm run build`.

The shared database migration and Edge Functions remain in
`../Learning App/supabase` because they are part of the common backend.

## Portfolio tab (baraka-stephan.dev)

The Portfolio tab edits the personal site in the portfolio folder on this
computer (`PORTFOLIO_DIR` in `.env.local`, default `../../Portfolio`, which is
`E:\Downloads\Portfolio`). It works only with `npm run dev`: the helper in
`portfolio/server.js` runs inside the Vite dev server.

- **Save** writes `src/content.json` (and uploaded pictures in
  `public/images/...`) in the portfolio folder. Nothing goes online.
- **Preview** runs the site on this computer at http://localhost:3201 and
  updates on every save.
- **Publish** commits the content and the pictures it uses, then pushes to
  GitHub with this computer's git sign-in. Cloudflare rebuilds the live site
  in about a minute. No token is stored in the panel.
- **History** lists published versions; loading one puts it back in the
  editor. **Discard changes** returns to the published version.

Only the panel's own page with a signed-in admin (is_admin, two-step
sign-in) can use the helper. Pictures are resized to WebP in the browser and
checked by their content before they are saved.

Tests: `node scripts/portfolio-rules.test.mjs`.

## Backend deployment

From `../Learning App`, apply the migration:

```bash
supabase db push
```

Set server-only secrets. Use a separate authenticated marketing subdomain so
campaign reputation cannot damage password-reset and confirmation delivery:

```bash
supabase secrets set RESEND_MARKETING_API_KEY=...
supabase secrets set RESEND_MARKETING_FROM="Ujuzi Kidigitali <updates@updates.ujuzikidigitali.com>"
supabase secrets set PUBLIC_WEB_URL=https://app.ujuzikidigitali.com
supabase secrets set NEXTSMS_API_KEY=...
supabase secrets set NEXTSMS_SENDER_ID=UJUZIKID
```

`NEXTSMS_API_KEY` is the Base64 Basic-auth value supplied/generated for the
NextSMS API. `NEXTSMS_SENDER_ID` must already be approved in NextSMS.

Deploy the functions:

```bash
supabase functions deploy admin-dashboard --no-verify-jwt
supabase functions deploy campaign-send --no-verify-jwt
supabase functions deploy campaign-unsubscribe --no-verify-jwt
```

Only accounts present in the Supabase `admins` table can enter the dashboard or
call privileged backend functions.

## Email deliverability checklist

1. Verify the marketing subdomain in Resend (SPF and DKIM).
2. Publish DMARC with monitoring first (`p=none`), then tighten it after
   verifying all legitimate senders.
3. Send a small internal test before increasing volume gradually.
4. Keep authentication and marketing senders on separate subdomains.

Existing users are not silently subscribed. They must enable Email updates or
SMS updates in the learner app's Settings before entering a campaign audience.

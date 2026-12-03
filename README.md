# Event Desk

A multi-event registration and check-in application for React, Vite, Express and PostgreSQL. Each event owns its attendee records, form settings, first-page artwork, optional floor plans, event branding (header/footer images), and validator assignments.

## Run locally

Use Node.js 24 LTS and npm. Docker Compose is optional and supplies a local PostgreSQL database and a Mailpit test inbox.

1. Extract the archive and open a terminal inside `event-desk`.
2. Copy `.env.example` to `.env`. Set `ADMIN_EMAIL`, a unique `ADMIN_PASSWORD` of at least 12 characters, and a random `APP_SECRET`. Generate a secret with `node -p "require('crypto').randomBytes(32).toString('hex')"`.
3. Run the commands below. If using your own PostgreSQL and SMTP servers, skip the Docker command and set their connection details in `.env`. Create the target database before setup.

```sh
docker compose up -d
npm ci
npm run setup
npm run build
npm start
```

Open [Event Desk](http://localhost:4100). Sign in with the admin credentials from setup. For local testing, verification codes and attached passes appear in [Mailpit](http://localhost:8025). Mailpit captures messages locally. Configure your SMTP provider and sender to deliver real emails.

For hot reload, keep the API running and run `npm run dev` in another terminal. Visit http://localhost:5173. Vite proxies API calls to port 4100. The Express production server serves the built frontend itself.

## Deploy to Vercel

The frontend and API deploy on the same Vercel domain. Vercel serves the Vite build from `client/dist` and routes `/api/*` to the Express serverless function in `api/[...path].js`. Local development and `npm start` continue to use the single Express server.

### Vercel project settings

Set the project root to the directory containing this `package.json` (`event-desk`) and use:

| Setting | Value |
| --- | --- |
| Framework preset | Vite |
| Install command | `npm ci` |
| Build command | `npm run build` |
| Output directory | `client/dist` |
| Node.js version | 24.x |

`vercel.json` contains the build/output settings, SPA fallback, serverless function configuration, and a once-per-minute mail-job schedule.
`.vercelignore` excludes local `.env*` files from deployment uploads.

### Environment variables

Add these in Vercel Project Settings → Environment Variables. Use the same key names in Production (and Preview if previews need to use the API); never put credentials in source control.

| Variable | Required | Value |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection URL. Prefer your provider's pooled/serverless connection URL and enable TLS as required by that provider. |
| `PUBLIC_URL` | Yes | Canonical deployed origin, e.g. `https://your-project.vercel.app`, with no trailing slash. Use your production custom domain if configured. |
| `APP_SECRET` | Yes | Random secret of at least 32 characters. |
| `SMTP_HOST` | Yes | SMTP server hostname. |
| `SMTP_PORT` | Yes | SMTP port, commonly `465` or `587`. |
| `SMTP_SECURE` | Yes | `true` for implicit TLS (usually port 465); otherwise `false` (usually port 587 with STARTTLS). |
| `SMTP_USER` | If required by SMTP | SMTP username; may be empty for unauthenticated local/test SMTP. |
| `SMTP_PASSWORD` | If required by SMTP | SMTP password. |
| `MAIL_FROM` | Yes | Sender address accepted by the SMTP provider. |
| `CRON_SECRET` | Yes | Long, random secret used to authorize the scheduled mail worker. |
| `ADMIN_EMAIL` | Setup only | Initial admin email for `npm run setup`; not needed for normal runtime. |
| `ADMIN_PASSWORD` | Setup only | Initial admin password (at least 12 characters); not needed for normal runtime. |

`VERCEL_URL` is supplied by Vercel and the app allows that exact deployment origin for API requests. `TRUST_PROXY_HOPS` is optional; the app trusts Vercel's single proxy hop automatically. `DEV_ORIGIN` is only needed for a separate local development origin.

Before deploying, run `npm run setup` once against the target database with `DATABASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `APP_SECRET` set in a trusted environment. Setup creates the schema and initial admin; it does not replace the password for an existing email. Do not copy production credentials into committed files.

Vercel functions are short-lived and do not run the local background mail loop. The configured cron endpoint processes queued pass emails one at a time; it requires `CRON_SECRET` and a Vercel plan that permits the configured schedule. Email verification codes are sent directly during the request as before.

Uploads are stored in PostgreSQL, generated PDFs and exports are returned from memory, and PDF fonts are bundled with the serverless functions. The application does not depend on writable persistent local storage.

## Database Migration

The application includes a database migration file (`server/db/migration.sql`) that adds support for event header and footer images. This migration is applied automatically when running `npm run setup`. The migration is idempotent and can be rerun safely on existing databases.

## Event Branding

Event organizers can now upload header and footer images to customize the visual appearance of their events:

- **Header image**: Appears at the top of the public registration page, and on the first page of downloadable and emailed passes
- **Footer image**: Appears at the bottom of the public registration page, and on the first page of downloadable and emailed passes
- **Badge integration**: Both header and footer images are also included in the printed badge PDF

### Image Requirements

- **Format**: PNG or JPEG only
- **Size**: Maximum 5MB per image
- **Dimensions**: Maximum 3000px width or height
- **Aspect ratio**: Preserved automatically (images are fitted to their reserved space)

### Uploading Branding Images

1. Navigate to **Admin** → **Settings** for an event
2. Scroll to the **Event branding** section
3. Use the **Header image** and **Footer image** upload controls
4. Preview the images before saving
5. Click **Save event** to apply the branding
6. Images can be replaced or removed independently after the initial save

### Public Registration Page

The header image appears above the event title, and the footer image appears below the registration form. If no images are uploaded, the page displays normally without reserved space.

### PDF Passes and Badges

The downloadable pass, emailed attachment, and printed badge all include the header and footer images if configured. The images maintain their aspect ratio and are fitted to the page width without covering attendee information or the QR code.

## Run an event

1. Choose **Create event**. Set a name, unique URL slug, date text, venue, IANA time zone, terms and dropdown options. Set status to **open** and save. Click **Registration link** to open or copy the attendee URL.
2. Optionally upload one landscape first-page PDF. Include the event branding and rules in the artwork, leaving blank space for names and the QR. The built-in layout includes the event details and terms when no artwork is provided. Set overlay coordinates as percentages from the top left. Add and reorder floor-plan PDFs, save and choose **Preview saved pass**. The example attendee and QR in preview are for layout review.
3. Open **Validators**, create an account and select its assigned events. Staff sign in at the same URL as the admin.
4. Submit a registration through the public link. Enter the six-digit email code before submission. A successful submission immediately returns a reusable PDF download link and queues the confirmation email. The pass and printed badge encode the same random QR identifier. Personal download links grant access to the pass and should be kept private.
5. From a validator phone, open **Check-in desk**, select the event and scan. On a valid scan the camera pauses and the first check-in is recorded. Use **Print badge** to open the print-ready PDF, then use the device print control. Set the paper size to match the badge and print at 100%. Default is 4 × 3 inches. Use **Check logs** for the attendee’s history or **Scan next** to restart the camera.
6. In **Attendees**, search/filter, edit, cancel, reissue, or export the filtered list as CSV or XLSX. Reissuing queues a new email. Changing a registration’s email through the admin invalidates its previous download link. Cancelled passes cannot be downloaded or used for admission.

## Registration rules

Email and international mobile number each have a separate unique constraint per event. A verified existing email allows repeated downloads. A mobile-only collision or conflicting matches lead to the event desk without exposing someone else's pass. An existing attendee can use the same email and phone for another event and enter a different company or role. Consent stores a snapshot of the accepted terms. On a concurrent settings update, the attendee is prompted to reload and accept the current form.

Codes expire after 10 minutes. A verified proof is bound to the email and event and stays valid for 30 minutes. Repeat downloads from a valid personal link require no verification. Generated passes reflect current event artwork and attendee data. Cancelled registrations retain their history and continue to reserve their contact details within that event.

## Source layout

| Directory | Responsibility |
| --- | --- |
| client/src | Public registration, staff login, admin, roster, validator management and mobile scanner |
| server/routes | HTTP input, role and event access, admin operations, public registration and check-in |
| server/services | Validation, authentication helpers, PDF rendering, SMTP jobs and export writers |
| server/db | PostgreSQL schema, connection pool and transaction handling |
| server/fonts | Embedded PDF fonts and their license |
| tests | Integration workflow running a temporary PostgreSQL server and SMTP listener |

## Performance and operations

Registration writes the attendee, history entry and email job in a single transaction. PDF generation and SMTP delivery are outside the submission transaction. The built-in worker leases jobs and retries failed email delivery up to eight attempts. Admin reissue queues a fresh job. Inspect exhausted jobs with `SELECT id, registration_id, attempts, last_error FROM mail_jobs WHERE attempts >= 8;`. A process interruption after SMTP accepts a message can cause a repeat email. Attendance remains a single record.

The browser loads role screens on demand and loads the QR decoder when camera scanning starts. Attendee lists use server-side pagination. CSV and Excel exports read rows in batches with a PostgreSQL cursor. The QR and personal download token are separate database-indexed identifiers. Badge-print history records the request to print.

For venue deployment, put the Express service behind HTTPS, set PUBLIC_URL to the external origin without a trailing slash, remove DEV_ORIGIN, and configure real SMTP. Phone camera access requires HTTPS except on localhost. With a reverse proxy configure TRUST_PROXY_HOPS only for the actual trusted proxy chain. Use private database credentials, persistent PostgreSQL storage and backups, and remove the bootstrap password from the runtime environment after setup. Validate camera permission, physical badge dimensions and printer connectivity on the venue devices. The app requires a network connection for live check-in.

## Verification

Run `npm test` as a regular user. Tests start a temporary PostgreSQL cluster, local SMTP server and API on free ports, and clean them up afterward. They exercise verification, duplicate recovery, separate events, reusable downloads, first and repeat scans, roles, PDF size, activity history, exports, reissue and cancellation. No live SMTP account or production database is used.

## UI Improvements

The registration form has been redesigned with:
- Single-column layout for better mobile and desktop experience
- Grouped fields (Personal details, Professional details, Contact details)
- Searchable dropdowns for country and calling code selection
- Improved email verification UI with clear states
- Better error display and keyboard navigation

The admin interface has been polished with:
- Consistent layout and alignment across all screens
- Grouped toolbar controls with proper spacing
- Improved table layout with horizontal scrolling for overflow
- Better mobile responsiveness with stacked controls
- Consistent control heights and focus states

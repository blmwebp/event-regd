# Event Desk

A multi-event registration and check-in application for React, Vite, Express and PostgreSQL. Each event owns its attendee records, form settings, first-page artwork, optional floor plans, event branding (header/footer images), and validator assignments.

## Run locally

Use Node.js 24 LTS and npm. Docker Compose is optional and supplies a local PostgreSQL database and a Mailpit test inbox.

1. Extract the archive and open a terminal inside `event-desk`.
2. Create `.env` in the project root and set the database, mail, `ADMIN_EMAIL`, a unique `ADMIN_PASSWORD` of at least 12 characters, and a random `APP_SECRET`. Do not commit `.env`. Generate a secret with `node -p "require('crypto').randomBytes(32).toString('hex')"`.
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

## Deploy on a Linux VPS

The Express process serves both the Vite production build and all `/api` routes from one port. It also runs the queued email worker and expiry cleanup. Use Node.js 24 LTS, PostgreSQL, Nginx and PM2. Keep PostgreSQL credentials and application secrets out of Git.

### Configure and build

Point your domain's DNS at the VPS and install Node.js 24 LTS and PostgreSQL. On Ubuntu/Debian, install Nginx and Certbot with:

```sh
sudo apt update
sudo apt install -y nginx certbot python3-certbot-nginx
```

Then clone the project and create its environment file:

```sh
git clone <repository-url> event-desk
cd event-desk
npm ci
nano .env
chmod 600 .env
```

Set these values in `.env` (replace the examples; do not commit this file):

```dotenv
PORT=4100
HOST=127.0.0.1
PUBLIC_URL=https://event.example.com
TRUST_PROXY_HOPS=1
DATABASE_URL=postgresql://<user>:<password>@<database-host>:5432/<database>?sslmode=require
APP_SECRET=<random-secret-at-least-32-characters>
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=<unique-password-at-least-12-characters>
SMTP_HOST=<smtp-host>
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=<smtp-user>
SMTP_PASSWORD=<smtp-password>
MAIL_FROM="Event Desk <desk@example.com>"
```

Generate a secret with `openssl rand -hex 32`. Use the PostgreSQL TLS options required by your provider. Keep `ADMIN_PASSWORD` only as long as needed for initial setup; the running application does not use it.

For a new database, create the database and run setup once:

```sh
npm run setup
```

If deploying against an already initialized database, do not rerun setup unnecessarily. Setup does not reset existing records or change an existing admin password. Build and verify:

```sh
npm run build
npm start
```

The frontend and API are available together at `http://127.0.0.1:4100`; stop the foreground process with Ctrl+C after the smoke test.

### Run under PM2

From the project directory:

```sh
sudo npm install --global pm2
pm2 start npm --name event-desk -- start
pm2 save
pm2 startup
```

Run the command printed by `pm2 startup` to enable startup after a reboot. Manage the app with `pm2 status`, `pm2 logs event-desk`, and `pm2 restart event-desk`.

### Configure Nginx and HTTPS

Create `/etc/nginx/sites-available/event-desk` with your domain:

```nginx
server {
    listen 80;
    server_name event.example.com;

    location / {
        proxy_pass http://127.0.0.1:4100;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Enable the site and obtain a TLS certificate:

```sh
sudo ln -s /etc/nginx/sites-available/event-desk /etc/nginx/sites-enabled/event-desk
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d event.example.com
```

Keep `PUBLIC_URL` set to the HTTPS origin with no trailing slash and `TRUST_PROXY_HOPS=1`, then restart the app:

```sh
pm2 restart event-desk
```

The HTTPS `PUBLIC_URL` makes staff session cookies `Secure`; `TRUST_PROXY_HOPS=1` lets Express use the client protocol and IP forwarded by Nginx. Keep port 4100 private to the VPS and expose only Nginx's HTTP/HTTPS ports. The API, static files, image uploads, PDFs and email processing continue to run through the single Express process.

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

CREATE TABLE IF NOT EXISTS events (
 id uuid PRIMARY KEY, slug text UNIQUE NOT NULL, config jsonb NOT NULL, revision integer NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS staff (
 id uuid PRIMARY KEY, email text UNIQUE NOT NULL, password_hash text NOT NULL, role text NOT NULL CHECK(role IN ('admin','validator')), active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS assignments (staff_id uuid REFERENCES staff, event_id uuid REFERENCES events, PRIMARY KEY(staff_id,event_id));
CREATE TABLE IF NOT EXISTS sessions (token text PRIMARY KEY, staff_id uuid REFERENCES staff, expires timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS challenges (
 id uuid PRIMARY KEY, event_id uuid REFERENCES events, email text NOT NULL, digest text NOT NULL, created timestamptz NOT NULL DEFAULT now(), attempts integer DEFAULT 0, expires timestamptz NOT NULL, verified text
);
CREATE TABLE IF NOT EXISTS registrations (
 id uuid PRIMARY KEY, event_id uuid NOT NULL REFERENCES events, email text NOT NULL, phone text NOT NULL, details jsonb NOT NULL,
 consent jsonb NOT NULL, created timestamptz DEFAULT now(), cancelled boolean NOT NULL DEFAULT false,
 qr uuid UNIQUE NOT NULL, download uuid UNIQUE NOT NULL, checked_at timestamptz,
 UNIQUE(event_id,email), UNIQUE(event_id,phone)
);
CREATE INDEX IF NOT EXISTS registrations_listing ON registrations(event_id,created DESC,id);
CREATE TABLE IF NOT EXISTS activity (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, registration_id uuid REFERENCES registrations, actor uuid REFERENCES staff, action text NOT NULL, at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS activity_registration ON activity(registration_id,id DESC);
CREATE TABLE IF NOT EXISTS mail_jobs (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, registration_id uuid REFERENCES registrations, attempts integer DEFAULT 0, available timestamptz DEFAULT now(), last_error text
);
CREATE TABLE IF NOT EXISTS assets (
 id uuid PRIMARY KEY, event_id uuid REFERENCES events, kind text NOT NULL, bytes bytea NOT NULL
);
CREATE INDEX IF NOT EXISTS challenges_email_event ON challenges(email,event_id,created DESC);
CREATE INDEX IF NOT EXISTS challenges_expiry ON challenges(expires);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
CREATE INDEX IF NOT EXISTS mail_jobs_ready ON mail_jobs(available,id) WHERE attempts<8;

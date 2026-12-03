-- Migration to add support for event header and footer images
-- This migration can be run safely on existing databases

-- The assets table already exists with kind field.
-- We will use kind='header' and kind='footer' for branding images.
-- No schema changes needed - just new kind values.

-- This migration is idempotent - it can be rerun safely.
-- No actual schema changes are required since the assets table
-- already supports arbitrary kind values.

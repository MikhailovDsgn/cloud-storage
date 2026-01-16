-- Add encryption fields to users table
ALTER TABLE users ADD COLUMN IF NOT EXISTS encryption_salt VARCHAR(64);

-- Add encryption fields to files table
ALTER TABLE files ADD COLUMN IF NOT EXISTS is_encrypted BOOLEAN DEFAULT FALSE;
ALTER TABLE files ADD COLUMN IF NOT EXISTS encryption_iv VARCHAR(24);
ALTER TABLE files ADD COLUMN IF NOT EXISTS encryption_salt VARCHAR(64);
ALTER TABLE files ADD COLUMN IF NOT EXISTS encrypted_name VARCHAR(2048);
ALTER TABLE files ADD COLUMN IF NOT EXISTS encrypted_name_iv VARCHAR(24);
ALTER TABLE files ADD COLUMN IF NOT EXISTS original_mime_type VARCHAR(255);

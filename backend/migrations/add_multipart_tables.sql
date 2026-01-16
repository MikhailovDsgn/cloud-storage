-- Create multipart_uploads table
CREATE TABLE IF NOT EXISTS multipart_uploads (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    s3_upload_id VARCHAR(256) NOT NULL,
    s3_key VARCHAR(2048) NOT NULL,
    filename VARCHAR(1024) NOT NULL,
    total_size BIGINT NOT NULL,
    total_chunks INTEGER NOT NULL,
    uploaded_chunks INTEGER DEFAULT 0,
    content_type VARCHAR(255),
    status VARCHAR(20) DEFAULT 'in_progress',
    is_encrypted BOOLEAN DEFAULT FALSE,
    encryption_iv VARCHAR(24),
    encryption_salt VARCHAR(64),
    encrypted_name VARCHAR(2048),
    encrypted_name_iv VARCHAR(24),
    original_name VARCHAR(1024),
    original_mime_type VARCHAR(255),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    expires_at TIMESTAMPTZ
);

-- Create uploaded_parts table
CREATE TABLE IF NOT EXISTS uploaded_parts (
    id UUID PRIMARY KEY,
    upload_id UUID NOT NULL REFERENCES multipart_uploads(id) ON DELETE CASCADE,
    part_number INTEGER NOT NULL,
    etag VARCHAR(64) NOT NULL,
    size_bytes INTEGER NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(upload_id, part_number)
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_multipart_uploads_user_id ON multipart_uploads(user_id);
CREATE INDEX IF NOT EXISTS idx_multipart_uploads_status ON multipart_uploads(status);
CREATE INDEX IF NOT EXISTS idx_uploaded_parts_upload_id ON uploaded_parts(upload_id);

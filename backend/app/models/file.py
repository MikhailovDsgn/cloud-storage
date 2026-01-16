from sqlalchemy import Column, String, BigInteger, Boolean, DateTime, ForeignKey
from sqlalchemy.dialects.postgresql import UUID
import uuid
from datetime import datetime
from app.database import Base


class File(Base):
    __tablename__ = "files"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(1024), nullable=False)
    s3_key = Column(String(2048), unique=True, nullable=False)
    size_bytes = Column(BigInteger, nullable=False)
    mime_type = Column(String(255))
    is_deleted = Column(Boolean, default=False)
    # E2E Encryption fields
    is_encrypted = Column(Boolean, default=False)
    encryption_iv = Column(String(24), nullable=True)  # Base64 encoded 12-byte IV
    encryption_salt = Column(String(64), nullable=True)  # Base64 encoded per-file salt
    encrypted_name = Column(String(2048), nullable=True)  # Encrypted filename
    encrypted_name_iv = Column(String(24), nullable=True)  # IV for filename
    original_mime_type = Column(String(255), nullable=True)  # Original MIME type before encryption
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
    updated_at = Column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)

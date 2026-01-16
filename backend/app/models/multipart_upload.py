from sqlalchemy import Column, String, BigInteger, Boolean, Integer, DateTime, ForeignKey
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
import uuid
from datetime import datetime
from app.database import Base


class MultipartUpload(Base):
    __tablename__ = "multipart_uploads"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    s3_upload_id = Column(String(256), nullable=False)
    s3_key = Column(String(2048), nullable=False)
    filename = Column(String(1024), nullable=False)
    total_size = Column(BigInteger, nullable=False)
    total_chunks = Column(Integer, nullable=False)
    uploaded_chunks = Column(Integer, default=0)
    content_type = Column(String(255))
    status = Column(String(20), default="in_progress", index=True)  # in_progress, completed, aborted

    # Encryption metadata (stored early for resumability)
    is_encrypted = Column(Boolean, default=False)
    encryption_iv = Column(String(24), nullable=True)
    encryption_salt = Column(String(64), nullable=True)
    encrypted_name = Column(String(2048), nullable=True)
    encrypted_name_iv = Column(String(24), nullable=True)
    original_name = Column(String(1024), nullable=True)
    original_mime_type = Column(String(255), nullable=True)

    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
    expires_at = Column(DateTime(timezone=True))

    # Relationship to parts
    parts = relationship("UploadedPart", back_populates="upload", cascade="all, delete-orphan")


class UploadedPart(Base):
    __tablename__ = "uploaded_parts"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    upload_id = Column(UUID(as_uuid=True), ForeignKey("multipart_uploads.id", ondelete="CASCADE"), nullable=False, index=True)
    part_number = Column(Integer, nullable=False)
    etag = Column(String(64), nullable=False)
    size_bytes = Column(Integer, nullable=False)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)

    # Relationship to upload
    upload = relationship("MultipartUpload", back_populates="parts")

    __table_args__ = (
        # Unique constraint on upload_id + part_number
        {'extend_existing': True},
    )

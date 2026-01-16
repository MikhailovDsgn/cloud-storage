from pydantic import BaseModel
from datetime import datetime
from uuid import UUID
from typing import Optional
from app.schemas.file import FileResponse


class InitiateUploadRequest(BaseModel):
    filename: str
    total_size: int
    content_type: Optional[str] = "application/octet-stream"
    # Encryption metadata
    is_encrypted: bool = False
    encryption_iv: Optional[str] = None
    encryption_salt: Optional[str] = None
    encrypted_name: Optional[str] = None
    encrypted_name_iv: Optional[str] = None
    original_name: Optional[str] = None
    original_mime_type: Optional[str] = None


class InitiateUploadResponse(BaseModel):
    upload_id: UUID
    chunk_size: int
    total_chunks: int


class UploadChunkResponse(BaseModel):
    part_number: int
    etag: str
    uploaded_chunks: int
    total_chunks: int


class CompleteUploadResponse(BaseModel):
    file: FileResponse


class UploadStatusResponse(BaseModel):
    upload_id: UUID
    filename: str
    total_size: int
    total_chunks: int
    uploaded_chunks: int
    uploaded_parts: list[int]
    status: str
    created_at: datetime
    expires_at: Optional[datetime] = None

    class Config:
        from_attributes = True

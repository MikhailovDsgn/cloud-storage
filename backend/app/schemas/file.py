from pydantic import BaseModel
from datetime import datetime
from uuid import UUID
from typing import Optional


class FileResponse(BaseModel):
    id: UUID
    name: str
    size_bytes: int
    mime_type: Optional[str]
    created_at: datetime
    updated_at: datetime
    # Encryption fields
    is_encrypted: bool = False
    encryption_iv: Optional[str] = None
    encryption_salt: Optional[str] = None
    encrypted_name: Optional[str] = None
    encrypted_name_iv: Optional[str] = None
    original_mime_type: Optional[str] = None

    class Config:
        from_attributes = True


class FileListResponse(BaseModel):
    files: list[FileResponse]
    total: int

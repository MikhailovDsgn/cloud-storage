import os
import uuid
import zipfile
from io import BytesIO
from fastapi import UploadFile, HTTPException, status
from sqlalchemy.orm import Session
from app import models
from app.config import settings
from app.schemas.file import FileResponse
from app.services import s3_client
import logging

logger = logging.getLogger(__name__)

ALLOWED_MIME_TYPES = {
    # Images
    "image/jpeg", "image/png", "image/gif", "image/webp",
    # Videos
    "video/mp4", "video/webm", "video/quicktime",
    # Audio
    "audio/mpeg", "audio/mp3", "audio/wav", "audio/ogg",
    # Documents
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}


def get_user_upload_dir(user_id: uuid.UUID) -> str:
    """Get user's upload directory (for local storage)"""
    user_dir = os.path.join(settings.UPLOAD_DIR, str(user_id))
    os.makedirs(user_dir, exist_ok=True)
    return user_dir


async def upload_file(
    db: Session,
    user: models.User,
    file: UploadFile,
    encryption_metadata: dict = None
) -> FileResponse:
    """Upload a file for a user (supports encrypted uploads)"""
    # Check file size
    contents = await file.read()
    file_size = len(contents)

    if file_size > settings.MAX_FILE_SIZE:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File too large. Maximum size is {settings.MAX_FILE_SIZE // (1024*1024)} MB"
        )

    # Check storage quota
    if user.storage_used_bytes + file_size > user.storage_quota_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Storage quota exceeded"
        )

    is_encrypted = encryption_metadata is not None
    content_type = file.content_type or "application/octet-stream"

    # Validate mime type (skip for encrypted files - they're all octet-stream)
    if not is_encrypted and content_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File type not allowed: {content_type}"
        )

    # Generate unique filename
    file_id = uuid.uuid4()
    # For encrypted files, use .enc extension
    if is_encrypted:
        ext = ".enc"
    else:
        ext = os.path.splitext(file.filename or "")[1]
    s3_key = f"{user.id}/{file_id}{ext}"

    # Upload to S3 or local storage
    if settings.USE_S3_STORAGE:
        try:
            s3_client.upload_file_to_s3(contents, s3_key, content_type)
        except Exception as e:
            logger.error(f"S3 upload failed: {e}")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to upload file to storage"
            )
    else:
        # Local storage
        user_dir = get_user_upload_dir(user.id)
        file_path = os.path.join(user_dir, f"{file_id}{ext}")
        with open(file_path, "wb") as f:
            f.write(contents)

    # Create database record
    db_file = models.File(
        id=file_id,
        user_id=user.id,
        name=encryption_metadata.get("original_name") if is_encrypted else (file.filename or "unnamed"),
        s3_key=s3_key,
        size_bytes=file_size,
        mime_type=content_type,
        is_encrypted=is_encrypted,
    )

    # Add encryption metadata if present
    if is_encrypted:
        db_file.encryption_iv = encryption_metadata.get("encryption_iv")
        db_file.encryption_salt = encryption_metadata.get("encryption_salt")
        db_file.encrypted_name = encryption_metadata.get("encrypted_name")
        db_file.encrypted_name_iv = encryption_metadata.get("encrypted_name_iv")
        db_file.original_mime_type = encryption_metadata.get("original_mime_type")

    db.add(db_file)

    # Update user storage
    user.storage_used_bytes += file_size

    db.commit()
    db.refresh(db_file)

    return FileResponse(
        id=db_file.id,
        name=db_file.name,
        size_bytes=db_file.size_bytes,
        mime_type=db_file.mime_type,
        created_at=db_file.created_at,
        updated_at=db_file.updated_at,
        is_encrypted=db_file.is_encrypted,
        encryption_iv=db_file.encryption_iv,
        encryption_salt=db_file.encryption_salt,
        encrypted_name=db_file.encrypted_name,
        encrypted_name_iv=db_file.encrypted_name_iv,
        original_mime_type=db_file.original_mime_type
    )


def list_files(db: Session, user: models.User) -> list[FileResponse]:
    """List all files for a user"""
    files = db.query(models.File).filter(
        models.File.user_id == user.id,
        models.File.is_deleted == False
    ).order_by(models.File.created_at.desc()).all()

    return [
        FileResponse(
            id=f.id,
            name=f.name,
            size_bytes=f.size_bytes,
            mime_type=f.mime_type,
            created_at=f.created_at,
            updated_at=f.updated_at,
            is_encrypted=f.is_encrypted,
            encryption_iv=f.encryption_iv,
            encryption_salt=f.encryption_salt,
            encrypted_name=f.encrypted_name,
            encrypted_name_iv=f.encrypted_name_iv,
            original_mime_type=f.original_mime_type
        )
        for f in files
    ]


def get_file(db: Session, user: models.User, file_id: uuid.UUID) -> models.File:
    """Get a specific file"""
    file = db.query(models.File).filter(
        models.File.id == file_id,
        models.File.user_id == user.id,
        models.File.is_deleted == False
    ).first()

    if not file:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="File not found"
        )

    return file


def get_file_path(file: models.File) -> str:
    """Get the physical path for a file (local storage only)"""
    user_dir = get_user_upload_dir(file.user_id)
    ext = os.path.splitext(file.name)[1]
    file_path = os.path.join(user_dir, f"{file.id}{ext}")

    if not os.path.exists(file_path):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="File not found on disk"
        )

    return file_path


def get_file_content(file: models.File) -> bytes:
    """Get file content from S3 or local storage"""
    if settings.USE_S3_STORAGE:
        try:
            return s3_client.download_file_from_s3(file.s3_key)
        except Exception as e:
            logger.error(f"Failed to download from S3: {e}")
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="File not found in storage"
            )
    else:
        file_path = get_file_path(file)
        with open(file_path, "rb") as f:
            return f.read()


def get_file_download_url(file: models.File, expiration: int = 3600) -> str:
    """Generate a presigned URL for file download (S3 only)"""
    if not settings.USE_S3_STORAGE:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Presigned URLs only available with S3 storage"
        )

    try:
        return s3_client.generate_presigned_url(file.s3_key, expiration=expiration)
    except Exception as e:
        logger.error(f"Failed to generate presigned URL: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to generate download URL"
        )


def delete_file(db: Session, user: models.User, file_id: uuid.UUID) -> None:
    """Delete a file"""
    file = get_file(db, user, file_id)

    # Delete from storage
    if settings.USE_S3_STORAGE:
        try:
            s3_client.delete_file_from_s3(file.s3_key)
        except Exception as e:
            logger.warning(f"Failed to delete from S3: {e}")
            # Continue even if S3 delete fails
    else:
        try:
            file_path = get_file_path(file)
            if os.path.exists(file_path):
                os.remove(file_path)
        except Exception:
            pass  # Continue even if file doesn't exist on disk

    # Update user storage
    user.storage_used_bytes = max(0, user.storage_used_bytes - file.size_bytes)

    # Mark as deleted in database
    file.is_deleted = True
    db.commit()


def create_zip_archive(db: Session, user: models.User) -> BytesIO:
    """Create a ZIP archive of all user files"""
    files = db.query(models.File).filter(
        models.File.user_id == user.id,
        models.File.is_deleted == False
    ).all()

    if not files:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No files to download"
        )

    zip_buffer = BytesIO()

    with zipfile.ZipFile(zip_buffer, "w", zipfile.ZIP_DEFLATED) as zip_file:
        for file in files:
            try:
                file_content = get_file_content(file)
                zip_file.writestr(file.name, file_content)
            except Exception as e:
                logger.warning(f"Failed to add file {file.name} to archive: {e}")
                continue  # Skip files that can't be read

    zip_buffer.seek(0)
    return zip_buffer

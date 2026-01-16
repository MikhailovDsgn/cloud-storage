from uuid import UUID
from typing import Optional
from fastapi import APIRouter, Depends, UploadFile, File, Form, Query, status
from fastapi.responses import StreamingResponse, FileResponse as FastAPIFileResponse, Response, RedirectResponse
from sqlalchemy.orm import Session
from app import models
from app.database import get_db
from app.services import auth_service, file_service
from app.schemas.file import FileResponse
from app.config import settings

router = APIRouter()


@router.post("/upload", response_model=FileResponse, status_code=status.HTTP_201_CREATED)
async def upload_file(
    file: UploadFile = File(...),
    encryption_iv: Optional[str] = Form(None),
    encryption_salt: Optional[str] = Form(None),
    encrypted_name: Optional[str] = Form(None),
    encrypted_name_iv: Optional[str] = Form(None),
    original_name: Optional[str] = Form(None),
    original_mime_type: Optional[str] = Form(None),
    current_user: models.User = Depends(auth_service.get_current_user),
    db: Session = Depends(get_db)
):
    """
    Upload a file (max 4 MB)

    Supports both encrypted and unencrypted uploads.
    For encrypted files, include encryption metadata in form fields.

    Supported formats (unencrypted):
    - Images: JPG, PNG, GIF, WebP
    - Videos: MP4, WebM, MOV
    - Audio: MP3, WAV, OGG
    - Documents: PDF, DOCX
    """
    is_encrypted = encryption_iv is not None and encryption_salt is not None

    encryption_metadata = None
    if is_encrypted:
        encryption_metadata = {
            "encryption_iv": encryption_iv,
            "encryption_salt": encryption_salt,
            "encrypted_name": encrypted_name,
            "encrypted_name_iv": encrypted_name_iv,
            "original_name": original_name,
            "original_mime_type": original_mime_type,
        }

    return await file_service.upload_file(db, current_user, file, encryption_metadata)


@router.get("", response_model=list[FileResponse])
async def list_files(
    current_user: models.User = Depends(auth_service.get_current_user),
    db: Session = Depends(get_db)
):
    """
    List all files for the current user
    """
    return file_service.list_files(db, current_user)


@router.get("/{file_id}/download")
async def download_file(
    file_id: UUID,
    use_redirect: bool = Query(default=False, description="Redirect to presigned URL (S3 only)"),
    current_user: models.User = Depends(auth_service.get_current_user),
    db: Session = Depends(get_db)
):
    """
    Download a specific file

    Query params:
    - use_redirect: If true and using S3, redirect to presigned URL
    """
    file = file_service.get_file(db, current_user, file_id)

    # Option 1: Redirect to presigned URL (best for large files with S3)
    if use_redirect and settings.USE_S3_STORAGE:
        presigned_url = file_service.get_file_download_url(file)
        return RedirectResponse(url=presigned_url, status_code=302)

    # Option 2: Stream content through server
    if settings.USE_S3_STORAGE:
        content = file_service.get_file_content(file)
        return Response(
            content=content,
            media_type=file.mime_type or "application/octet-stream",
            headers={
                "Content-Disposition": f'attachment; filename="{file.name}"',
                "Content-Length": str(len(content))
            }
        )
    else:
        # Local file storage
        file_path = file_service.get_file_path(file)
        return FastAPIFileResponse(
            path=file_path,
            filename=file.name,
            media_type=file.mime_type or "application/octet-stream"
        )


@router.get("/{file_id}/url")
async def get_download_url(
    file_id: UUID,
    expiration: int = Query(default=3600, ge=60, le=86400, description="URL expiration in seconds"),
    current_user: models.User = Depends(auth_service.get_current_user),
    db: Session = Depends(get_db)
):
    """
    Get a presigned download URL (S3 only)

    Query params:
    - expiration: URL validity in seconds (60-86400, default 3600)
    """
    file = file_service.get_file(db, current_user, file_id)
    url = file_service.get_file_download_url(file, expiration=expiration)

    return {"download_url": url, "expires_in": expiration, "filename": file.name}


@router.get("/download-all")
async def download_all_files(
    current_user: models.User = Depends(auth_service.get_current_user),
    db: Session = Depends(get_db)
):
    """
    Download all files as a ZIP archive
    """
    zip_buffer = file_service.create_zip_archive(db, current_user)

    return StreamingResponse(
        zip_buffer,
        media_type="application/zip",
        headers={"Content-Disposition": "attachment; filename=vibecloud-export.zip"}
    )


@router.delete("/{file_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_file(
    file_id: UUID,
    current_user: models.User = Depends(auth_service.get_current_user),
    db: Session = Depends(get_db)
):
    """
    Delete a file
    """
    file_service.delete_file(db, current_user, file_id)

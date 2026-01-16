import os
import math
import uuid
from datetime import datetime, timedelta
from uuid import UUID
from fastapi import APIRouter, Depends, UploadFile, File, HTTPException, status
from sqlalchemy.orm import Session
from app import models
from app.database import get_db
from app.config import settings
from app.services import auth_service, s3_client
from app.schemas.multipart import (
    InitiateUploadRequest,
    InitiateUploadResponse,
    UploadChunkResponse,
    CompleteUploadResponse,
    UploadStatusResponse,
)
from app.schemas.file import FileResponse

router = APIRouter()


@router.post("/initiate", response_model=InitiateUploadResponse)
async def initiate_upload(
    request: InitiateUploadRequest,
    current_user: models.User = Depends(auth_service.get_current_user),
    db: Session = Depends(get_db)
):
    """
    Start a new multipart upload.
    Returns upload_id, chunk_size, and total_chunks.
    """
    # Validate total size
    if request.total_size > settings.MAX_FILE_SIZE:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File too large. Maximum size is {settings.MAX_FILE_SIZE // (1024*1024*1024)} GB"
        )

    # Check storage quota
    if current_user.storage_used_bytes + request.total_size > current_user.storage_quota_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Storage quota exceeded"
        )

    # Calculate chunks
    chunk_size = settings.CHUNK_SIZE
    total_chunks = math.ceil(request.total_size / chunk_size)

    # Generate file ID and S3 key
    file_id = uuid.uuid4()
    if request.is_encrypted:
        ext = ".enc"
    else:
        ext = os.path.splitext(request.filename)[1] or ""
    s3_key = f"{current_user.id}/{file_id}{ext}"

    # Create S3 multipart upload
    content_type = "application/octet-stream" if request.is_encrypted else request.content_type
    s3_upload_id = s3_client.create_multipart_upload(s3_key, content_type)

    # Store in database
    upload = models.MultipartUpload(
        id=file_id,
        user_id=current_user.id,
        s3_upload_id=s3_upload_id,
        s3_key=s3_key,
        filename=request.filename,
        total_size=request.total_size,
        total_chunks=total_chunks,
        content_type=content_type,
        is_encrypted=request.is_encrypted,
        encryption_iv=request.encryption_iv,
        encryption_salt=request.encryption_salt,
        encrypted_name=request.encrypted_name,
        encrypted_name_iv=request.encrypted_name_iv,
        original_name=request.original_name,
        original_mime_type=request.original_mime_type,
        expires_at=datetime.utcnow() + timedelta(hours=settings.UPLOAD_EXPIRY_HOURS)
    )
    db.add(upload)
    db.commit()

    return InitiateUploadResponse(
        upload_id=file_id,
        chunk_size=chunk_size,
        total_chunks=total_chunks
    )


@router.post("/{upload_id}/chunk/{part_number}", response_model=UploadChunkResponse)
async def upload_chunk(
    upload_id: UUID,
    part_number: int,
    file: UploadFile = File(...),
    current_user: models.User = Depends(auth_service.get_current_user),
    db: Session = Depends(get_db)
):
    """
    Upload a single chunk of a multipart upload.
    Part numbers start from 1.
    """
    # Get upload record
    upload = db.query(models.MultipartUpload).filter(
        models.MultipartUpload.id == upload_id,
        models.MultipartUpload.user_id == current_user.id,
        models.MultipartUpload.status == "in_progress"
    ).first()

    if not upload:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Upload not found or expired"
        )

    # Validate part number
    if part_number < 1 or part_number > upload.total_chunks:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid part number. Must be 1-{upload.total_chunks}"
        )

    # Check if already uploaded (for resume support)
    existing = db.query(models.UploadedPart).filter(
        models.UploadedPart.upload_id == upload_id,
        models.UploadedPart.part_number == part_number
    ).first()

    if existing:
        # Part already uploaded, return existing info
        return UploadChunkResponse(
            part_number=part_number,
            etag=existing.etag,
            uploaded_chunks=upload.uploaded_chunks,
            total_chunks=upload.total_chunks
        )

    # Read chunk data
    chunk_data = await file.read()

    # Upload to S3
    etag = s3_client.upload_part(
        upload.s3_key,
        upload.s3_upload_id,
        part_number,
        chunk_data
    )

    # Record part in database
    part = models.UploadedPart(
        upload_id=upload_id,
        part_number=part_number,
        etag=etag,
        size_bytes=len(chunk_data)
    )
    db.add(part)

    upload.uploaded_chunks += 1
    db.commit()

    return UploadChunkResponse(
        part_number=part_number,
        etag=etag,
        uploaded_chunks=upload.uploaded_chunks,
        total_chunks=upload.total_chunks
    )


@router.post("/{upload_id}/complete", response_model=CompleteUploadResponse)
async def complete_upload(
    upload_id: UUID,
    current_user: models.User = Depends(auth_service.get_current_user),
    db: Session = Depends(get_db)
):
    """
    Complete multipart upload and create the file record.
    """
    upload = db.query(models.MultipartUpload).filter(
        models.MultipartUpload.id == upload_id,
        models.MultipartUpload.user_id == current_user.id,
        models.MultipartUpload.status == "in_progress"
    ).first()

    if not upload:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Upload not found"
        )

    # Verify all parts uploaded
    parts = db.query(models.UploadedPart).filter(
        models.UploadedPart.upload_id == upload_id
    ).order_by(models.UploadedPart.part_number).all()

    if len(parts) != upload.total_chunks:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Missing chunks. Uploaded: {len(parts)}/{upload.total_chunks}"
        )

    # Complete S3 multipart upload
    parts_list = [{"PartNumber": p.part_number, "ETag": p.etag} for p in parts]
    s3_client.complete_multipart_upload(upload.s3_key, upload.s3_upload_id, parts_list)

    # Calculate actual size from parts
    actual_size = sum(p.size_bytes for p in parts)

    # Create file record
    db_file = models.File(
        id=upload.id,
        user_id=current_user.id,
        name=upload.original_name if upload.is_encrypted else upload.filename,
        s3_key=upload.s3_key,
        size_bytes=actual_size,
        mime_type=upload.content_type,
        is_encrypted=upload.is_encrypted,
        encryption_iv=upload.encryption_iv,
        encryption_salt=upload.encryption_salt,
        encrypted_name=upload.encrypted_name,
        encrypted_name_iv=upload.encrypted_name_iv,
        original_mime_type=upload.original_mime_type
    )
    db.add(db_file)

    # Update user storage
    current_user.storage_used_bytes += actual_size

    # Mark upload complete
    upload.status = "completed"

    db.commit()
    db.refresh(db_file)

    return CompleteUploadResponse(
        file=FileResponse(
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
    )


@router.get("/{upload_id}/status", response_model=UploadStatusResponse)
async def get_upload_status(
    upload_id: UUID,
    current_user: models.User = Depends(auth_service.get_current_user),
    db: Session = Depends(get_db)
):
    """
    Get status of a multipart upload (for resumability).
    """
    upload = db.query(models.MultipartUpload).filter(
        models.MultipartUpload.id == upload_id,
        models.MultipartUpload.user_id == current_user.id
    ).first()

    if not upload:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Upload not found"
        )

    parts = db.query(models.UploadedPart.part_number).filter(
        models.UploadedPart.upload_id == upload_id
    ).all()

    return UploadStatusResponse(
        upload_id=upload.id,
        filename=upload.filename,
        total_size=upload.total_size,
        total_chunks=upload.total_chunks,
        uploaded_chunks=upload.uploaded_chunks,
        uploaded_parts=[p.part_number for p in parts],
        status=upload.status,
        created_at=upload.created_at,
        expires_at=upload.expires_at
    )


@router.delete("/{upload_id}", status_code=status.HTTP_204_NO_CONTENT)
async def abort_upload(
    upload_id: UUID,
    current_user: models.User = Depends(auth_service.get_current_user),
    db: Session = Depends(get_db)
):
    """
    Abort/cancel a multipart upload.
    """
    upload = db.query(models.MultipartUpload).filter(
        models.MultipartUpload.id == upload_id,
        models.MultipartUpload.user_id == current_user.id,
        models.MultipartUpload.status == "in_progress"
    ).first()

    if not upload:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Upload not found"
        )

    # Abort S3 multipart upload
    try:
        s3_client.abort_multipart_upload(upload.s3_key, upload.s3_upload_id)
    except Exception:
        pass  # Continue even if S3 abort fails

    # Delete parts and mark upload as aborted
    db.query(models.UploadedPart).filter(
        models.UploadedPart.upload_id == upload_id
    ).delete()
    upload.status = "aborted"
    db.commit()

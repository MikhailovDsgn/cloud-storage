import boto3
from botocore.config import Config
from botocore.exceptions import ClientError
from app.config import settings
import logging

logger = logging.getLogger(__name__)

_s3_client = None


def get_s3_client():
    """Create and return an S3 client configured for Timeweb Cloud"""
    global _s3_client
    if _s3_client is None:
        _s3_client = boto3.client(
            "s3",
            endpoint_url=settings.S3_ENDPOINT_URL,
            aws_access_key_id=settings.S3_ACCESS_KEY,
            aws_secret_access_key=settings.S3_SECRET_KEY,
            region_name=settings.S3_REGION,
            config=Config(
                signature_version="s3v4",
                s3={"addressing_style": "path"}
            )
        )
    return _s3_client


def upload_file_to_s3(file_bytes: bytes, s3_key: str, content_type: str) -> bool:
    """
    Upload file bytes to S3

    Args:
        file_bytes: File content as bytes
        s3_key: The S3 object key (path in bucket)
        content_type: MIME type of the file

    Returns:
        True if successful, raises exception otherwise
    """
    client = get_s3_client()
    try:
        client.put_object(
            Bucket=settings.S3_BUCKET_NAME,
            Key=s3_key,
            Body=file_bytes,
            ContentType=content_type
        )
        logger.info(f"Successfully uploaded {s3_key} to S3")
        return True
    except ClientError as e:
        logger.error(f"Failed to upload {s3_key}: {e}")
        raise


def download_file_from_s3(s3_key: str) -> bytes:
    """
    Download file from S3

    Args:
        s3_key: The S3 object key

    Returns:
        File content as bytes
    """
    client = get_s3_client()
    try:
        response = client.get_object(
            Bucket=settings.S3_BUCKET_NAME,
            Key=s3_key
        )
        return response["Body"].read()
    except ClientError as e:
        logger.error(f"Failed to download {s3_key}: {e}")
        raise


def delete_file_from_s3(s3_key: str) -> bool:
    """
    Delete file from S3

    Args:
        s3_key: The S3 object key

    Returns:
        True if successful
    """
    client = get_s3_client()
    try:
        client.delete_object(
            Bucket=settings.S3_BUCKET_NAME,
            Key=s3_key
        )
        logger.info(f"Successfully deleted {s3_key} from S3")
        return True
    except ClientError as e:
        logger.error(f"Failed to delete {s3_key}: {e}")
        raise


def generate_presigned_url(s3_key: str, expiration: int = 3600) -> str:
    """
    Generate a presigned URL for downloading a file

    Args:
        s3_key: The S3 object key
        expiration: URL expiration time in seconds (default 1 hour)

    Returns:
        Presigned URL string
    """
    client = get_s3_client()
    try:
        url = client.generate_presigned_url(
            "get_object",
            Params={
                "Bucket": settings.S3_BUCKET_NAME,
                "Key": s3_key
            },
            ExpiresIn=expiration
        )
        return url
    except ClientError as e:
        logger.error(f"Failed to generate presigned URL for {s3_key}: {e}")
        raise


def check_file_exists(s3_key: str) -> bool:
    """
    Check if a file exists in S3

    Args:
        s3_key: The S3 object key

    Returns:
        True if file exists, False otherwise
    """
    client = get_s3_client()
    try:
        client.head_object(
            Bucket=settings.S3_BUCKET_NAME,
            Key=s3_key
        )
        return True
    except ClientError as e:
        if e.response["Error"]["Code"] == "404":
            return False
        raise


# Multipart Upload Functions

def create_multipart_upload(s3_key: str, content_type: str) -> str:
    """
    Initialize a multipart upload

    Args:
        s3_key: The S3 object key
        content_type: MIME type of the file

    Returns:
        S3 Upload ID for the multipart upload
    """
    client = get_s3_client()
    try:
        response = client.create_multipart_upload(
            Bucket=settings.S3_BUCKET_NAME,
            Key=s3_key,
            ContentType=content_type
        )
        upload_id = response["UploadId"]
        logger.info(f"Created multipart upload for {s3_key}, UploadId: {upload_id}")
        return upload_id
    except ClientError as e:
        logger.error(f"Failed to create multipart upload for {s3_key}: {e}")
        raise


def upload_part(s3_key: str, upload_id: str, part_number: int, data: bytes) -> str:
    """
    Upload a single part of a multipart upload

    Args:
        s3_key: The S3 object key
        upload_id: The multipart upload ID
        part_number: Part number (1-10000)
        data: Part data as bytes

    Returns:
        ETag of the uploaded part
    """
    client = get_s3_client()
    try:
        response = client.upload_part(
            Bucket=settings.S3_BUCKET_NAME,
            Key=s3_key,
            UploadId=upload_id,
            PartNumber=part_number,
            Body=data
        )
        etag = response["ETag"]
        logger.debug(f"Uploaded part {part_number} for {s3_key}, ETag: {etag}")
        return etag
    except ClientError as e:
        logger.error(f"Failed to upload part {part_number} for {s3_key}: {e}")
        raise


def complete_multipart_upload(s3_key: str, upload_id: str, parts: list[dict]) -> dict:
    """
    Complete a multipart upload

    Args:
        s3_key: The S3 object key
        upload_id: The multipart upload ID
        parts: List of {"PartNumber": int, "ETag": str}

    Returns:
        S3 response with Location, Bucket, Key, ETag
    """
    client = get_s3_client()
    try:
        response = client.complete_multipart_upload(
            Bucket=settings.S3_BUCKET_NAME,
            Key=s3_key,
            UploadId=upload_id,
            MultipartUpload={"Parts": parts}
        )
        logger.info(f"Completed multipart upload for {s3_key}")
        return response
    except ClientError as e:
        logger.error(f"Failed to complete multipart upload for {s3_key}: {e}")
        raise


def abort_multipart_upload(s3_key: str, upload_id: str) -> None:
    """
    Abort/cancel a multipart upload

    Args:
        s3_key: The S3 object key
        upload_id: The multipart upload ID
    """
    client = get_s3_client()
    try:
        client.abort_multipart_upload(
            Bucket=settings.S3_BUCKET_NAME,
            Key=s3_key,
            UploadId=upload_id
        )
        logger.info(f"Aborted multipart upload for {s3_key}")
    except ClientError as e:
        logger.error(f"Failed to abort multipart upload for {s3_key}: {e}")
        raise


def list_multipart_parts(s3_key: str, upload_id: str) -> list[dict]:
    """
    List uploaded parts for a multipart upload

    Args:
        s3_key: The S3 object key
        upload_id: The multipart upload ID

    Returns:
        List of parts with PartNumber, ETag, Size
    """
    client = get_s3_client()
    try:
        response = client.list_parts(
            Bucket=settings.S3_BUCKET_NAME,
            Key=s3_key,
            UploadId=upload_id
        )
        return response.get("Parts", [])
    except ClientError as e:
        logger.error(f"Failed to list parts for {s3_key}: {e}")
        raise

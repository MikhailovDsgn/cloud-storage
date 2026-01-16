from pydantic_settings import BaseSettings
from typing import Optional
import os


class Settings(BaseSettings):
    DATABASE_URL: str
    SECRET_KEY: str
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    UPLOAD_DIR: str = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "uploads")
    MAX_FILE_SIZE: int = 1024 * 1024 * 1024  # 1 GB
    CHUNK_SIZE: int = 5 * 1024 * 1024  # 5 MB (S3 multipart minimum)
    UPLOAD_EXPIRY_HOURS: int = 24  # Multipart upload expiry

    # S3 Configuration (Timeweb Cloud)
    S3_ENDPOINT_URL: Optional[str] = None
    S3_BUCKET_NAME: Optional[str] = None
    S3_ACCESS_KEY: Optional[str] = None
    S3_SECRET_KEY: Optional[str] = None
    S3_REGION: str = "ru-1"
    USE_S3_STORAGE: bool = False

    class Config:
        env_file = ".env"


settings = Settings()

# Create upload directory if not using S3
if not settings.USE_S3_STORAGE:
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)

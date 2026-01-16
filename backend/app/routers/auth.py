import secrets
import base64
from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session
from app import schemas
from app.database import get_db
from app.services import auth_service
from app import models

router = APIRouter()


@router.post("/register", response_model=schemas.AuthResponse, status_code=status.HTTP_201_CREATED)
async def register(user_data: schemas.UserRegister, db: Session = Depends(get_db)):
    """
    Register a new user

    - **email**: Valid email address (unique)
    - **password**: Minimum 8 characters
    """
    return await auth_service.register_user(db, user_data)


@router.post("/login", response_model=schemas.AuthResponse)
async def login(user_data: schemas.UserLogin, db: Session = Depends(get_db)):
    """
    Login user

    - **email**: Registered email address
    - **password**: User password

    **Rate limiting**: 3 attempts, 5 minute timeout
    """
    return await auth_service.login_user(db, user_data)


@router.get("/me", response_model=schemas.UserResponse)
async def get_current_user(current_user: models.User = Depends(auth_service.get_current_user)):
    """
    Get current user information (requires authentication)
    """
    return schemas.UserResponse(
        id=current_user.id,
        email=current_user.email,
        storage_used=current_user.storage_used_bytes,
        storage_quota=current_user.storage_quota_bytes,
        storage_used_percent=round(
            (current_user.storage_used_bytes / current_user.storage_quota_bytes) * 100, 2
        ) if current_user.storage_quota_bytes > 0 else 0
    )


@router.post("/encryption-salt")
async def get_or_create_encryption_salt(
    current_user: models.User = Depends(auth_service.get_current_user),
    db: Session = Depends(get_db)
):
    """
    Get or create user's encryption salt for E2E encryption.
    Salt is generated once and stored server-side.
    """
    if not current_user.encryption_salt:
        # Generate 32 random bytes, base64 encode
        salt_bytes = secrets.token_bytes(32)
        current_user.encryption_salt = base64.b64encode(salt_bytes).decode('utf-8')
        db.commit()
        db.refresh(current_user)

    return {"salt": current_user.encryption_salt}

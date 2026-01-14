from datetime import datetime, timedelta
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session
from app import models, schemas
from app.database import get_db
from app.utils.security import verify_password, get_password_hash, create_access_token, decode_access_token

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/login")


async def register_user(db: Session, user_data: schemas.UserRegister) -> schemas.AuthResponse:
    """Register a new user"""
    # Check if user exists
    existing_user = db.query(models.User).filter(
        models.User.email == user_data.email.lower()
    ).first()

    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered"
        )

    # Create new user
    hashed_password = get_password_hash(user_data.password)
    db_user = models.User(
        email=user_data.email.lower(),
        password_hash=hashed_password
    )

    db.add(db_user)
    db.commit()
    db.refresh(db_user)

    # Generate token
    access_token = create_access_token(data={"sub": str(db_user.id)})

    # Prepare user response
    user_response = schemas.UserResponse(
        id=db_user.id,
        email=db_user.email,
        storage_used=db_user.storage_used_bytes,
        storage_quota=db_user.storage_quota_bytes,
        storage_used_percent=round(
            (db_user.storage_used_bytes / db_user.storage_quota_bytes) * 100, 2
        ) if db_user.storage_quota_bytes > 0 else 0
    )

    return schemas.AuthResponse(
        access_token=access_token,
        token_type="bearer",
        user=user_response
    )


async def login_user(db: Session, user_data: schemas.UserLogin) -> schemas.AuthResponse:
    """Login user with rate limiting"""
    # Find user
    user = db.query(models.User).filter(
        models.User.email == user_data.email.lower()
    ).first()

    # Rate limiting check
    if user and user.failed_login_attempts >= 3:
        if user.last_failed_login:
            time_diff = (datetime.utcnow() - user.last_failed_login).seconds
            if time_diff < 300:  # 5 minutes
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=f"Too many failed attempts. Try again in {300 - time_diff} seconds."
                )
            else:
                # Reset attempts after timeout
                user.failed_login_attempts = 0
                db.commit()

    # Verify credentials
    if not user or not verify_password(user_data.password, user.password_hash):
        if user:
            user.failed_login_attempts += 1
            user.last_failed_login = datetime.utcnow()
            db.commit()

        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid credentials"
        )

    # Reset failed attempts on successful login
    user.failed_login_attempts = 0
    db.commit()

    # Generate token
    access_token = create_access_token(data={"sub": str(user.id)})

    # Prepare user response
    user_response = schemas.UserResponse(
        id=user.id,
        email=user.email,
        storage_used=user.storage_used_bytes,
        storage_quota=user.storage_quota_bytes,
        storage_used_percent=round(
            (user.storage_used_bytes / user.storage_quota_bytes) * 100, 2
        ) if user.storage_quota_bytes > 0 else 0
    )

    return schemas.AuthResponse(
        access_token=access_token,
        token_type="bearer",
        user=user_response
    )


async def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db)
) -> models.User:
    """Get current user from JWT token"""
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )

    payload = decode_access_token(token)
    if payload is None:
        raise credentials_exception

    user_id: str = payload.get("sub")
    if user_id is None:
        raise credentials_exception

    user = db.query(models.User).filter(models.User.id == user_id).first()
    if user is None:
        raise credentials_exception

    return user

import os
import shutil
from pathlib import Path
from uuid import uuid4
from typing import List
from fastapi import UploadFile, HTTPException


def _storage():
    """Uploads go to the disk or the S3 bucket (imported here: app.services
    itself imports this module)."""
    from app.services import storage
    return storage

PROFILE_PHOTO_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}


class FileUploader:
    def __init__(self):
        self.base_dir = Path("uploads")
        self.profile_dir = self.base_dir / "profiles"
        self.cruise_dir = self.base_dir / "cruises"
        self.request_dir = self.base_dir / "requests"

        # Create directories if not exist
        self.profile_dir.mkdir(parents=True, exist_ok=True)
        self.cruise_dir.mkdir(parents=True, exist_ok=True)
        self.request_dir.mkdir(parents=True, exist_ok=True)

    # =====================================================
    # Common Image Validation
    # =====================================================
    def validate_image(self, file: UploadFile):
        """Validate image size (max 5MB). Content-type checked at endpoint level."""

        ct = (file.content_type or "").lower()
        if ct and not ct.startswith("image/"):
            raise HTTPException(status_code=400, detail="Only image files allowed")

        # Check file size
        file.file.seek(0, 2)
        size = file.file.tell()
        file.file.seek(0)

        if size > 5 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="File too large (max 5MB)")

    # =====================================================
    # Profile Image Upload
    # =====================================================
    def save_profile_image(self, file: UploadFile, user_id: int) -> str:
        """Save user profile image"""

        self.validate_image(file)

        # Photos only — never an .svg / .html that would be served as a page
        ext = os.path.splitext(file.filename or "")[1].lower()
        if ext not in PROFILE_PHOTO_EXTENSIONS:
            raise HTTPException(status_code=400, detail="Only JPG, PNG, WebP or GIF images are allowed")
        filename = f"profile_{user_id}_{uuid4().hex}{ext}"
        return _storage().save(f"uploads/profiles/{filename}", file.file.read(), file.content_type)

    # =====================================================
    # Generic File Delete (FIX FOR YOUR ERROR)
    # =====================================================
    def delete_file(self, file_path: str):
        """Delete any uploaded file safely"""

        if not file_path:
            return

        try:
            _storage().delete(file_path)   # disk or S3; relative path like uploads/profiles/xxx.jpg
        except Exception as e:
            print(f"File deletion failed: {e}")

    # =====================================================
    # Cruise Image Upload
    # =====================================================
    def save_cruise_image(self, file: UploadFile, cruise_id: int) -> str:
        """Save cruise image"""

        self.validate_image(file)

        ext = os.path.splitext(file.filename)[1].lower()
        filename = f"cruise_{cruise_id}_{uuid4().hex}{ext}"
        return _storage().save(f"uploads/cruises/{filename}", file.file.read(), file.content_type)

    # =====================================================
    # Cruise Request Image Upload
    # =====================================================
    def save_request_image(self, file: UploadFile, request_id: int, index: int) -> str:
        """Save single cruise request image"""

        self.validate_image(file)

        ext = os.path.splitext(file.filename)[1].lower()
        filename = f"request_{request_id}_{index}_{uuid4().hex}{ext}"
        return _storage().save(f"uploads/requests/{filename}", file.file.read(), file.content_type)

    def save_multiple_request_images(self, files: List[UploadFile], request_id: int) -> List[str]:
        """Save multiple request images"""

        saved_paths = []

        for index, file in enumerate(files):
            try:
                path = self.save_request_image(file, request_id, index)
                saved_paths.append(path)
            except Exception as e:
                print(f"Failed to save image {index}: {e}")
                continue

        return saved_paths


# Global instance (recommended usage)
file_uploader = FileUploader()
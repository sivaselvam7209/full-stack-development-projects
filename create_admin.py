import sys
import os
 
# Ensure the script's directory is in Python's path
sys.path.insert(0, os.path.dirname(__file__))
 
from app.db.session import SessionLocal
from app.models import Admin  # or AdminUser – check the actual model name
from passlib.context import CryptContext
 
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
 
def create_admin():
    db = SessionLocal()
    email = os.getenv("ADMIN_EMAIL", "admin@example.com")
    password = os.getenv("ADMIN_PASSWORD")
    if not password:
        sys.exit("Set ADMIN_PASSWORD (and ADMIN_EMAIL) in the environment before running this script.")

    # Remove ALL existing admins so the correct one is always created fresh
    deleted = db.query(Admin).delete()
    db.commit()
    if deleted:
        print(f"Removed {deleted} old admin(s).")

    hashed_password = pwd_context.hash(password)
    admin = Admin(
        email=email,
        password_hash=hashed_password,
        is_active=True
    )
    db.add(admin)
    db.commit()
    db.refresh(admin)
    db.close()
    print(f"Admin created: {email}")
 
if __name__ == "__main__":
    create_admin()
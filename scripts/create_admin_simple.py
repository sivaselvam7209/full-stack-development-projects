# scripts/create_admin_simple.py
import sys
import os
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import psycopg2
from psycopg2.extensions import ISOLATION_LEVEL_AUTOCOMMIT
import bcrypt

from app.core.config import settings

# Connection details come from the .env file (DATABASE_URL) — nothing hardcoded.
DATABASE_URL = settings.DATABASE_URL

def hash_password(password: str) -> str:
    """Simple password hashing using bcrypt"""
    salt = bcrypt.gensalt()
    hashed = bcrypt.hashpw(password.encode('utf-8'), salt)
    return hashed.decode('utf-8')

def create_admin():
    print("=" * 50)
    print("🚀 CREATING ADMIN USER")
    print("=" * 50)
    
    # Admin credentials
    email = os.getenv("ADMIN_EMAIL", "admin@example.com")
    password = os.getenv("ADMIN_PASSWORD")
    if not password:
        sys.exit("Set ADMIN_PASSWORD (and ADMIN_EMAIL) in the environment before running this script.")
    
    try:
        # Connect to database
        conn = psycopg2.connect(DATABASE_URL)
        conn.set_isolation_level(ISOLATION_LEVEL_AUTOCOMMIT)
        cursor = conn.cursor()

        print(f"✅ Connected to database: {conn.get_dsn_parameters().get('dbname')}")
        
        # Check if admin already exists
        cursor.execute("SELECT id FROM admins WHERE email = %s", (email,))
        existing = cursor.fetchone()
        
        if existing:
            print(f"❌ Admin with email {email} already exists!")
            return
        
        # Hash password
        hashed_password = hash_password(password)
        
        # Insert admin
        cursor.execute("""
            INSERT INTO admins (email, password_hash, role, is_active)
            VALUES (%s, %s, %s, %s)
            RETURNING id
        """, (email, hashed_password, 'admin', True))
        
        admin_id = cursor.fetchone()[0]
        
        print(f"\n✅ ADMIN CREATED SUCCESSFULLY!")
        print(f"   ID: {admin_id}")
        print(f"   Email: {email}")
        print(f"   Role: admin")
        
        # Verify the admin was created
        cursor.execute("SELECT id, email, role FROM admins WHERE id = %s", (admin_id,))
        admin = cursor.fetchone()
        print(f"\n📋 Verification: {admin}")
        
    except Exception as e:
        print(f"❌ Error: {e}")
    
    finally:
        if 'cursor' in locals():
            cursor.close()
        if 'conn' in locals():
            conn.close()
        print("\n🔌 Database connection closed")

if __name__ == "__main__":
    create_admin()
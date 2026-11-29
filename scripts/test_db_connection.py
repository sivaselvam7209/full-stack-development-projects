# scripts/test_db_connection.py
import sys
import os
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import re

from app.core.config import settings
from sqlalchemy import create_engine, text


def _mask(url: str) -> str:
    """Hide credentials before printing the connection URL."""
    return re.sub(r"://[^@/]*@", "://***:***@", url)


def test_connection():
    print("=" * 50)
    print("🔌 TEST DATABASE CONNECTION")
    print("=" * 50)
    print(f"Database: {settings.POSTGRES_DB}")
    print(f"Server: {settings.POSTGRES_SERVER}")
    print(f"Port: {settings.POSTGRES_PORT}")
    print(f"User: {settings.POSTGRES_USER}")
    print(f"Password: {'*' * len(settings.POSTGRES_PASSWORD)}")
    print(f"URL: {_mask(settings.DATABASE_URL)}")
    print("-" * 50)
    
    try:
        # Try to connect
        engine = create_engine(settings.DATABASE_URL)
        with engine.connect() as conn:
            result = conn.execute(text("SELECT 1"))
            print("✅ SUCCESS: Connected to database!")
            
            # Get PostgreSQL version
            version = conn.execute(text("SELECT version()")).scalar()
            print(f"📊 PostgreSQL version: {version[:50]}...")
            
    except Exception as e:
        print(f"❌ FAILED: {e}")
    
    print("=" * 50)

if __name__ == "__main__":
    test_connection()
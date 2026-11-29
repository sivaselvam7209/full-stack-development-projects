# scripts/check_tables.py
import sys
import os
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.db.session import engine
from sqlalchemy import inspect

def check_tables():
    print("🔍 Checking existing tables...")
    inspector = inspect(engine)
    tables = inspector.get_table_names()
    
    if tables:
        print(f"✅ Tables found: {', '.join(tables)}")
    else:
        print("❌ No tables found in database")
    
    return tables

if __name__ == "__main__":
    check_tables()
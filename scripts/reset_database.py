# scripts/reset_database.py
import sys
import os
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.db.base import Base
from app.db.session import engine
from app.core.config import settings

# Import ALL models
from app.models.user import User
from app.models.admin import Admin
from app.models.cruise import Cruise
from app.models.cruise_image import CruiseImage
from app.models.booking import Booking
from app.models.request import CruiseRequest

def reset_database():
    print("=" * 50)
    print("🔄 RESET DATABASE")
    print("=" * 50)
    
    try:
        # Drop all tables
        print("Dropping all tables...")
        Base.metadata.drop_all(bind=engine)
        print("✅ All tables dropped!")
        
        # Create all tables
        print("Creating all tables...")
        Base.metadata.create_all(bind=engine)
        print("✅ All tables created!")
        
        # Verify
        from sqlalchemy import inspect
        inspector = inspect(engine)
        tables = inspector.get_table_names()
        
        print("\n📋 Tables now in database:")
        for table in tables:
            print(f"   - {table}")
            
    except Exception as e:
        print(f"❌ Error: {e}")
    
    print("=" * 50)

if __name__ == "__main__":
    confirm = input("This will DELETE ALL DATA! Are you sure? (yes/no): ")
    if confirm.lower() == "yes":
        reset_database()
    else:
        print("Cancelled.")
# # scripts/force_create_tables.py
# import sys
# import os
# sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# from app.db.base import Base
# from app.db.session import engine
# from app.core.config import settings

# # Import ALL models
# from app.models.user import User
# from app.models.admin import Admin
# from app.models.cruise import Cruise
# from app.models.cruise_image import CruiseImage
# from app.models.booking import Booking
# from app.models.request import CruiseRequest

# def create_tables():
#     print("=" * 50)
#     print("🚀 FORCE CREATE TABLES")
#     print("=" * 50)
#     print(f"Database: {settings.POSTGRES_DB}")
#     print(f"Host: {settings.POSTGRES_SERVER}")
#     print(f"User: {settings.POSTGRES_USER}")
#     print("-" * 50)
    
#     try:
#         # Create all tables
#         print("Creating tables...")
#         Base.metadata.create_all(bind=engine)
#         print("✅ Table creation command executed!")
        
#         # Verify tables were created
#         from sqlalchemy import inspect
#         inspector = inspect(engine)
#         tables = inspector.get_table_names()
        
#         print("\n📋 Tables created:")
#         if tables:
#             for table in tables:
#                 print(f"   - {table}")
#         else:
#             print("   ❌ No tables found!")
            
#     except Exception as e:
#         print(f"❌ Error: {e}")
    
#     print("=" * 50)

# if __name__ == "__main__":
#     create_tables()
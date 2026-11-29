# # scripts/create_tables_direct.py
# import sys
# import os
# sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# from sqlalchemy import create_engine, MetaData
# from app.core.config import settings

# # Direct connection without using app modules
# DATABASE_URL = f"postgresql://{settings.POSTGRES_USER}:{settings.POSTGRES_PASSWORD}@{settings.POSTGRES_SERVER}:{settings.POSTGRES_PORT}/{settings.POSTGRES_DB}"
# engine = create_engine(DATABASE_URL)
# metadata = MetaData()

# def create_tables_direct():
#     print("=" * 50)
#     print("🚀 CREATE TABLES DIRECTLY")
#     print("=" * 50)
    
#     # Define tables directly
#     from sqlalchemy import Table, Column, Integer, String, Boolean, DateTime, Float, Date, Text, ForeignKey, Enum
#     from sqlalchemy.sql import func
#     import enum
    
#     # Define enums
#     class UserRole(enum.Enum):
#         TRAVELER = "traveler"
#         VENDOR = "vendor"
    
#     class RequestType(enum.Enum):
#         ADD_CRUISE = "add_cruise"
#         UPDATE_CRUISE = "update_cruise"
#         DELETE_CRUISE = "delete_cruise"
    
#     class RequestStatus(enum.Enum):
#         PENDING = "pending"
#         APPROVED = "approved"
#         REJECTED = "rejected"
    
#     # Users table
#     users = Table('users', metadata,
#         Column('id', Integer, primary_key=True),
#         Column('full_name', String(100)),
#         Column('email', String(255), unique=True, nullable=False),
#         Column('password_hash', String(255), nullable=False),
#         Column('role', Enum(UserRole), nullable=False),
#         Column('preferred_language', String(10), default='en'),
#         Column('location', String(255)),
#         Column('profile_image', String(255)),
#         Column('is_active', Boolean, default=True),
#         Column('mobile_number', String(20)),
#         Column('created_at', DateTime(timezone=True), server_default=func.now()),
#         Column('updated_at', DateTime(timezone=True), onupdate=func.now())
#     )
    
#     # Admins table
#     admins = Table('admins', metadata,
#         Column('id', Integer, primary_key=True),
#         Column('email', String(255), unique=True, nullable=False),
#         Column('password_hash', String(255), nullable=False),
#         Column('role', String(50), default='admin'),
#         Column('is_active', Boolean, default=True),
#         Column('created_at', DateTime(timezone=True), server_default=func.now()),
#         Column('updated_at', DateTime(timezone=True), onupdate=func.now())
#     )
    
#     # Cruises table
#     cruises = Table('cruises', metadata,
#         Column('id', Integer, primary_key=True),
#         Column('name', String(200), nullable=False),
#         Column('description', Text),
#         Column('destination', String(100), nullable=False),
#         Column('duration_days', Integer, nullable=False),
#         Column('duration_nights', Integer, nullable=False),
#         Column('base_price', Float, nullable=False),
#         Column('currency', String(10), default='EGP'),
#         Column('departure_port', String(100), nullable=False),
#         Column('arrival_port', String(100), nullable=False),
#         Column('route_type', String(50), nullable=False),
#         Column('start_date', Date, nullable=False),
#         Column('end_date', Date, nullable=False),
#         Column('status', String(20), default='active'),
#         Column('max_capacity', Integer),
#         Column('is_featured', Boolean, default=False),
#         Column('admin_id', Integer, ForeignKey('admins.id')),
#         Column('vendor_id', Integer, ForeignKey('users.id')),
#         Column('created_at', DateTime(timezone=True), server_default=func.now()),
#         Column('updated_at', DateTime(timezone=True), onupdate=func.now())
#     )
    
#     # Cruise images table
#     cruise_images = Table('cruise_images', metadata,
#         Column('id', Integer, primary_key=True),
#         Column('image_url', String(500), nullable=False),
#         Column('is_primary', Boolean, default=False),
#         Column('caption', Text),
#         Column('cruise_id', Integer, ForeignKey('cruises.id'), nullable=False),
#         Column('created_at', DateTime(timezone=True), server_default=func.now()),
#         Column('updated_at', DateTime(timezone=True), onupdate=func.now())
#     )
    
#     # Bookings table
#     bookings = Table('bookings', metadata,
#         Column('id', Integer, primary_key=True),
#         Column('booking_reference', String(50), unique=True, nullable=False),
#         Column('total_amount', Float, nullable=False),
#         Column('booking_status', String(20), default='pending'),
#         Column('booking_date', Date, nullable=False),
#         Column('number_of_guests', Integer, nullable=False),
#         Column('cruise_id', Integer, ForeignKey('cruises.id'), nullable=False),
#         Column('user_id', Integer, ForeignKey('users.id'), nullable=False),
#         Column('created_at', DateTime(timezone=True), server_default=func.now()),
#         Column('updated_at', DateTime(timezone=True), onupdate=func.now())
#     )
    
#     # Cruise requests table
#     cruise_requests = Table('cruise_requests', metadata,
#         Column('id', Integer, primary_key=True),
#         Column('vendor_id', Integer, ForeignKey('users.id'), nullable=False),
#         Column('request_type', Enum(RequestType), nullable=False),
#         Column('cruise_id', Integer, ForeignKey('cruises.id')),
#         Column('cruise_data', Text),  # JSON stored as text
#         Column('description', Text),
#         Column('status', Enum(RequestStatus), default=RequestStatus.PENDING),
#         Column('admin_remark', Text),
#         Column('reviewed_at', DateTime(timezone=True)),
#         Column('reviewed_by', Integer, ForeignKey('admins.id')),
#         Column('created_at', DateTime(timezone=True), server_default=func.now()),
#         Column('updated_at', DateTime(timezone=True), onupdate=func.now())
#     )
    
#     try:
#         # Drop all tables first (optional)
#         response = input("Drop all existing tables first? (yes/no): ")
#         if response.lower() == 'yes':
#             metadata.drop_all(engine)
#             print("✅ Dropped all existing tables")
        
#         # Create all tables
#         metadata.create_all(engine)
#         print("✅ Created all tables successfully!")
        
#         # List tables
#         from sqlalchemy import inspect
#         inspector = inspect(engine)
#         tables = inspector.get_table_names()
#         print(f"\n📋 Tables in database: {', '.join(tables)}")
        
#     except Exception as e:
#         print(f"❌ Error: {e}")

# if __name__ == "__main__":
#     create_tables_direct()
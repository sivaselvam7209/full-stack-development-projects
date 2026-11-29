# # scripts/create_tables_final.py - Completely independent script
# import psycopg2
# from psycopg2.extensions import ISOLATION_LEVEL_AUTOCOMMIT

# # Database connection parameters - use your .env values
# DB_NAME = "icruise_db"
# DB_USER = "postgres"
# DB_PASSWORD = "your-db-password"
# DB_HOST = "localhost"
# DB_PORT = "5432"

# def create_tables():
#     print("=" * 50)
#     print("🚀 CREATING DATABASE TABLES")
#     print("=" * 50)
    
#     # Connect to the database
#     try:
#         conn = psycopg2.connect(
#             database=DB_NAME,
#             user=DB_USER,
#             password=DB_PASSWORD,
#             host=DB_HOST,
#             port=DB_PORT
#         )
#         conn.set_isolation_level(ISOLATION_LEVEL_AUTOCOMMIT)
#         cursor = conn.cursor()
#         print("✅ Connected to database")
#     except Exception as e:
#         print(f"❌ Connection failed: {e}")
#         return
    
#     # Create tables using raw SQL
#     try:
#         # Create enum types first
#         print("\n📌 Creating enum types...")
        
#         # User role enum
#         cursor.execute("""
#             DO $$ BEGIN
#                 CREATE TYPE userrole AS ENUM ('traveler', 'vendor');
#             EXCEPTION
#                 WHEN duplicate_object THEN null;
#             END $$;
#         """)
#         print("  ✅ userrole enum")
        
#         # Request type enum
#         cursor.execute("""
#             DO $$ BEGIN
#                 CREATE TYPE requesttype AS ENUM ('add_cruise', 'update_cruise', 'delete_cruise');
#             EXCEPTION
#                 WHEN duplicate_object THEN null;
#             END $$;
#         """)
#         print("  ✅ requesttype enum")
        
#         # Request status enum
#         cursor.execute("""
#             DO $$ BEGIN
#                 CREATE TYPE requeststatus AS ENUM ('pending', 'approved', 'rejected');
#             EXCEPTION
#                 WHEN duplicate_object THEN null;
#             END $$;
#         """)
#         print("  ✅ requeststatus enum")
        
#         # Create users table
#         print("\n📌 Creating users table...")
#         cursor.execute("""
#             CREATE TABLE IF NOT EXISTS users (
#                 id SERIAL PRIMARY KEY,
#                 full_name VARCHAR(100),
#                 email VARCHAR(255) UNIQUE NOT NULL,
#                 password_hash VARCHAR(255) NOT NULL,
#                 role userrole NOT NULL,
#                 preferred_language VARCHAR(10) DEFAULT 'en',
#                 location VARCHAR(255),
#                 profile_image VARCHAR(255),
#                 is_active BOOLEAN DEFAULT TRUE,
#                 mobile_number VARCHAR(20),
#                 created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
#                 updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
#             )
#         """)
#         print("  ✅ users table")
        
#         # Create admins table
#         print("📌 Creating admins table...")
#         cursor.execute("""
#             CREATE TABLE IF NOT EXISTS admins (
#                 id SERIAL PRIMARY KEY,
#                 email VARCHAR(255) UNIQUE NOT NULL,
#                 password_hash VARCHAR(255) NOT NULL,
#                 role VARCHAR(50) DEFAULT 'admin',
#                 is_active BOOLEAN DEFAULT TRUE,
#                 created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
#                 updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
#             )
#         """)
#         print("  ✅ admins table")
        
#         # Create cruises table
#         print("📌 Creating cruises table...")
#         cursor.execute("""
#             CREATE TABLE IF NOT EXISTS cruises (
#                 id SERIAL PRIMARY KEY,
#                 name VARCHAR(200) NOT NULL,
#                 description TEXT,
#                 destination VARCHAR(100) NOT NULL,
#                 duration_days INTEGER NOT NULL,
#                 duration_nights INTEGER NOT NULL,
#                 base_price FLOAT NOT NULL,
#                 currency VARCHAR(10) DEFAULT 'EGP',
#                 departure_port VARCHAR(100) NOT NULL,
#                 arrival_port VARCHAR(100) NOT NULL,
#                 route_type VARCHAR(50) NOT NULL,
#                 start_date DATE NOT NULL,
#                 end_date DATE NOT NULL,
#                 status VARCHAR(20) DEFAULT 'active',
#                 max_capacity INTEGER,
#                 is_featured BOOLEAN DEFAULT FALSE,
#                 admin_id INTEGER REFERENCES admins(id) ON DELETE SET NULL,
#                 vendor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
#                 created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
#                 updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
#             )
#         """)
#         print("  ✅ cruises table")
        
#         # Create cruise_images table
#         print("📌 Creating cruise_images table...")
#         cursor.execute("""
#             CREATE TABLE IF NOT EXISTS cruise_images (
#                 id SERIAL PRIMARY KEY,
#                 image_url VARCHAR(500) NOT NULL,
#                 is_primary BOOLEAN DEFAULT FALSE,
#                 caption TEXT,
#                 cruise_id INTEGER NOT NULL REFERENCES cruises(id) ON DELETE CASCADE,
#                 created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
#                 updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
#             )
#         """)
#         print("  ✅ cruise_images table")
        
#         # Create bookings table
#         print("📌 Creating bookings table...")
#         cursor.execute("""
#             CREATE TABLE IF NOT EXISTS bookings (
#                 id SERIAL PRIMARY KEY,
#                 booking_reference VARCHAR(50) UNIQUE NOT NULL,
#                 total_amount FLOAT NOT NULL,
#                 booking_status VARCHAR(20) DEFAULT 'pending',
#                 booking_date DATE NOT NULL,
#                 number_of_guests INTEGER NOT NULL,
#                 cruise_id INTEGER NOT NULL REFERENCES cruises(id) ON DELETE CASCADE,
#                 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
#                 created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
#                 updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
#             )
#         """)
#         print("  ✅ bookings table")
        
#         # Create cruise_requests table
#         print("📌 Creating cruise_requests table...")
#         cursor.execute("""
#             CREATE TABLE IF NOT EXISTS cruise_requests (
#                 id SERIAL PRIMARY KEY,
#                 vendor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
#                 request_type requesttype NOT NULL,
#                 cruise_id INTEGER REFERENCES cruises(id) ON DELETE SET NULL,
#                 cruise_data TEXT,
#                 description TEXT,
#                 status requeststatus DEFAULT 'pending',
#                 admin_remark TEXT,
#                 reviewed_at TIMESTAMP WITH TIME ZONE,
#                 reviewed_by INTEGER REFERENCES admins(id) ON DELETE SET NULL,
#                 created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
#                 updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
#             )
#         """)
#         print("  ✅ cruise_requests table")
        
#         # Create indexes
#         print("\n📌 Creating indexes...")
#         cursor.execute("CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)")
#         cursor.execute("CREATE INDEX IF NOT EXISTS idx_admins_email ON admins(email)")
#         cursor.execute("CREATE INDEX IF NOT EXISTS idx_cruises_vendor ON cruises(vendor_id)")
#         cursor.execute("CREATE INDEX IF NOT EXISTS idx_cruises_status ON cruises(status)")
#         cursor.execute("CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id)")
#         cursor.execute("CREATE INDEX IF NOT EXISTS idx_bookings_cruise ON bookings(cruise_id)")
#         cursor.execute("CREATE INDEX IF NOT EXISTS idx_requests_vendor ON cruise_requests(vendor_id)")
#         cursor.execute("CREATE INDEX IF NOT EXISTS idx_requests_status ON cruise_requests(status)")
#         print("  ✅ All indexes created")
        
#         # Verify tables
#         print("\n📋 Verifying tables...")
#         cursor.execute("""
#             SELECT table_name 
#             FROM information_schema.tables 
#             WHERE table_schema = 'public'
#         """)
#         tables = cursor.fetchall()
#         for table in tables:
#             print(f"  ✅ {table[0]}")
        
#         conn.commit()
#         print("\n" + "=" * 50)
#         print("✅ ALL TABLES CREATED SUCCESSFULLY!")
#         print("=" * 50)
        
#     except Exception as e:
#         print(f"\n❌ Error creating tables: {e}")
#         conn.rollback()
    
#     finally:
#         cursor.close()
#         conn.close()
#         print("\n🔌 Database connection closed")

# if __name__ == "__main__":
#     create_tables()
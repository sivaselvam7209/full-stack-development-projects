# # scripts/create_admin.py
# import sys
# import os
# sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# from app.db.session import SessionLocal
# from app.repositories.admin_repository import AdminRepository
# from app.core.security import security

# def create_admin():
#     """Create initial admin user"""
#     db = SessionLocal()
    
#     try:
#         admin_repo = AdminRepository(db)
        
#         # Admin credentials
#         email = "admin@example.com"
#         password = "your-admin-password"
        
#         # Check if admin already exists
#         existing = admin_repo.get_by_email(email)
#         if existing:
#             print(f"❌ Admin with email {email} already exists!")
#             return
        
#         # Create admin
#         hashed_password = security.hash_password(password)
        
#         admin = admin_repo.create(
#             email=email,
#             password_hash=hashed_password,
#             role="admin",
#             is_active=True
#         )
        
#         print(f"✅ SUCCESS: Admin created!")
#         print(f"   Email: {email}")
#         print(f"   Password: {password}")
#         print(f"   Admin ID: {admin.id}")
        
#     except Exception as e:
#         print(f"❌ Error creating admin: {e}")
#         db.rollback()
    
#     finally:
#         db.close()

# if __name__ == "__main__":
#     create_admin()
from datetime import datetime, timedelta
from fastapi import HTTPException, Depends
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from jose import jwt, JWTError
from passlib.context import CryptContext
from django.contrib.auth.models import User

# JWT settings
SECRET_KEY = "mysecretjwtkey"   # ⚠️ change in production
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 30

# Password hashing context
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# OAuth2 scheme
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="login")

# ====================
# Utility functions
# ====================

def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Check plain password against hashed password"""
    return pwd_context.verify(plain_password, hashed_password)

def get_password_hash(password: str) -> str:
    """Hash password before saving"""
    return pwd_context.hash(password)

def create_access_token(data: dict, expires_delta: timedelta = timedelta(minutes=30)):
    """Create a JWT access token"""
    to_encode = data.copy()
    expire = datetime.utcnow() + expires_delta
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)

def get_current_user(token: str = Depends(oauth2_scheme)) -> User:
    """Decode JWT token and fetch the Django user"""
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username: str = payload.get("sub")
        if username is None:
            raise HTTPException(status_code=401, detail="Invalid token")
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid token")

    try:
        return User.objects.get(username=username)
    except User.DoesNotExist:
        raise HTTPException(status_code=404, detail="User not found")

# utils.py
import os
from datetime import date
from io import BytesIO
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
from fastapi import HTTPException

INVOICE_DIR = "invoices"
CANCEL_DIR = "cancellations"
os.makedirs(INVOICE_DIR, exist_ok=True)
os.makedirs(CANCEL_DIR, exist_ok=True)


# ✅ Subscription Invoice
def generate_invoice(user, plan, start_date, end_date):
    """
    Generates a fake invoice PDF for a new subscription
    """
    try:
        pdf_filename = f"invoice_{user}_{plan}_{date.today()}.pdf"
        pdf_path = os.path.join(INVOICE_DIR, pdf_filename)

        c = canvas.Canvas(pdf_path, pagesize=letter)
        width, height = letter

        # Header
        c.setFont("Helvetica-Bold", 18)
        c.drawString(200, height - 80, "SUBSCRIPTION INVOICE")

        # Customer Info
        c.setFont("Helvetica", 10)
        c.drawString(80, height - 120, f"Username: {user}")
        c.drawString(80, height - 135, f"Plan: {plan}")
        c.drawString(80, height - 150, f"Start Date: {start_date}")
        c.drawString(80, height - 165, f"End Date: {end_date}")
        c.drawString(80, height - 180, f"Issue Date: {date.today()}")

        # Footer
        c.setFont("Helvetica-Oblique", 9)
        c.drawString(80, 50, "Thank you for subscribing to Stackly Premium!")
        c.save()

        return pdf_path

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error generating invoice: {e}")


# ✅ Cancellation Invoice
def generate_cancellation_invoice(user, plan, cancelled_date, price):
    """
    Generates a cancellation PDF for an unsubscribed user
    """
    try:
        pdf_filename = f"cancel_invoice_{user}_{plan}_{cancelled_date}.pdf"
        pdf_path = os.path.join(CANCEL_DIR, pdf_filename)

        c = canvas.Canvas(pdf_path, pagesize=letter)
        width, height = letter

        # Header
        c.setFont("Helvetica-Bold", 18)
        c.setFillColorRGB(0.9, 0.1, 0.1)
        c.drawString(180, height - 80, "CANCELLATION RECEIPT")

        # Customer Info
        c.setFont("Helvetica", 10)
        c.setFillColorRGB(0, 0, 0)
        c.drawString(80, height - 120, f"Username: {user}")
        c.drawString(80, height - 135, f"Plan: {plan}")
        c.drawString(80, height - 150, f"Cancelled On: {cancelled_date}")
        c.drawString(80, height - 165, f"Refund: ₹0.00 (Trial Plan)")
        c.drawString(80, height - 180, f"Plan Price: ₹{price}")

        # Footer
        c.setFont("Helvetica-Oblique", 9)
        c.drawString(80, 50, "We’re sorry to see you go. Thank you for using Stackly Premium!")
        c.save()

        return pdf_path

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error generating cancellation invoice: {e}")

# blog_app/utils.py
from django.db import close_old_connections
from blog_app.models import Activity, AdminActivity, EditorActivity

def log_activity(user, action_type, target_id=None, target_type=None):
    """Logs all user/admin/editor activities to global Activity table."""
    from blog_app.models import Activity, AdminActivity, EditorActivity
    from django.db import close_old_connections
    close_old_connections()
    try:
        # ✅ store global log
        Activity.objects.create(
            user=user,
            action_type=action_type,
            target_id=target_id,
            target_type=target_type,
        )

        # ✅ store admin or editor logs
        if user.is_superuser:
            AdminActivity.objects.create(
                admin=user,
                action=action_type,
                target_type=target_type,
                target_id=target_id
            )
        elif hasattr(user, "editor_profile"):
            EditorActivity.objects.create(
                editor=user,
                action=action_type,
                target_type=target_type,
                target_id=target_id
            )

        print(f"✅ Logged: {user.username} - {action_type}")

    except Exception as e:
        print(f"⚠️ Failed to log Activity: {e}")


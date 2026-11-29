import os
import sys
import django
from fastapi import FastAPI, HTTPException, UploadFile, File, Form, Depends, Header
from fastapi.responses import FileResponse
from pydantic import BaseModel
from typing import List, Optional
from datetime import datetime
from django.db import close_old_connections
from django.core.mail import send_mail



# ✅ Django setup
# ============================
# ✅ Correct Django Setup (Shared DB)
# ============================
import os, sys, django

# 1️⃣ Add Django project root to path
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.append(BASE_DIR)

# 2️⃣ Ensure correct settings are loaded
os.environ["DJANGO_SETTINGS_MODULE"] = "auth_project.settings"

# 3️⃣ Force Django to use the main DB (not a duplicate inside /fast_api)
from django.conf import settings
settings.DATABASES["default"]["NAME"] = os.path.join(BASE_DIR, "db.sqlite3")

# 4️⃣ Initialize Django
django.setup()


from blog_app.utils import log_activity, log_admin_activity, log_editor_activity
from django.contrib.auth.models import User
from django.conf import settings
from blog_app.models import UserProfile, Post, Comment, PostLike, CommentLike, Activity
from blog_app.models import APIKeyUsage
import secrets
from blog_app.models import UserProfile, Activity, AdminActivity, EditorActivity
from blog_app.utils import log_activity, log_admin_activity, log_editor_activity


# ============================
# FastAPI App
# ============================
app = FastAPI(
    title="User Profile Management API",
    description="Profile CRUD with image upload + Activity logs (FastAPI + Django ORM)",
    version="2.0.1"
)

# ============================
# Schemas
# ============================
class ProfileSchema(BaseModel):
    id: int
    username: str
    first_name: Optional[str]
    last_name: Optional[str]
    email: Optional[str]
    phone: Optional[str]
    nickname: Optional[str]
    image: Optional[str]
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# ✅ Serializer helper
def serialize_profile(profile: UserProfile):
    return ProfileSchema(
        id=profile.id,
        username=profile.user.username,
        first_name=profile.first_name,
        last_name=profile.last_name,
        email=profile.email,
        phone=profile.phone,
        nickname=profile.nickname,
        image=profile.image.url if profile.image else None,
        created_at=profile.created_at,
        updated_at=profile.updated_at,
    )


# ✅ Activity logger
# ✅ Activity logger
def log_activity(user, action_type, target_id=None, target_type=None):
    close_old_connections()
    Activity.objects.create(
        user=user,
        action_type=action_type,
        target_id=target_id,
        target_type=target_type,
    )



# ============================
# Endpoints
# ============================

@app.get("/", tags=["Root"])
def root():
    return {"message": "🚀 FastAPI Profile API (CRUD + Activity logs)"}


# ---------- CREATE PROFILE ----------
@app.post("/profiles/", response_model=ProfileSchema, tags=["Profiles"])
def create_profile(
    username: str = Form(...),
    password: str = Form(...),
    email: Optional[str] = Form(None),
    first_name: Optional[str] = Form(None),
    last_name: Optional[str] = Form(None),
    phone: Optional[str] = Form(None),
    nickname: Optional[str] = Form(None),
    image: Optional[UploadFile] = File(None),
):
    close_old_connections()

    if User.objects.filter(username=username).exists():
        raise HTTPException(status_code=400, detail="Username already exists")

    # ✅ Create user and profile
    user = User.objects.create_user(
        username=username,
        password=password,
        email=email or "",
        first_name=first_name or "",
        last_name=last_name or "",
    )

    profile_image = None
    if image:
        os.makedirs(os.path.join(settings.MEDIA_ROOT, "profile_pics"), exist_ok=True)
        image_path = os.path.join(settings.MEDIA_ROOT, "profile_pics", image.filename)
        with open(image_path, "wb") as buffer:
            buffer.write(image.file.read())
        profile_image = f"profile_pics/{image.filename}"

    profile = UserProfile.objects.create(
        user=user,
        first_name=first_name,
        last_name=last_name,
        email=email,
        phone=phone,
        nickname=nickname,
        image=profile_image,
    )

    log_activity(user, "signup", target_id=profile.id, target_type="Profile")

    return serialize_profile(profile)


# ---------- GET ALL PROFILES ----------
@app.get("/profiles/", response_model=List[ProfileSchema], tags=["Profiles"])
def list_profiles():
    close_old_connections()
    profiles = UserProfile.objects.all()
    return [serialize_profile(p) for p in profiles]


# ---------- UPDATE PROFILE ----------
# ---------- UPDATE PROFILE (Own User Only) ----------
@app.put("/profiles/{profile_id}", response_model=ProfileSchema, tags=["Profiles"])
def update_profile(
    profile_id: int,
    username: str = Form(...),              # ✅ Require username
    password: str = Form(...),              # ✅ Require password
    first_name: Optional[str] = Form(None),
    last_name: Optional[str] = Form(None),
    email: Optional[str] = Form(None),
    phone: Optional[str] = Form(None),
    nickname: Optional[str] = Form(None),
    image: Optional[UploadFile] = File(None),
):
    close_old_connections()
    try:
        profile = UserProfile.objects.get(id=profile_id)
        user = profile.user

        # ✅ Check if the logged user owns this profile
        if username != user.username or not user.check_password(password):
            raise HTTPException(status_code=403, detail="You can only update your own profile")

        # ✅ Update profile fields
        if first_name:
            profile.first_name = first_name
        if last_name:
            profile.last_name = last_name
        if email:
            profile.email = email
            user.email = email
            user.save()
        if phone:
            profile.phone = phone
        if nickname:
            profile.nickname = nickname

        # ✅ Handle new image upload
        if image:
            os.makedirs(os.path.join(settings.MEDIA_ROOT, "profile_pics"), exist_ok=True)
            if profile.image and os.path.exists(profile.image.path):
                os.remove(profile.image.path)
            image_path = os.path.join(settings.MEDIA_ROOT, "profile_pics", image.filename)
            with open(image_path, "wb") as buffer:
                buffer.write(image.file.read())
            profile.image = f"profile_pics/{image.filename}"

        profile.save()
        log_activity(user, "update", target_id=profile.id, target_type="Profile")

        return serialize_profile(profile)

    except UserProfile.DoesNotExist:
        raise HTTPException(status_code=404, detail="Profile not found")

# ---------- GET PROFILE BY ID ----------
@app.get("/profiles/{profile_id}", response_model=ProfileSchema, tags=["Profiles"])
def get_profile(profile_id: int, viewer_username: Optional[str] = None):
    """
    ✅ Fetch a single profile by its ID.
    Logs a 'view' action in Activity if viewer_username is provided.
    """
    close_old_connections()
    try:
        profile = UserProfile.objects.get(id=profile_id)
        profile_data = serialize_profile(profile)

        # ✅ Optional: log viewing action
        if viewer_username:
            try:
                viewer = User.objects.get(username=viewer_username)
                log_activity(viewer, "view", target_id=profile.id, target_type="Profile")
            except User.DoesNotExist:
                pass  # Viewer might not exist — ignore safely

        return profile_data

    except UserProfile.DoesNotExist:
        raise HTTPException(status_code=404, detail="Profile not found")



# ---------- DELETE PROFILE ----------
@app.delete("/profiles/{profile_id}", tags=["Profiles"])
def delete_profile(profile_id: int, username: str = Form(...), password: str = Form(...)):
    """
    ✅ Delete only if the username & password match.
    Image also removed, and Activity logged even after deletion.
    """
    close_old_connections()
    try:
        profile = UserProfile.objects.get(id=profile_id)
        user = profile.user

        # Verify user credentials before deletion
        if username != user.username or not user.check_password(password):
            raise HTTPException(status_code=403, detail="Unauthorized delete attempt")

        if profile.image and os.path.exists(profile.image.path):
            os.remove(profile.image.path)

        # Log before deletion (retain record)
        log_activity(user, "delete", target_id=profile.id, target_type="Profile")

        user.delete()
        return {"message": f"✅ Profile '{username}' deleted successfully"}

    except UserProfile.DoesNotExist:
        raise HTTPException(status_code=404, detail="Profile not found")

# ---------- Post Schema ----------
class PostSchema(BaseModel):
    id: int
    title: str
    content: str
    author: str
    created_at: datetime
    updated_at: datetime
    like_count: int = 0

    class Config:
        from_attributes = True


# ---------- Comment Schema ----------
class CommentSchema(BaseModel):
    id: int
    post_id: int
    author: str
    content: str
    created_at: datetime
    updated_at: datetime
    like_count: int = 0

    class Config:
        from_attributes = True


# ✅ Email Notification Helper
def send_notification_email(to_email, subject, message):
    """Send a simple notification email using Django's mail system."""
    try:
        send_mail(
            subject=subject,
            message=message,
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[to_email],
            fail_silently=False,  # Set True if you want to avoid crash on error
        )
    except Exception as e:
        print("Email send failed:", e)


# ---------- CREATE POST ----------
# ---------- CREATE POST WITH PLAN RESTRICTION ----------
@app.post("/posts/", response_model=PostSchema, tags=["Posts"])
def create_post(
    username: str = Form(...),
    password: str = Form(...),
    title: str = Form(...),
    content: str = Form(...)
):
    close_old_connections()

    try:
        # 🔐 Authenticate user
        user = User.objects.get(username=username)
        if not user.check_password(password):
            raise HTTPException(status_code=403, detail="Invalid credentials")

        # 🔎 Check active subscription
        today = datetime.now().date()
        billing = BillingHistory.objects.filter(user=user, end_date__gte=today).order_by("-end_date").first()

        if not billing:
            raise HTTPException(
                status_code=403,
                detail="❌ You need an active subscription to create posts."
            )

        # 🎯 Define limits per plan
        plan_limits = {
            "Basic": 5,
            "Pro": 15,
            "Premium": None  # Unlimited
        }

        plan_name = billing.plan.name
        allowed_posts = plan_limits.get(plan_name, 0)

        # 🧮 Count user's current posts
        user_profile = UserProfile.objects.get(user=user)
        current_posts = Post.objects.filter(author=user_profile).count()

        # 🚫 Restrict if limit reached
        if allowed_posts is not None and current_posts >= allowed_posts:
            raise HTTPException(
                status_code=403,
                detail=f"⚠️ You have reached your post limit ({allowed_posts}). Please upgrade your plan."
            )

        # ✅ Create post
        post = Post.objects.create(title=title, content=content, author=user_profile)
        log_activity(user, "create_post", post.id, "Post")

        # ✅ Optional: email confirmation
        if user.email:
            send_notification_email(
                to_email=user.email,
                subject="🎉 Post Created Successfully",
                message=f"Hi {user.username}, your post '{post.title}' has been published successfully!"
            )

        # ✅ Return response
        remaining = None if allowed_posts is None else (allowed_posts - current_posts - 1)
        return {
            "message": "✅ Post created successfully!",
            "plan": plan_name,
            "used_posts": current_posts + 1,
            "remaining_posts": remaining if remaining is not None else "∞ (Unlimited)",
            "post": {
                "id": post.id,
                "title": post.title,
                "content": post.content,
                "author": user.username,
                "created_at": post.created_at,
                "updated_at": post.updated_at
            }
        }

    except User.DoesNotExist:
        raise HTTPException(status_code=404, detail="User not found")



# ---------- GET ALL POSTS ----------
@app.get("/posts/", response_model=List[PostSchema], tags=["Posts"])
def list_posts():
    close_old_connections()
    posts = Post.objects.all().order_by("-created_at")
    return [
        PostSchema(
            id=p.id,
            title=p.title,
            content=p.content,
            author=p.author.user.username,
            created_at=p.created_at,
            updated_at=p.updated_at,
            like_count=p.likes.count()
        ) for p in posts
    ]


# ---------- UPDATE POST ----------
@app.put("/posts/{post_id}", response_model=PostSchema, tags=["Posts"])
def update_post(
    post_id: int,
    username: str = Form(...),
    password: str = Form(...),
    title: Optional[str] = Form(None),
    content: Optional[str] = Form(None)
):
    close_old_connections()

    try:
        post = Post.objects.get(id=post_id)
        user = post.author.user

        if username != user.username or not user.check_password(password):
            raise HTTPException(status_code=403, detail="You can update only your post")

        if title:
            post.title = title
        if content:
            post.content = content
        post.save()

        log_activity(user, "update_post", post.id, "Post")

        # ✅ Email after update
        if user.email:
            send_notification_email(
                to_email=user.email,
                subject="📝 Post Updated",
                message=f"Hi {user.username}, your post '{post.title}' was updated successfully."
            )

        return PostSchema(
            id=post.id,
            title=post.title,
            content=post.content,
            author=user.username,
            created_at=post.created_at,
            updated_at=post.updated_at,
            like_count=post.likes.count()
        )
    except Post.DoesNotExist:
        raise HTTPException(status_code=404, detail="Post not found")


# ---------- DELETE POST ----------
@app.delete("/posts/{post_id}", tags=["Posts"])
def delete_post(post_id: int, username: str = Form(...), password: str = Form(...)):
    close_old_connections()

    try:
        post = Post.objects.get(id=post_id)
        user = post.author.user

        if username != user.username or not user.check_password(password):
            raise HTTPException(status_code=403, detail="Unauthorized delete attempt")

        log_activity(user, "delete_post", post.id, "Post")

        # ✅ Email after delete
        if user.email:
            send_notification_email(
                to_email=user.email,
                subject="🗑️ Post Deleted",
                message=f"Hi {user.username}, your post '{post.title}' has been deleted successfully."
            )

        post.delete()
        return {"message": "✅ Post deleted successfully"}
    except Post.DoesNotExist:
        raise HTTPException(status_code=404, detail="Post not found")


# ---------- ADD COMMENT ----------
@app.post("/comments/", response_model=CommentSchema, tags=["Comments"])
def add_comment(
    username: str = Form(...),
    password: str = Form(...),
    post_id: int = Form(...),
    content: str = Form(...)
):
    close_old_connections()

    try:
        user = User.objects.get(username=username)
        if not user.check_password(password):
            raise HTTPException(status_code=403, detail="Invalid credentials")

        post = Post.objects.get(id=post_id)
        comment = Comment.objects.create(post=post, author=user, content=content)

        post_owner = post.author.user
        log_activity(user, "comment_post", comment.id, "Comment")

        # ✅ Database notification
        if post_owner != user:
            Activity.objects.create(
                user=post_owner,
                action_type=f"Your post '{post.title}' got a new comment from {user.username}",
                target_id=post.id,
                target_type="Notification"
            )

            # ✅ Email notification to post owner
            if post_owner.email:
                send_notification_email(
                    to_email=post_owner.email,
                    subject="💬 New Comment on Your Post",
                    message=f"Hey {post_owner.username}, {user.username} commented: '{content}' on your post '{post.title}'."
                )

        return CommentSchema(
            id=comment.id,
            post_id=post.id,
            author=user.username,
            content=comment.content,
            created_at=comment.created_at,
            updated_at=comment.updated_at,
            like_count=comment.likes.count()
        )
    except (User.DoesNotExist, Post.DoesNotExist):
        raise HTTPException(status_code=404, detail="User or Post not found")


# ---------- LIST COMMENTS ----------
@app.get("/comments/{post_id}", response_model=List[CommentSchema], tags=["Comments"])
def list_comments(post_id: int):
    close_old_connections()
    comments = Comment.objects.filter(post_id=post_id).order_by("-created_at")
    return [
        CommentSchema(
            id=c.id,
            post_id=c.post.id,
            author=c.author.username,
            content=c.content,
            created_at=c.created_at,
            updated_at=c.updated_at,
            like_count=c.likes.count()
        ) for c in comments
    ]


# ---------- DELETE COMMENT ----------
@app.delete("/comments/{comment_id}", tags=["Comments"])
def delete_comment(comment_id: int, username: str = Form(...), password: str = Form(...)):
    close_old_connections()

    try:
        comment = Comment.objects.get(id=comment_id)
        user = comment.author

        if username != user.username or not user.check_password(password):
            raise HTTPException(status_code=403, detail="Unauthorized delete attempt")

        log_activity(user, "delete_comment", comment.id, "Comment")

        # ✅ Email notification
        if user.email:
            send_notification_email(
                to_email=user.email,
                subject="🗑️ Comment Deleted",
                message=f"Hi {user.username}, your comment on '{comment.post.title}' was deleted successfully."
            )

        comment.delete()
        return {"message": "✅ Comment deleted successfully"}
    except Comment.DoesNotExist:
        raise HTTPException(status_code=404, detail="Comment not found")


# ---------- LIKE POST ----------
@app.post("/posts/{post_id}/like", tags=["Likes"])
def like_post(post_id: int, username: str = Form(...), password: str = Form(...)):
    close_old_connections()
    try:
        user = User.objects.get(username=username)
        if not user.check_password(password):
            raise HTTPException(status_code=403, detail="Invalid credentials")

        post = Post.objects.get(id=post_id)
        like, created = PostLike.objects.get_or_create(post=post, user=user)

        if not created:
            like.delete()
            return {"message": "👍 Unliked the post"}
        else:
            post_owner = post.author.user
            if post_owner != user:
                Activity.objects.create(
                    user=post_owner,
                    action_type=f"Your post '{post.title}' was liked by {user.username}",
                    target_id=post.id,
                    target_type="Notification"
                )

                # ✅ Email notification
                if post_owner.email:
                    send_notification_email(
                        to_email=post_owner.email,
                        subject="❤️ Post Liked",
                        message=f"Hi {post_owner.username}, your post '{post.title}' was liked by {user.username}!"
                    )

            log_activity(user, "like_post", post.id, "Post")
            return {"message": "❤️ Liked the post"}
    except (User.DoesNotExist, Post.DoesNotExist):
        raise HTTPException(status_code=404, detail="User or Post not found")


# ---------- LIKE COMMENT ----------
@app.post("/comments/{comment_id}/like", tags=["Likes"])
def like_comment(comment_id: int, username: str = Form(...), password: str = Form(...)):
    close_old_connections()
    try:
        user = User.objects.get(username=username)
        if not user.check_password(password):
            raise HTTPException(status_code=403, detail="Invalid credentials")

        comment = Comment.objects.get(id=comment_id)
        like, created = CommentLike.objects.get_or_create(comment=comment, user=user)

        if not created:
            like.delete()
            return {"message": "👍 Unliked the comment"}
        else:
            comment_owner = comment.author
            post_owner = comment.post.author.user

            if comment_owner != user:
                Activity.objects.create(
                    user=comment_owner,
                    action_type=f"Your comment on '{comment.post.title}' was liked by {user.username}",
                    target_id=comment.id,
                    target_type="Notification"
                )

                # ✅ Email to comment owner
                if comment_owner.email:
                    send_notification_email(
                        to_email=comment_owner.email,
                        subject="👍 Comment Liked",
                        message=f"Hi {comment_owner.username}, your comment on '{comment.post.title}' was liked by {user.username}!"
                    )

            if post_owner != user and post_owner != comment_owner:
                Activity.objects.create(
                    user=post_owner,
                    action_type=f"{user.username} liked a comment on your post '{comment.post.title}'",
                    target_id=comment.post.id,
                    target_type="Notification"
                )

                # ✅ Email to post owner
                if post_owner.email:
                    send_notification_email(
                        to_email=post_owner.email,
                        subject="💬 Comment on Your Post Liked",
                        message=f"Hi {post_owner.username}, {user.username} liked a comment on your post '{comment.post.title}'."
                    )

            log_activity(user, "like_comment", comment.id, "Comment")
            return {"message": "❤️ Liked the comment"}
    except (User.DoesNotExist, Comment.DoesNotExist):
        raise HTTPException(status_code=404, detail="User or Comment not found")


# ============================
# Subscription & Billing (Premium)
# ============================
from datetime import datetime, timedelta, date
import random, string, os
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
from django.conf import settings
from blog_app.models import SubscriptionPlan, BillingHistory

# ==========================================
# ✅ UPDATED INVOICE GENERATOR WITH DATE & TIME
# ==========================================
def generate_invoice_pdf(username, plan_name, price, start_date, end_date, invoice_type="subscription"):
    """
    STACKLY Final Invoice — now includes both Date and Time for Issued On and Payment Date.
    """

    folder = "invoices" if invoice_type == "subscription" else "cancellations"
    os.makedirs(os.path.join(settings.MEDIA_ROOT, folder), exist_ok=True)

    pdf_filename = f"{invoice_type}_{username}_{plan_name}.pdf"
    pdf_path = os.path.join(settings.MEDIA_ROOT, folder, pdf_filename)
    rel_path = f"{folder}/{pdf_filename}"

    width, height = A4
    p = canvas.Canvas(pdf_path, pagesize=A4)
    p.setTitle("Stackly Invoice")

    # ---------- COLORS ----------
    light_gray = colors.HexColor("#F5F7FA")
    dark_blue = colors.HexColor("#2B3A55")
    mint_green = colors.HexColor("#00BFA6")
    border_gray = colors.HexColor("#C9CCD5")

    # ---------- BACKGROUND ----------
    p.setFillColor(colors.white)
    p.rect(0, 0, width, height, fill=1, stroke=0)

    # ---------- LOGO & COMPANY INFO ----------
    logo_path = os.path.join(settings.BASE_DIR, "static", "stackly_logo.png")
    if os.path.exists(logo_path):
        p.drawImage(ImageReader(logo_path), 50, height - 100, width=100, height=40, mask="auto")

    p.setFont("Helvetica-Bold", 11)
    p.setFillColor(dark_blue)
    p.drawRightString(width - 50, height - 60, "Stackly Technologies Pvt. Ltd.")
    p.setFont("Helvetica", 9)
    p.setFillColor(colors.black)
    p.drawRightString(width - 50, height - 75, "123 Business Street, Chennai, India")
    p.drawRightString(width - 50, height - 90, "Email: support@stackly.ai | Phone: +91-9876543210")

    # ---------- INVOICE HEADER ----------
    y_start = height - 150
    p.setFillColor(light_gray)
    p.roundRect(50, y_start - 80, width - 100, 80, radius=8, fill=1, stroke=0)
    p.setFillColor(colors.black)

    invoice_no = f"INV-{datetime.now().strftime('%Y%m%d')}-{username.upper()}"
    current_time = datetime.now().strftime("%I:%M %p")

    p.setFont("Helvetica-Bold", 10)
    p.drawString(60, y_start - 20, "Invoice")
    p.setFont("Helvetica", 9)
    p.drawString(60, y_start - 35, f"Billed To: {username}")
    p.drawString(60, y_start - 50, f"Email: {username.lower()}@stackly.ai")

    right_label_x = width - 250
    right_value_x = width - 160
    p.setFont("Helvetica-Bold", 9)
    p.drawString(right_label_x, y_start - 20, "Invoice No.:")
    p.drawString(right_label_x, y_start - 35, "Issued On:")
    p.drawString(right_label_x, y_start - 50, "Payment Due:")
    p.setFont("Helvetica", 9)
    p.drawString(right_value_x, y_start - 20, invoice_no)
    p.drawString(right_value_x, y_start - 35, f"{start_date} at {current_time}")
    p.drawString(right_value_x, y_start - 50, str(end_date))

    # ---------- MEMBERSHIP DETAILS ----------
    y = y_start - 110
    p.setFont("Helvetica-Bold", 10)
    p.setFillColor(dark_blue)
    p.drawString(50, y, "Membership Details")

    y -= 20
    headers = ["Plan", "Duration", "Start Date", "End Date", "Price (INR)"]
    col_x = [50, 150, 260, 370, 470, 550]
    row_h = 20

    p.setStrokeColor(border_gray)
    p.setFillColor(colors.black)
    p.setFont("Helvetica-Bold", 9)
    for i in range(len(headers)):
        p.rect(col_x[i], y - row_h, col_x[i + 1] - col_x[i], row_h, fill=0)
        p.drawString(col_x[i] + 5, y - 13, headers[i])

    plan_data = [plan_name, "30 days", str(start_date), str(end_date), f"{price:.2f}"]
    p.setFont("Helvetica", 9)
    for i in range(len(plan_data)):
        p.rect(col_x[i], y - 2 * row_h, col_x[i + 1] - col_x[i], row_h, fill=0)
        p.drawString(col_x[i] + 5, y - row_h - 13, str(plan_data[i]))

    # ---------- PAYMENT SUMMARY ----------
    y -= 2 * row_h + 40
    p.setFont("Helvetica-Bold", 10)
    p.setFillColor(dark_blue)
    p.drawString(50, y, "Payment Summary")
    y -= 15
    p.setFont("Helvetica", 9)
    p.setFillColor(colors.black)
    p.drawString(50, y, f"Membership Plan - {plan_name}")
    p.drawRightString(550, y, f"{price:.2f}")
    y -= 15
    p.drawString(50, y, "Taxes (INR)")
    p.drawRightString(550, y, "0.00")

    # ---------- TOTAL BOX ----------
    y -= 25
    p.setFillColor(mint_green)
    p.roundRect(50, y - 20, 500, 20, radius=6, fill=1, stroke=0)
    p.setFillColor(colors.white)
    p.setFont("Helvetica-Bold", 10)
    p.drawString(60, y - 15, "Total (INR)")
    p.drawRightString(550, y - 15, f"{price:.2f}")

    # ---------- PAYMENT DETAILS ----------
    y -= 55
    p.setFillColor(dark_blue)
    p.setFont("Helvetica-Bold", 10)
    p.drawString(50, y, "Payment Details")
    y -= 15
    p.setFont("Helvetica", 9)
    p.setFillColor(colors.black)
    p.drawString(50, y, "Payment Mode:")
    p.drawString(140, y, "Credit Card")
    y -= 15
    tid = "pi_" + "".join(random.choices(string.ascii_letters + string.digits, k=12))
    p.drawString(50, y, "Transaction ID:")
    p.drawString(140, y, tid)
    y -= 15
    p.drawString(50, y, "Payment Date:")
    p.drawString(140, y, f"{start_date} at {current_time}")

    # ---------- FOOTER ----------
    y -= 60
    p.setFont("Helvetica-Oblique", 9)
    p.setFillColor(dark_blue)
    p.drawCentredString(width / 2, y, "Thank you for your purchase.")
    p.setFillColor(colors.gray)
    p.drawCentredString(width / 2, y - 15, "If you have any questions, contact us at support@stackly.ai")
    p.setFont("Helvetica-Bold", 9)
    p.setFillColor(mint_green)
    p.drawCentredString(width / 2, y - 30, "www.stackly.ai.com")

    p.save()
    return rel_path


# ==========================================
# ✅ UPDATED SUBSCRIBE & UNSUBSCRIBE ENDPOINTS
# ==========================================
from django.utils import timezone
from datetime import datetime, timedelta
from fastapi import Form, HTTPException

@app.post("/subscribe/", tags=["Subscription"])
def subscribe_plan(username: str = Form(...), password: str = Form(...), plan_id: int = Form(...)):
    from blog_app.models import User, SubscriptionPlan, BillingHistory, Activity
    close_old_connections()
    try:
        # 🧩 Validate user
        user = User.objects.get(username=username)
        if not user.check_password(password):
            raise HTTPException(status_code=403, detail="Invalid credentials")

        # 🧩 Get plan
        plan = SubscriptionPlan.objects.get(id=plan_id)

        # 🕒 Create billing record
        start_date = timezone.now()
        end_date = start_date + timedelta(days=plan.duration)

        billing = BillingHistory.objects.create(
            user=user,
            plan=plan,
            start_date=start_date,
            end_date=end_date,
            subscription_time=start_date.strftime("%H:%M %p"),
        )

        # 🧾 Generate invoice PDF
        invoice_path = generate_invoice_pdf(
            user.username, plan.name, plan.price,
            start_date.strftime("%Y-%m-%d"), end_date.strftime("%Y-%m-%d"),
            "subscription"
        )

        billing.invoice = invoice_path
        billing.save()

        # 🧠 Log user activity
        Activity.objects.create(
            user=user,
            action_type=f"Subscribed to {plan.name}",
            target_type="Billing",
            target_id=billing.id
        )

        return {
            "message": f"✅ Subscribed to {plan.name} successfully",
            "invoice": f"/media/{invoice_path}",
            "start_time": start_date.strftime("%Y-%m-%d %H:%M:%S"),
            "valid_till": end_date.strftime("%Y-%m-%d %H:%M:%S"),
        }

    except (User.DoesNotExist, SubscriptionPlan.DoesNotExist):
        raise HTTPException(status_code=404, detail="User or Plan not found")

    
@app.post("/unsubscribe/", tags=["Subscription"])
def unsubscribe_plan(username: str = Form(...), password: str = Form(...)):
    from django.utils import timezone
    from blog_app.models import User, BillingHistory, Activity, SubscriptionPlan
    close_old_connections()

    try:
        # ✅ Authenticate user
        user = User.objects.get(username=username)
        if not user.check_password(password):
            raise HTTPException(status_code=403, detail="Invalid credentials")

        # ✅ Find latest active subscription
        active = BillingHistory.objects.filter(
            user=user, end_date__gte=timezone.now()
        ).order_by("-end_date").first()

        if not active:
            raise HTTPException(status_code=404, detail="No active subscription found")

        cancel_time = timezone.now()

        # ✅ Create a NEW cancellation record
        cancel_record = BillingHistory.objects.create(
            user=user,
            plan=active.plan,
            start_date=active.start_date,
            end_date=cancel_time,
            subscription_time=active.subscription_time,
            cancelled_time=cancel_time.strftime("%H:%M %p"),
        )

        # ✅ Generate cancellation invoice
        cancel_invoice = generate_invoice_pdf(
            user.username, active.plan.name, active.plan.price,
            active.start_date.strftime("%Y-%m-%d"),
            cancel_time.strftime("%Y-%m-%d"),
            invoice_type="cancellation"
        )

        cancel_record.invoice = cancel_invoice
        cancel_record.save()

        # ✅ Log user activity
        Activity.objects.create(
            user=user,
            action_type=f"Unsubscribed from {active.plan.name}",
            target_type="Billing",
            target_id=cancel_record.id
        )

        return {
            "message": f"❌ Unsubscribed from {active.plan.name} successfully",
            "cancelled_at": cancel_time.strftime("%Y-%m-%d %H:%M:%S"),
            "cancellation_invoice": f"/media/{cancel_invoice}",
        }

    except User.DoesNotExist:
        raise HTTPException(status_code=404, detail="User not found")



# ---------- Billing History ----------
@app.get("/billing-history/", tags=["Subscription"])
def billing_history(username: str, password: str):
    from django.utils import timezone
    from blog_app.models import User, BillingHistory
    close_old_connections()

    try:
        # ✅ Authenticate user
        user = User.objects.get(username=username)
        if not user.check_password(password):
            raise HTTPException(status_code=403, detail="Invalid credentials")

        # ✅ Fetch all billing records
        histories = BillingHistory.objects.filter(user=user).order_by("-start_date")
        data = []

        now = timezone.now().date()  # compare only by date safely

        for b in histories:
            # convert both safely
            end_dt = b.end_date if isinstance(b.end_date, datetime) else datetime.combine(b.end_date, datetime.min.time())

            data.append({
                "plan": b.plan.name,
                "price": b.plan.price,
                "start_date": b.start_date.strftime("%Y-%m-%d %H:%M:%S") if b.start_date else None,
                "end_date": b.end_date.strftime("%Y-%m-%d %H:%M:%S") if b.end_date else None,
                "subscription_time": b.subscription_time,
                "cancelled_time": b.cancelled_time,
                "invoice": f"/media/{b.invoice}" if b.invoice else None,
                "status": "✅ Active" if end_dt.date() >= now else "❌ Cancelled"
            })

        return {"total_records": len(data), "records": data}

    except User.DoesNotExist:
        raise HTTPException(status_code=404, detail="User not found")


# ---------- Download Invoice ----------
from fastapi.responses import FileResponse
from fastapi import HTTPException
import traceback

@app.get("/download-invoice/", tags=["Subscription"], response_class=FileResponse)
def download_invoice(username: str, password: str):
    """
    ✅ Always download the most recent invoice or cancellation receipt.
    Example: /download-invoice/?username=kiruthwik&password=kiruthwik123456
    """
    close_old_connections()
    try:
        print(f"🔍 Received download request for: {username}")

        # 1️⃣ Authenticate properly
        user = User.objects.get(username=username)
        if not user.check_password(password):
            raise HTTPException(status_code=403, detail="Invalid credentials")

        # 2️⃣ Fetch the LATEST billing record (most recent by start_date)
        billing = BillingHistory.objects.filter(user=user).order_by("-start_date").first()
        if not billing:
            raise HTTPException(status_code=404, detail="No billing record found")

        # 3️⃣ Ensure invoice exists
        if not billing.invoice:
            raise HTTPException(status_code=404, detail="Invoice not generated yet")

        # 4️⃣ Get correct path
        file_path = str(billing.invoice.name).strip("/\\")
        abs_path = os.path.join(settings.MEDIA_ROOT, file_path)

        print(f"🧾 Latest Invoice: {file_path}")
        print(f"📂 Full Path: {abs_path}")

        if not os.path.exists(abs_path):
            raise HTTPException(status_code=404, detail=f"File not found: {abs_path}")

        # 5️⃣ Serve the latest file
        return FileResponse(
            abs_path,
            media_type="application/pdf",
            filename=os.path.basename(abs_path)
        )

    except User.DoesNotExist:
        raise HTTPException(status_code=404, detail="User not found")
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/current-plan/", tags=["Subscription"])
def current_plan(username: str, password: str):
    """
    ✅ Check user's currently active subscription plan.
    Shows plan name, price, start/end dates, remaining days, and invoice link.
    Example:
    /current-plan/?username=kiruthwik&password=kiruthwik123456
    """
    close_old_connections()
    try:
        # 🔐 Authenticate
        user = User.objects.get(username=username)
        if not user.check_password(password):
            raise HTTPException(status_code=403, detail="Invalid credentials")

        today = datetime.today().date()

        # 🔎 Get the latest active billing record
        billing = BillingHistory.objects.filter(user=user, end_date__gte=today).order_by("-end_date").first()

        # ❌ No active subscription
        if not billing:
            return {
                "username": username,
                "active_plan": None,
                "status": "❌ No active subscription",
                "message": "You are currently not subscribed to any plan."
            }

        # ✅ Calculate remaining days (now correctly indented)
        remaining_days = (billing.end_date - today).days

        return {
            "username": username,
            "active_plan": billing.plan.name,
            "price": billing.plan.price,
            "start_date": billing.start_date.strftime("%Y-%m-%d %H:%M:%S"),
            "end_date": billing.end_date.strftime("%Y-%m-%d %H:%M:%S"),
            "remaining_days": remaining_days,
            "invoice_link": f"/media/{billing.invoice}" if billing.invoice else None,
            "status": "✅ Active",
            "message": f"You are currently subscribed to '{billing.plan.name}' plan."
        }

    except User.DoesNotExist:
        raise HTTPException(status_code=404, detail="User not found")
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/plans/", tags=["Subscription"])
def list_plans():
    """
    ✅ List all available subscription plans.
    """
    close_old_connections()
    plans = SubscriptionPlan.objects.all()
    data = [
        {"id": p.id, "name": p.name, "price": p.price, "duration": p.duration}
        for p in plans
    ]
    return {"available_plans": data}

# ============================
# 📊 USER ACTIVITY LOG ENDPOINT
# ============================

@app.get("/usage-log/", tags=["Activity"])
def usage_log(username: str, password: str):
    """
    ✅ Fetch all activity logs (subscribe, unsubscribe, posts, likes, comments, etc.)
    for a specific user, ordered by latest first.
    Example:
    /usage-log/?username=kiruthwik&password=kiruthwik123456
    """
    close_old_connections()
    try:
        # 🔐 Authenticate user
        user = User.objects.get(username=username)
        if not user.check_password(password):
            raise HTTPException(status_code=403, detail="Invalid credentials")

        # 🔎 Fetch recent activities
        activities = Activity.objects.filter(user=user).order_by("-created_at")[:50]
        data = [
            {
                "action": a.action_type,
                "target_type": a.target_type,
                "target_id": a.target_id,
                "timestamp": a.created_at.strftime("%Y-%m-%d %H:%M:%S")
            }
            for a in activities
        ]

        return {
            "username": username,
            "total_logs": len(data),
            "recent_activity": data
        }

    except User.DoesNotExist:
        raise HTTPException(status_code=404, detail="User not found")
    
from fastapi.responses import HTMLResponse
from django.utils.html import escape

@app.get("/admin-dashboard/", response_class=HTMLResponse, tags=["Admin Dashboard"])
def admin_dashboard(admin_username: str, admin_password: str):
    """
    🧭 Admin Dashboard
    Shows all users, active subscriptions, and recent activities.
    """
    close_old_connections()
    try:
        admin = User.objects.get(username=admin_username)
        if not admin.check_password(admin_password):
            raise HTTPException(status_code=403, detail="Invalid admin credentials")
        if not admin.is_superuser:
            raise HTTPException(status_code=403, detail="Only superusers can access dashboard")

        users = User.objects.all().order_by("username")
        activities = Activity.objects.all().order_by("-created_at")[:50]
        plans = BillingHistory.objects.all().order_by("-start_date")

        html = """
        <html>
        <head>
            <title>Admin Dashboard - Stackly</title>
            <style>
                body { font-family: Arial, sans-serif; background-color: #f8fafc; padding: 30px; }
                h1, h2 { color: #1e293b; }
                table { width: 100%; border-collapse: collapse; margin-top: 10px; }
                th, td { padding: 8px 12px; border: 1px solid #cbd5e1; text-align: left; }
                th { background-color: #0f172a; color: #f8fafc; }
                tr:nth-child(even) { background-color: #f1f5f9; }
                .section { margin-bottom: 40px; }
            </style>
        </head>
        <body>
            <h1>📊 Stackly Admin Dashboard</h1>
            
            <div class="section">
                <h2>👥 Users</h2>
                <table>
                    <tr><th>Username</th><th>Email</th><th>Is Superuser</th></tr>
        """
        for u in users:
            html += f"<tr><td>{escape(u.username)}</td><td>{escape(u.email)}</td><td>{'✅' if u.is_superuser else '❌'}</td></tr>"
        html += "</table></div>"

        html += """
        <div class="section">
            <h2>💼 Active Subscriptions</h2>
            <table>
                <tr><th>User</th><th>Plan</th><th>Start Date</th><th>End Date</th><th>Invoice</th></tr>
        """
        for p in plans:
            html += f"<tr><td>{escape(p.user.username)}</td><td>{escape(p.plan.name)}</td><td>{p.start_date}</td><td>{p.end_date}</td><td><a href='/media/{p.invoice}'>View</a></td></tr>"
        html += "</table></div>"

        html += """
        <div class="section">
            <h2>🕒 Recent Activity Logs</h2>
            <table>
                <tr><th>User</th><th>Action</th><th>Target Type</th><th>Time</th></tr>
        """
        for a in activities:
            html += f"<tr><td>{escape(a.user.username)}</td><td>{escape(a.action_type)}</td><td>{escape(a.target_type)}</td><td>{a.created_at.strftime('%Y-%m-%d %H:%M:%S')}</td></tr>"
        html += "</table></div></body></html>"

        return HTMLResponse(content=html)

    except User.DoesNotExist:
        raise HTTPException(status_code=404, detail="Admin not found")



@app.get("/usage-log/all/", tags=["Activity"])
def usage_log_all(admin_username: str, admin_password: str):
    """
    ✅ View all user activity logs (admin or superuser access only)
    Includes every user's subscriptions, posts, comments, likes, etc.
    Example:
    /usage-log/all/?admin_username=admin&admin_password=admin123
    """
    close_old_connections()
    try:
        # 🔐 Verify admin credentials
        admin = User.objects.get(username=admin_username)
        if not admin.check_password(admin_password):
            raise HTTPException(status_code=403, detail="Invalid admin credentials")

        if not admin.is_superuser:
            raise HTTPException(status_code=403, detail="Only superusers can view all logs")

        # 🔎 Fetch all recent activities
        activities = Activity.objects.all().order_by("-created_at")[:200]
        data = []
        for a in Activity.objects.all():
            data.append({
            "id": a.id,
            "username": a.user.username if a.user else "Deleted User",
            "action_type": a.action_type,
            "target_type": a.target_type,
            "target_id": a.target_id,
            "created_at": a.created_at
        })


        return {
            "admin": admin.username,
            "total_logs": len(data),
            "recent_activity": data
        }

    except User.DoesNotExist:
        raise HTTPException(status_code=404, detail="Admin user not found")
    
    
@app.post("/generate-key/", tags=["API Key"])
def generate_api_key(username: str = Form(...), password: str = Form(...)):
    """
    🔑 Generate or Regenerate a secure API key for the logged-in user.
    Stores key in DB and resets request counter if regenerated.
    """
    close_old_connections()
    try:
        user = User.objects.get(username=username)
        if not user.check_password(password):
            raise HTTPException(status_code=403, detail="Invalid credentials")

        api_entry, created = APIKeyUsage.objects.get_or_create(user=user)
        if not created:
            api_entry.regenerate_key()
            message = "🔁 API key regenerated successfully"
        else:
            api_entry.api_key = secrets.token_hex(32)
            api_entry.save()
            message = "✅ New API key generated successfully"

        # Log activity
        log_activity(user, "generate_api_key", target_id=api_entry.id, target_type="APIKey")

        return {
            "username": user.username,
            "api_key": api_entry.api_key,
            "total_requests": api_entry.total_requests,
            "message": message
        }

    except User.DoesNotExist:
        raise HTTPException(status_code=404, detail="User not found")

@app.get("/usage/", tags=["API Key"])
def get_api_usage(username: str, password: str):
    """
    📊 Display total API usage count for a user.
    Requires valid credentials.
    """
    close_old_connections()
    try:
        user = User.objects.get(username=username)
        if not user.check_password(password):
            raise HTTPException(status_code=403, detail="Invalid credentials")

        api_entry = APIKeyUsage.objects.filter(user=user).first()
        if not api_entry:
            raise HTTPException(status_code=404, detail="No API key found. Generate one first.")

        # Log viewing activity
        log_activity(user, "view_api_usage", target_id=api_entry.id, target_type="APIKey")

        return {
            "username": user.username,
            "api_key": api_entry.api_key,
            "total_requests": api_entry.total_requests,
            "last_used": api_entry.last_used,
            "created_at": api_entry.created_at,
        }

    except User.DoesNotExist:
        raise HTTPException(status_code=404, detail="User not found")
    
def track_api_usage(x_api_key: Optional[str] = Header(None)):
    """
    ✅ Middleware-like dependency for tracking API key usage automatically.
    """
    if not x_api_key:
        return None  # Anonymous access — no tracking

    try:
        api_entry = APIKeyUsage.objects.get(api_key=x_api_key)
        api_entry.increment_usage()
        return api_entry.user
    except APIKeyUsage.DoesNotExist:
        return None



@app.get("/secure-data/", tags=["Example"])
def get_secure_data(user=Depends(track_api_usage)):
    """
    Example endpoint protected by API Key usage tracking.
    """
    if not user:
        raise HTTPException(status_code=403, detail="Missing or invalid API key")
    return {"message": f"Hello {user.username}, your request has been logged."}


# ---------- VIDEO UPLOAD WITH PLAN RESTRICTION ----------
@app.post("/upload-video/", tags=["Videos"])
def upload_video(
    username: str = Form(...),
    password: str = Form(...),
    title: str = Form(...),
    video: UploadFile = File(...)
):
    """
    🎬 Upload videos based on user's plan limit
    Basic: 3 videos
    Pro: 10 videos
    Premium: Unlimited
    """
    close_old_connections()

    try:
        # 🔐 Authenticate
        user = User.objects.get(username=username)
        if not user.check_password(password):
            raise HTTPException(status_code=403, detail="Invalid credentials")

        # 🔎 Check active subscription
        today = datetime.now().date()
        billing = BillingHistory.objects.filter(user=user, end_date__gte=today).order_by("-end_date").first()
        if not billing:
            raise HTTPException(status_code=403, detail="❌ You need an active subscription to upload videos.")

        # 🎯 Define limits per plan
        plan_limits = {
            "Basic": 3,
            "Pro": 10,
            "Premium": None  # Unlimited
        }
        plan_name = billing.plan.name
        allowed_videos = plan_limits.get(plan_name, 0)

        # 🎥 Create folder for video uploads
        video_folder = os.path.join(settings.MEDIA_ROOT, "videos")
        os.makedirs(video_folder, exist_ok=True)

        # 🧮 Count existing videos uploaded by user
        user_video_folder = os.path.join(video_folder, username)
        os.makedirs(user_video_folder, exist_ok=True)
        current_videos = len([f for f in os.listdir(user_video_folder) if os.path.isfile(os.path.join(user_video_folder, f))])

        # 🚫 Restrict if limit reached
        if allowed_videos is not None and current_videos >= allowed_videos:
            raise HTTPException(
                status_code=403,
                detail=f"⚠️ You have reached your video upload limit ({allowed_videos}). Please upgrade your plan."
            )

        # ✅ Save new video
        filename = f"{datetime.now().strftime('%Y%m%d_%H%M%S')}_{video.filename}"
        save_path = os.path.join(user_video_folder, filename)
        with open(save_path, "wb") as buffer:
            buffer.write(video.file.read())

        log_activity(user, "upload_video", target_id=None, target_type="Video")

        # ✅ Optional: email confirmation
        if user.email:
            send_notification_email(
                to_email=user.email,
                subject="🎥 Video Uploaded Successfully",
                message=f"Hi {user.username}, your video '{title}' has been uploaded successfully!"
            )

        # ✅ Return response
        remaining = None if allowed_videos is None else (allowed_videos - current_videos - 1)
        return {
            "message": "✅ Video uploaded successfully!",
            "plan": plan_name,
            "used_videos": current_videos + 1,
            "remaining_videos": remaining if remaining is not None else "∞ (Unlimited)",
            "video_path": f"/media/videos/{username}/{filename}"
        }

    except User.DoesNotExist:
        raise HTTPException(status_code=404, detail="User not found")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Video upload failed: {e}")


@app.get("/check-db-path/", tags=["Debug"])
def check_db_path():
    from django.conf import settings
    return {
        "current_db_path": settings.DATABASES["default"]["NAME"]
    }


from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from fastapi import Request

app.mount("/static", StaticFiles(directory="static"), name="static")
templates = Jinja2Templates(directory="templates")

@app.get("/api-key/", response_class=HTMLResponse)
def api_key_page(request: Request):
    """Render the API Key and Usage frontend page."""
    return templates.TemplateResponse("api_key.html", {"request": request})



# ============================
# 🧠 ADMIN & EDITOR MANAGEMENT
# ============================
from fastapi import Form
from blog_app.models import Editor, AccessControl, Post, Comment
from blog_app.models import AdminActivity, EditorActivity

# ---------- ADMIN: Assign Editor ----------
@app.post("/admin/assign_editor", tags=["Admin"])
def assign_editor(admin_username: str = Form(...), admin_password: str = Form(...), editor_username: str = Form(...)):
    """
    ✅ Admin can assign any user as an Editor.
    """
    close_old_connections()
    try:
        admin = User.objects.get(username=admin_username)
        if not admin.check_password(admin_password):
            raise HTTPException(status_code=403, detail="Invalid admin credentials")
        if not admin.is_superuser:
            raise HTTPException(status_code=403, detail="Only superusers can assign editors")

        editor_user = User.objects.get(username=editor_username)

        editor, created = Editor.objects.get_or_create(user=editor_user, defaults={"assigned_by": admin})
        if not created:
            return {"message": f"⚠️ {editor_username} is already an editor"}

        log_activity(admin, "assign_editor", target_id=editor.id, target_type="Editor")
        log_admin_activity(admin, f"Assigned {editor_username} as Editor", "Editor", editor.id)
        return {"message": f"✅ {editor_username} assigned as editor successfully"}

    except User.DoesNotExist:
        raise HTTPException(status_code=404, detail="Admin or User not found")


# ---------- ADMIN: Grant Access ----------
@app.post("/admin/grant_access", tags=["Admin"])
def grant_access(admin_username: str = Form(...), admin_password: str = Form(...), editor_username: str = Form(...), access_type: str = Form(...)):
    """
    ✅ Admin grants an access type to an editor (post_edit, comment_edit, user_delete).
    """
    close_old_connections()
    try:
        admin = User.objects.get(username=admin_username)
        if not admin.check_password(admin_password):
            raise HTTPException(status_code=403, detail="Invalid admin credentials")
        if not admin.is_superuser:
            raise HTTPException(status_code=403, detail="Only superusers can grant access")

        editor = Editor.objects.get(user__username=editor_username)
        AccessControl.objects.get_or_create(editor=editor, access_type=access_type, granted_by=admin)

        log_activity(admin, "grant_access", target_id=editor.id, target_type="AccessControl")
        log_admin_activity(admin, f"Granted '{access_type}' to {editor_username}", "AccessControl", editor.id)
        return {"message": f"✅ Access '{access_type}' granted to {editor_username}"}

    except (User.DoesNotExist, Editor.DoesNotExist):
        raise HTTPException(status_code=404, detail="Admin or Editor not found")


# ---------- ADMIN: Revoke Access ----------
@app.post("/admin/revoke_access", tags=["Admin"])
def revoke_access(admin_username: str = Form(...), admin_password: str = Form(...), editor_username: str = Form(...), access_type: str = Form(...)):
    """
    ✅ Admin revokes specific access permission from an editor.
    """
    close_old_connections()
    try:
        admin = User.objects.get(username=admin_username)
        if not admin.check_password(admin_password):
            raise HTTPException(status_code=403, detail="Invalid admin credentials")
        if not admin.is_superuser:
            raise HTTPException(status_code=403, detail="Only superusers can revoke access")

        editor = Editor.objects.get(user__username=editor_username)
        access = AccessControl.objects.filter(editor=editor, access_type=access_type).first()

        if not access:
            raise HTTPException(status_code=404, detail=f"{editor_username} does not have '{access_type}' access")

        access.delete()
        log_activity(admin, "revoke_access", target_id=editor.id, target_type="AccessControl")
        log_admin_activity(admin, f"Revoked '{access_type}' from {editor_username}", "AccessControl", editor.id)
        return {"message": f"✅ Access '{access_type}' revoked from {editor_username}"}

    except (User.DoesNotExist, Editor.DoesNotExist):
        raise HTTPException(status_code=404, detail="Admin or Editor not found")


# ---------- ADMIN: Edit Post ----------
@app.put("/admin/edit_post/{post_id}", tags=["Admin"])
def admin_edit_post(
    post_id: int,
    admin_username: str = Form(...),
    admin_password: str = Form(...),
    title: str = Form(None),
    content: str = Form(None),
):
    """
    🧰 Admin edits any user's post safely.
    """
    close_old_connections()
    try:
        # ✅ Authenticate Admin
        admin = User.objects.get(username=admin_username)
        if not admin.check_password(admin_password) or not admin.is_superuser:
            raise HTTPException(status_code=403, detail="Unauthorized admin credentials")

        # ✅ Fetch Post
        post = Post.objects.get(id=post_id)
        post.title = title or post.title
        post.content = content or post.content
        post.save()

        # ✅ Log Correctly (previously wrong 'editor_user')
        log_activity(admin, "admin_edit_post", post.id, "Post")
        log_admin_activity(admin, f"Edited post '{post.title}'", "Post", post.id)

        # ✅ Response
        return {
            "message": f"✅ Post '{post.title}' updated successfully by admin '{admin_username}'",
            "post_id": post.id,
            "title": post.title,
            "content": post.content,
        }

    except User.DoesNotExist:
        raise HTTPException(status_code=404, detail="Admin not found")

    except Post.DoesNotExist:
        raise HTTPException(status_code=404, detail="Post not found")



# ---------- ADMIN: Delete Post ----------
@app.delete("/admin/delete_post/{post_id}", tags=["Admin"])
def admin_delete_post(post_id: int, admin_username: str = Form(...), admin_password: str = Form(...)):
    """
    🧰 Admin deletes any user's post.
    """
    close_old_connections()
    try:
        admin = User.objects.get(username=admin_username)
        if not admin.check_password(admin_password) or not admin.is_superuser:
            raise HTTPException(status_code=403, detail="Unauthorized admin credentials")

        post = Post.objects.get(id=post_id)
        post.delete()

        log_activity(admin, "admin_delete_post", post.id, "Post")
        return {"message": f"✅ Post '{post_id}' deleted successfully by admin"}

    except Post.DoesNotExist:
        raise HTTPException(status_code=404, detail="Post not found")


# ---------- ADMIN: Edit Comment ----------
@app.put("/admin/edit_comment/{comment_id}", tags=["Admin"])
def admin_edit_comment(comment_id: int, admin_username: str = Form(...), admin_password: str = Form(...), content: str = Form(...)):
    """
    🧰 Admin edits any comment.
    """
    close_old_connections()
    try:
        admin = User.objects.get(username=admin_username)
        if not admin.check_password(admin_password) or not admin.is_superuser:
            raise HTTPException(status_code=403, detail="Unauthorized admin credentials")

        comment = Comment.objects.get(id=comment_id)
        comment.content = content
        comment.save()

        log_activity(admin, "admin_edit_comment", comment.id, "Comment")
        return {"message": f"✅ Comment '{comment_id}' updated successfully by admin"}

    except Comment.DoesNotExist:
        raise HTTPException(status_code=404, detail="Comment not found")


# ---------- ADMIN: Delete Comment ----------
@app.delete("/admin/delete_comment/{comment_id}", tags=["Admin"])
def admin_delete_comment(comment_id: int, admin_username: str = Form(...), admin_password: str = Form(...)):
    """
    🧰 Admin deletes any comment.
    """
    close_old_connections()
    try:
        admin = User.objects.get(username=admin_username)
        if not admin.check_password(admin_password) or not admin.is_superuser:
            raise HTTPException(status_code=403, detail="Unauthorized admin credentials")

        comment = Comment.objects.get(id=comment_id)
        comment.delete()

        log_activity(admin, "admin_delete_comment", comment.id, "Comment")
        return {"message": f"✅ Comment '{comment_id}' deleted successfully by admin"}

    except Comment.DoesNotExist:
        raise HTTPException(status_code=404, detail="Comment not found")


# ---------- ADMIN: Delete User ----------
@app.delete("/admin/delete_user/{user_id}", tags=["Admin"])
def admin_delete_user(
    user_id: int,
    admin_username: str = Form(...),
    admin_password: str = Form(...),
):
    """
    🧰 Admin deletes any user (and their profile) safely.
    """
    close_old_connections()
    try:
        # ✅ Authenticate admin
        admin = User.objects.get(username=admin_username)
        if not admin.check_password(admin_password) or not admin.is_superuser:
            raise HTTPException(status_code=403, detail="Unauthorized admin credentials")

        # ✅ Fetch user to delete
        user = User.objects.get(id=user_id)
        username = user.username
        user.delete()

        # ✅ Correct logging (previously used post.id → wrong)
        log_activity(admin, "admin_delete_user", target_id=user_id, target_type="User")
        log_admin_activity(admin, f"Deleted user '{username}'", target_type="User", target_id=user_id)

        return {"message": f"✅ User '{username}' deleted successfully by admin '{admin_username}'"}

    except User.DoesNotExist:
        raise HTTPException(status_code=404, detail="User not found")



# ============================
# 🧑‍💻 EDITOR ACTIONS
# ============================

# ---------- EDITOR: Edit Post ----------
@app.put("/editor/edit_post/{post_id}", tags=["Editor"])
def editor_edit_post(
    post_id: int,
    editor_username: str = Form(...),
    editor_password: str = Form(...),
    title: str = Form(None),
    content: str = Form(None),
):
    """
    ✏️ Editor can edit posts only if they have 'post_edit' access.
    """
    close_old_connections()
    try:
        # ✅ Verify editor credentials
        editor_user = User.objects.get(username=editor_username)
        if not editor_user.check_password(editor_password):
            raise HTTPException(status_code=403, detail="Invalid editor credentials")

        # ✅ Confirm this user is an Editor
        if not hasattr(editor_user, "editor_profile"):
            raise HTTPException(status_code=403, detail="You are not registered as an editor")

        # ✅ Check 'post_edit' access permission
        editor = editor_user.editor_profile
        has_access = AccessControl.objects.filter(editor=editor, access_type="post_edit").exists()
        if not has_access:
            raise HTTPException(status_code=403, detail="⛔ Editor not authorized to edit posts")

        # ✅ Retrieve post
        post = Post.objects.get(id=post_id)
        post.title = title or post.title
        post.content = content or post.content
        post.save()

        # ✅ Log proper editor activity
        log_activity(editor_user, "editor_edit_post", post.id, "Post")

        return {
            "message": f"✅ Post '{post.title}' edited successfully by editor '{editor_username}'"
        }

    except Post.DoesNotExist:
        raise HTTPException(status_code=404, detail="Post not found")
    except User.DoesNotExist:
        raise HTTPException(status_code=404, detail="Editor not found")


# ---------- EDITOR: Edit Comment ----------
@app.put("/editor/edit_comment/{comment_id}", tags=["Editor"])
def editor_edit_comment(editor_username: str = Form(...), editor_password: str = Form(...), comment_id: int = None, content: str = Form(...)):
    """
    ✏️ Editor can edit comments only if they have 'comment_edit' access.
    """
    close_old_connections()
    try:
        editor_user = User.objects.get(username=editor_username)
        if not editor_user.check_password(editor_password):
            raise HTTPException(status_code=403, detail="Invalid credentials")

        if not hasattr(editor_user, "editor_profile"):
            raise HTTPException(status_code=403, detail="You are not registered as an editor")

        editor = editor_user.editor_profile
        has_access = AccessControl.objects.filter(editor=editor, access_type="comment_edit").exists()
        if not has_access:
            raise HTTPException(status_code=403, detail="⛔ Editor not authorized to edit comments")

        comment = Comment.objects.get(id=comment_id)
        comment.content = content
        comment.save()

        log_activity(editor_user, "editor_edit_comment", comment.id, "Comment")
        log_editor_activity(editor_user, f"Edited comment {comment.id}", "Comment", comment.id)
        return {"message": f"✅ Comment '{comment_id}' edited successfully by editor {editor_username}"}

    except Comment.DoesNotExist:
        raise HTTPException(status_code=404, detail="Comment not found")
    except User.DoesNotExist:
        raise HTTPException(status_code=404, detail="Editor not found")


# ============================
# 🧾 EXTENDED ACTIVITY LOGGING
# ============================
from datetime import datetime
from blog_app.models import AdminActivity, EditorActivity

from django.db import close_old_connections

def log_admin_activity(admin, action, target_type=None, target_id=None, target_user=None):
    close_old_connections()
    AdminActivity.objects.create(
        admin=admin,
        action=action,
        target_user=target_user,
        target_type=target_type,
        target_id=target_id
    )
    print(f"🧾 Admin Activity: {admin.username} - {action}")

def log_editor_activity(editor, action, target_type=None, target_id=None):
    close_old_connections()
    EditorActivity.objects.create(
        editor=editor,
        action=action,
        target_type=target_type,
        target_id=target_id
    )
    print(f"🧾 Editor Activity: {editor.username} - {action}")


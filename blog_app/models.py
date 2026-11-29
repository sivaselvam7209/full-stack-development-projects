from django.db import models
from django.contrib.auth.models import User
from django.utils import timezone
from datetime import date, timedelta
from django.core.mail import send_mail
from django.conf import settings



# ---------- USER PROFILE ----------
class UserProfile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE)
    first_name = models.CharField(max_length=50, blank=True, null=True)
    last_name = models.CharField(max_length=50, blank=True, null=True)
    phone = models.CharField(max_length=15, blank=True, null=True)
    nickname = models.CharField(max_length=50, blank=True, null=True)
    email = models.EmailField(blank=True, null=True)
    image = models.ImageField(upload_to="profile_pics/", blank=True, null=True)
    notify_new_comments = models.BooleanField(default=True)
    notify_updated_comments = models.BooleanField(default=True)
    
    # ✅ Track timestamps
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.user.username


# ---------- SUBSCRIPTION PLAN ----------
class SubscriptionPlan(models.Model):
    CATEGORY_CHOICES = [
        ("post", "Post Plan"),
        ("video", "Video Plan"),
    ]

    name = models.CharField(max_length=100)
    price = models.DecimalField(max_digits=10, decimal_places=2)
    duration = models.PositiveIntegerField(help_text="Duration in days")
    post_limit_per_day = models.PositiveIntegerField(default=0, help_text="0 = Unlimited posts per day")
    category = models.CharField(max_length=10, choices=CATEGORY_CHOICES, default="post")

    def __str__(self):
        return f"{self.name} (₹{self.price}, {self.duration} days, {self.get_category_display()})"



# ---------- USER PLAN HISTORY ----------
class UserPlanHistory(models.Model):
    STATUS_CHOICES = [
        ('active', 'Active'),
        ('expired', 'Expired'),
        ('cancelled', 'Cancelled'),
    ]

    user = models.ForeignKey(User, on_delete=models.CASCADE)
    plan = models.ForeignKey(SubscriptionPlan, on_delete=models.CASCADE)
    start_date = models.DateField(auto_now_add=True)
    end_date = models.DateField()
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='active')

    def __str__(self):
        return f"{self.user.username} - {self.plan.name}"


# ---------- BILLING HISTORY ----------
from datetime import date, timedelta
from django.db import models
from django.conf import settings
from django.contrib.auth.models import User
from django.core.mail import send_mail
from .models import SubscriptionPlan  # adjust if models are in same file

class BillingHistory(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    plan = models.ForeignKey(SubscriptionPlan, on_delete=models.CASCADE)
    start_date = models.DateField(default=date.today)
    end_date = models.DateField(blank=True, null=True)
    invoice = models.FileField(upload_to="invoices/", blank=True, null=True)

    # 🕒 Added fields for time tracking
    subscription_time = models.CharField(max_length=20, blank=True, null=True)
    cancelled_time = models.CharField(max_length=20, blank=True, null=True)

    def save(self, *args, **kwargs):
        """
        Automatically fill end_date and send confirmation email when a new
        subscription is created. Updates only happen for new BillingHistory records.
        """
        is_new = self.pk is None  # Check if this is a new record before saving

        # Auto-fill end_date if missing
        if not self.end_date:
            self.end_date = date.today() + timedelta(days=self.plan.duration)

        super().save(*args, **kwargs)

        # ✅ Send subscription email only for new entries
        if is_new:
            subject = f"Subscription Confirmed: {self.plan.name}"
            message = (
                f"Hi {self.user.username},\n\n"
                f"Your subscription to {self.plan.name} has been successfully activated.\n\n"
                f"💰 Plan Price: ₹{self.plan.price}\n"
                f"🗓 Start Date: {self.start_date}\n"
                f"📅 End Date: {self.end_date}\n"
                f"⏰ Subscribed At: {self.subscription_time or 'N/A'}\n\n"
                f"Thank you for choosing our service!\n"
            )
            send_mail(subject, message, settings.DEFAULT_FROM_EMAIL, [self.user.email], fail_silently=True)

    def __str__(self):
        return f"{self.user.username} - {self.plan.name}"


# ---------- USAGE LOG (Track Post Usage per Day) ----------
class UsageLog(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    plan = models.ForeignKey(SubscriptionPlan, on_delete=models.SET_NULL, null=True)
    date = models.DateField(default=timezone.now)
    posts_made = models.IntegerField(default=0)
    limit_reached = models.BooleanField(default=False)

    def __str__(self):
        return f"{self.user.username} ({self.plan.name if self.plan else 'No Plan'}) - {self.posts_made} posts"


# ---------- BLOG POST ----------
class Post(models.Model):
    title = models.CharField(max_length=255)
    content = models.TextField()
    author = models.ForeignKey(UserProfile, on_delete=models.CASCADE, related_name="posts")
    video = models.FileField(upload_to="videos/", null=True, blank=True)  # ✅ Added video upload support
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.title


# ---------- IMAGE / GALLERY ----------
class Image(models.Model):
    title = models.CharField(max_length=255)
    image = models.ImageField(upload_to="gallery/")
    uploaded_by = models.ForeignKey(UserProfile, on_delete=models.CASCADE, related_name="images")
    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name="images", null=True, blank=True)
    uploaded_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.title


# ---------- COMMENTS ----------
class Comment(models.Model):
    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name="comments", null=True, blank=True)
    image = models.ForeignKey(Image, on_delete=models.CASCADE, related_name="comments", null=True, blank=True)
    author = models.ForeignKey(User, on_delete=models.CASCADE)
    parent = models.ForeignKey("self", on_delete=models.CASCADE, null=True, blank=True, related_name="replies")
    content = models.TextField()
    comment_image = models.ImageField(upload_to="comment_images/", null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.author.username} - {self.content[:20]}"


# ---------- LIKES ----------
class PostLike(models.Model):
    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name="likes")
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("post", "user")

    def __str__(self):
        return f"{self.user.username} liked {self.post.title}"


class CommentLike(models.Model):
    comment = models.ForeignKey(Comment, on_delete=models.CASCADE, related_name="likes")
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("comment", "user")

    def __str__(self):
        return f"{self.user.username} liked comment {self.comment.id}"


# ---------- ACTIVITY LOG ----------
# blog_app/models.py
from django.db import models
from django.contrib.auth.models import User

from django.db import models
from django.contrib.auth.models import User


# ===========================================================
# 🌐 1. GLOBAL ACTIVITY LOG  (for all users)
# ===========================================================
class Activity(models.Model):
    """
    Stores all user activity (Admin / Editor / Viewer).
    """
    user = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="activities"
    )
    action_type = models.CharField(max_length=100)
    target_type = models.CharField(max_length=100, null=True, blank=True)
    target_id = models.IntegerField(null=True, blank=True)
    timestamp = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-timestamp"]
        verbose_name_plural = "Activities"

    def __str__(self):
        username = self.user.username if self.user else "Deleted User"
        return f"{username} - {self.action_type}"


# ===========================================================
# 🧑‍💼 2. ADMIN ACTIVITY LOG
# ===========================================================
class AdminActivity(models.Model):
    """
    Logs all admin-specific actions (role changes, access updates, etc.)
    """
    admin = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="admin_activities"
    )
    action = models.CharField(max_length=255)
    target_type = models.CharField(max_length=100, null=True, blank=True)
    target_id = models.IntegerField(null=True, blank=True)
    timestamp = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-timestamp"]
        verbose_name_plural = "Admin Activities"

    def __str__(self):
        username = self.admin.username if self.admin else "Deleted Admin"
        return f"{username} - {self.action}"


# ===========================================================
# ✏️ 3. EDITOR ACTIVITY LOG
# ===========================================================
class EditorActivity(models.Model):
    """
    Logs all editor-specific actions (editing posts/comments, etc.)
    """
    editor = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="editor_activities"
    )
    action = models.CharField(max_length=255)
    target_type = models.CharField(max_length=100, null=True, blank=True)
    target_id = models.IntegerField(null=True, blank=True)
    timestamp = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-timestamp"]
        verbose_name_plural = "Editor Activities"

    def __str__(self):
        username = self.editor.username if self.editor else "Deleted Editor"
        return f"{username} - {self.action}"



# ---------- API KEY AND USAGE TRACKER ----------
import secrets
from django.utils import timezone

from django.db import models
from django.contrib.auth.models import User
import secrets
from django.utils import timezone

class APIKeyUsage(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE)
    api_key = models.CharField(max_length=64, unique=True)
    total_requests = models.IntegerField(default=0)
    last_used = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.user.username} - {self.api_key[:10]}..."

    def regenerate_key(self):
        self.api_key = secrets.token_hex(32)
        self.total_requests = 0
        self.save()

    def increment_usage(self):
        self.total_requests += 1
        self.last_used = timezone.now()
        self.save()


from django.db import models
from django.contrib.auth.models import User

# -------------------------------
#   EDITOR + ACCESS CONTROL MODELS
# -------------------------------

class Editor(models.Model):
    user = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name="editor_profile"   # ✅ this line is crucial
    )
    assigned_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="assigned_editors"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.user.username} (Editor)"

        return f"Editor: {self.user.username}"





# class AccessControl(models.Model):
#     ACCESS_CHOICES = [
#         ("post_edit", "Post Edit"),
#         ("comment_edit", "Comment Edit"),
#         ("user_delete", "User Delete"),
#     ]
#     editor = models.ForeignKey(Editor, on_delete=models.CASCADE, related_name="access_controls")
#     access_type = models.CharField(max_length=30, choices=ACCESS_CHOICES)
#     granted_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True)
#     granted_at = models.DateTimeField(auto_now_add=True)

#     def __str__(self):
#         return f"{self.editor.user.username} - {self.access_type}"

class AccessControl(models.Model):
    """Tracks which permissions each editor has."""
    
    ACCESS_CHOICES = [
        ("post_edit", "Post Edit"),
        ("comment_edit", "Comment Edit"),
        ("user_delete", "User Delete"),
    ]
    
    editor = models.ForeignKey(
        Editor,
        on_delete=models.CASCADE,
        related_name="access_controls"
    )
    access_type = models.CharField(
        max_length=30,
        choices=ACCESS_CHOICES
    )
    granted_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="granted_access"   # ✅ Add this for clarity and reverse lookup
    )
    granted_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.editor.user.username} - {self.access_type}"
# ---------- EDITOR ACTIVITY LOG ----------
from django.db import models
from django.contrib.auth.models import User


# ---------- Admin Activity ----------
from django.db import models
from django.contrib.auth.models import User

class AdminActivity(models.Model):
    """Tracks every admin action — granting access, deleting users, etc."""
    
    admin = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="admin_activities"
    )
    action = models.CharField(max_length=255)
    
    # optional: which user the admin acted on (e.g. granting access to another user)
    target_user = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="targeted_by_admin"
    )
    
    # optional: type/id of the object affected (like AccessControl, Post, etc.)
    target_type = models.CharField(max_length=100, null=True, blank=True)
    target_id = models.IntegerField(null=True, blank=True)
    
    timestamp = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Admin: {self.admin.username} → {self.action} ({self.timestamp.strftime('%Y-%m-%d %H:%M')})"


# =================chat==============================================================================================================================
# ========================================================================================================================================
# blog_app/models.py
from django.db import models
from django.contrib.auth.models import User
from django.utils import timezone


# ==========================================================
# 💬 CHAT ROOM MODEL
# ==========================================================
class ChatRoom(models.Model):
    """Represents either a global room or a private room between two users."""
    name = models.CharField(max_length=100, unique=True)
    participants = models.ManyToManyField(User, blank=True)
    is_private = models.BooleanField(default=False)

    def __str__(self):
        room_type = "Private" if self.is_private else "Public"
        return f"{room_type} Room: {self.name}"


# ==========================================================
# 💬 CHAT MESSAGE MODEL
# ==========================================================
class ChatMessage(models.Model):
    """Stores chat messages for both public and private rooms."""
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    room = models.ForeignKey(ChatRoom, on_delete=models.CASCADE, null=True, blank=True)
    message = models.TextField()
    timestamp = models.DateTimeField(default=timezone.now)
    is_read = models.BooleanField(default=False)

    def formatted_date(self):
        """Readable date labels (Today, Yesterday, etc.)"""
        now = timezone.now().date()
        msg_date = self.timestamp.date()
        if msg_date == now:
            return "Today"
        elif msg_date == (now - timezone.timedelta(days=1)):
            return "Yesterday"
        return msg_date.strftime("%b %d, %Y")

    def __str__(self):
        return f"{self.user.username}: {self.message[:30]}"


# ==========================================================
# 📜 CHAT ACTIVITY LOG MODEL
# ==========================================================
class ChatActivityLog(models.Model):
    """Tracks user actions (join, leave, send message)."""
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    room = models.ForeignKey(ChatRoom, on_delete=models.CASCADE, null=True, blank=True)
    activity_type = models.CharField(max_length=50)  # joined / left / sent_message
    details = models.TextField(blank=True)
    timestamp = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"[{self.timestamp:%H:%M:%S}] {self.user.username} {self.activity_type} ({self.room})"


# ==========================================================
# 🟢 ACTIVE USER MODEL
# ==========================================================
class ActiveUser(models.Model):
    """Tracks last seen time for online users."""
    user = models.OneToOneField(User, on_delete=models.CASCADE)
    last_seen = models.DateTimeField(default=timezone.now)

    def __str__(self):
        return f"{self.user.username} ({self.last_seen.strftime('%H:%M:%S')})"


# ==========================================================
# 🔔 NOTIFICATION MODEL
# ==========================================================
# class Notification(models.Model):
#     user = models.ForeignKey(User, on_delete=models.CASCADE)
#     message = models.TextField()
#     is_read = models.BooleanField(default=False)  # ✅ Boolean, not Integer
#     timestamp = models.DateTimeField(auto_now_add=True)

#     def __str__(self):
#         return f"{self.user.username} - {self.message[:30]}"
# blog_app/models.py

# from django.db import models
# from django.contrib.auth.models import User

# class Notification(models.Model):
#     CATEGORY_CHOICES = (
#         ("global", "Global"),
#         ("private", "Private"),
#     )

#     # 🧍‍♂️ Recipient of the notification
#     user = models.ForeignKey(User, on_delete=models.CASCADE, null=True, blank=True)

#     # 📨 Message content
#     message = models.TextField()

#     # 🌍 Category type (Global or Private)
#     category = models.CharField(max_length=20, choices=CATEGORY_CHOICES, default="global")

#     # 🕓 Time the notification was created
#     timestamp = models.DateTimeField(auto_now_add=True)

#     # 🔔 Whether the user has seen it
#     is_read = models.BooleanField(default=False)

#     def __str__(self):
#         """Readable representation for admin/debug."""
#         username = self.user.username if self.user else "System"
#         return f"{username} | {self.category.title()} | {self.message[:40]}"

from django.db import models
from django.contrib.auth.models import User

class Notification(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    title = models.CharField(max_length=255, default="System")
    message = models.TextField()
    notification_type = models.CharField(max_length=50, default="chat")  # chat / global_chat
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.user.username} - {self.title}"

# ====================support message================================
# blog_app/models.py

from django.db import models
from django.contrib.auth.models import User

class SupportMessage(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    message = models.TextField()
    is_admin = models.BooleanField(default=False)
    timestamp = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['timestamp']

    def __str__(self):
        who = "Admin" if self.is_admin else self.user.username
        return f"{who}: {self.message[:30]}"

# ========================================================================================================================
# ========================AI chat=========================================================================================
# ========================================================================================================================
from django.db import models
from django.contrib.auth.models import User

# ============================================================
# 🧠 AI Chat Message Log
# ============================================================
class AIChatMessage(models.Model):
    ROLE_CHOICES = [
        ('user', 'User'),
        ('admin', 'Admin'),
        ('assistant', 'AI Assistant'),
    ]

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="ai_chats")
    role = models.CharField(max_length=20, choices=ROLE_CHOICES)
    message = models.TextField()
    response_time = models.FloatField(null=True, blank=True, help_text="Seconds taken for AI to respond")
    accuracy_score = models.FloatField(null=True, blank=True, help_text="Admin can rate AI accuracy (0-100)")
    timestamp = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.user.username} - {self.role} - {self.timestamp.strftime('%Y-%m-%d %H:%M:%S')}"

    class Meta:
        ordering = ['-timestamp']


# ============================================================
# ⚙️ Global AI System Settings (controlled by Admin only)
# ============================================================
class AIChatSettings(models.Model):
    """Enable/Disable AI globally"""
    auto_response_enabled = models.BooleanField(default=True)
    last_updated = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"AI Auto Response: {'ON' if self.auto_response_enabled else 'OFF'}"


# ============================================================
# 🔐 Per-User AI Control and Usage Tracking
# ============================================================
class AIUserControl(models.Model):
    """Admin-level control for each user's AI permissions"""
    user = models.OneToOneField(User, on_delete=models.CASCADE)
    ai_enabled = models.BooleanField(default=True, help_text="If False, user cannot access AI chat")
    total_usage_time = models.FloatField(default=0.0, help_text="Total time (seconds) spent in AI chat")

    def __str__(self):
        return f"{self.user.username} | {'Enabled' if self.ai_enabled else 'Disabled'}"



# ============================================================
# 🔑 Forgot-password OTP
# ============================================================
class PasswordResetOTP(models.Model):
    """A one-time code emailed to a user who forgot their password.

    Only a keyed hash of the code is stored, never the code itself.
    """
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="password_reset_otps")
    code_hash = models.CharField(max_length=128)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)
    is_used = models.BooleanField(default=False)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Password reset OTP"
        verbose_name_plural = "Password reset OTPs"

    def __str__(self):
        return f"OTP for {self.user.username} at {self.created_at:%Y-%m-%d %H:%M}"

    @property
    def is_expired(self):
        return timezone.now() >= self.expires_at

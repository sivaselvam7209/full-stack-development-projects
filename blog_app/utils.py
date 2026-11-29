# ===========================================
# 📦 blog_app/utils.py  — Clean & Structured
# ===========================================

from datetime import datetime, date
from functools import wraps
from django.http import JsonResponse
from django.db import close_old_connections
from blog_app.models import (
    Activity,
    AdminActivity,
    EditorActivity,
    BillingHistory,
    APIKeyUsage,
    Post,
)

# ============================
# 🧾 GLOBAL ACTIVITY LOGGERS
# ============================

# ============================
# 🧾 GLOBAL ACTIVITY LOGGERS
# ============================
def log_activity(user, action_type, target_type=None, target_id=None):
    """Safely log all user/admin/editor activities to Activity table."""
    try:
        # ✅ Ensure target_id is numeric or None
        if not isinstance(target_id, (int, type(None))):
            target_id = None

        Activity.objects.create(
            user=user,
            action_type=action_type,
            target_type=target_type,
            target_id=target_id,
        )
        print(f"🧾 [Activity] {user.username} - {action_type}")

    except Exception as e:
        print(f"[ERROR] Failed to log Activity: {e}")





def log_admin_activity(admin, action, target_type=None, target_id=None):
    """Logs only admin actions."""
    try:
        AdminActivity.objects.create(
            admin=admin,
            action=action,
            target_type=target_type,
            target_id=target_id,
        )
        # Also log globally
        log_activity(admin, action, target_type, target_id)
        print(f"🧾 [Admin] {admin.username} - {action}")
    except Exception as e:
        print(f"⚠️ Failed to log AdminActivity: {e}")


def log_editor_activity(editor, action, target_type=None, target_id=None):
    """Logs only editor actions."""
    try:
        EditorActivity.objects.create(
            editor=editor,
            action=action,
            target_type=target_type,
            target_id=target_id,
        )
        # Also log globally
        log_activity(editor, action, target_type, target_id)
        print(f"🧾 [Editor] {editor.username} - {action}")
    except Exception as e:
        print(f"⚠️ Failed to log EditorActivity: {e}")


# ============================
# 💎 PREMIUM USER CHECK
# ============================

def is_premium_user(user):
    """
    Checks if the user currently has an active subscription plan.
    Returns (True/False, plan_name, days_left, plan_object)
    """
    today = date.today()
    active_plan = (
        BillingHistory.objects.filter(user=user, end_date__gte=today)
        .order_by("-end_date")
        .first()
    )

    if active_plan:
        plan = active_plan.plan
        days_left = (active_plan.end_date - today).days
        return True, plan.name, days_left, plan
    else:
        return False, None, 0, None

# ============================
# 🔑 API USAGE TRACKER DECORATOR
# ============================

def track_api_usage(view_func):
    """
    Decorator that increments API usage count for valid API keys.
    """
    @wraps(view_func)
    def wrapper(request, *args, **kwargs):
        api_key = request.headers.get("X-API-Key")
        if api_key:
            try:
                entry = APIKeyUsage.objects.get(api_key=api_key)
                entry.increment_usage()
            except APIKeyUsage.DoesNotExist:
                print(f"⚠️ API Key not found: {api_key}")
        return view_func(request, *args, **kwargs)
    return wrapper

# ============================
# 🌐 DEMO ENDPOINT: ALL POSTS
# ============================

@track_api_usage
def all_posts(request):
    """
    Example endpoint using track_api_usage decorator.
    Returns all posts as JSON.
    """
    posts = Post.objects.all().values("title", "author__username", "created_at")
    return JsonResponse(list(posts), safe=False)

# blog_app/utils.py
from channels.layers import get_channel_layer
from asgiref.sync import async_to_sync
from django.utils import timezone
from .models import Notification


def send_chat_notification(sender, receiver, message_text):
    """
    ✅ Creates a DB notification and pushes it live via WebSocket.
    Trigger this when a chat message is sent.
    """

    # 1️⃣ Save notification in DB
    notif = Notification.objects.create(
        user=receiver,                      # receiver of notification
        message=f"💬 New message from {sender.username}: {message_text[:50]}",
        is_read=False,
        timestamp=timezone.now(),
    )

    # 2️⃣ Push to receiver's WebSocket group
    channel_layer = get_channel_layer()
    async_to_sync(channel_layer.group_send)(
        f"notifications_{receiver.id}",     # group name must match your consumer
        {
            "type": "send_notification",    # handled by consumer function
            "sender": sender.username,
            "message": notif.message,
            "timestamp": notif.timestamp.strftime("%d/%m/%Y, %H:%M:%S"),
            "read": notif.is_read,
            "link": f"/chat/private/private_{min(sender.id, receiver.id)}_{max(sender.id, receiver.id)}/",
        }
    )

    print(f"📢 Notification sent to {receiver.username}: {notif.message}")



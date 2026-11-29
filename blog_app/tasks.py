from celery import shared_task
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.contrib.auth.models import User
from django.utils import timezone
from .models import Notification

@shared_task
def send_delayed_notification(user_id, message):
    """
    ✅ Celery task to create + broadcast a notification asynchronously.
    1️⃣ Saves to DB
    2️⃣ Broadcasts live via Channels
    3️⃣ Compatible with your NotificationConsumer
    """
    try:
        user = User.objects.get(id=user_id)
        channel_layer = get_channel_layer()

        # 🗄️ Save to DB
        notif = Notification.objects.create(
            user=user,
            message=message,
            is_read=False,
            timestamp=timezone.now()
        )

        # 🔊 Send to the user's WebSocket group
        async_to_sync(channel_layer.group_send)(
            f"notifications_{user.id}",
            {
                "type": "send_notification",  # matches your consumer method
                "message": notif.message,
                "timestamp": notif.timestamp.strftime("%d/%m/%Y, %H:%M:%S"),
                "is_read": notif.is_read,
            }
        )

        print(f"📢 Notification sent to {user.username}: {message}")

    except User.DoesNotExist:
        print(f"❌ User {user_id} not found")
    except Exception as e:
        print(f"❌ Error in send_delayed_notification: {e}")

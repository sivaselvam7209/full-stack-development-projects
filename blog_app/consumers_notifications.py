# # blog_app/consumers_notifications.py
# import json
# from channels.generic.websocket import AsyncWebsocketConsumer
# from django.contrib.auth.models import AnonymousUser
# from asgiref.sync import sync_to_async
# from django.utils import timezone
# from .models import Notification


# class NotificationConsumer(AsyncWebsocketConsumer):
#     async def connect(self):
#         """✅ Connect authenticated user to personal notification channel."""
#         user = self.scope["user"]

#         if isinstance(user, AnonymousUser) or not user.is_authenticated:
#             print("⚠️ Anonymous user attempted to connect — denied.")
#             await self.close()
#             return

#         self.user = user
#         self.group_name = f"notifications_{self.user.id}"

#         # Join this user's notification group
#         await self.channel_layer.group_add(self.group_name, self.channel_name)
#         await self.accept()
#         print(f"🔔 Notifications WebSocket connected for {self.user.username}")

#         # Send last 10 unread notifications immediately
#         unread = await sync_to_async(list)(
#             Notification.objects.filter(user=self.user, is_read=False)
#             .order_by("-timestamp")[:10]
#         )

#         await self.send(text_data=json.dumps({
#             "notifications": [
#                 {
#                     "id": n.id,
#                     "message": n.message,
#                     "timestamp": n.timestamp.strftime("%d/%m/%Y, %H:%M:%S"),
#                     "is_read": n.is_read
#                 }
#                 for n in unread
#             ],
#             "count": len(unread)
#         }))

#     async def disconnect(self, close_code):
#         """✅ Remove from group on disconnect."""
#         await self.channel_layer.group_discard(self.group_name, self.channel_name)
#         print(f"🔕 Notifications WebSocket disconnected for {self.user.username}")

#     async def receive(self, text_data):
#         """✅ Handle actions from the client side (marking read/viewed)."""
#         data = json.loads(text_data or "{}")
#         action = data.get("action")
#         notif_id = data.get("id")

#         # 🔹 Mark single notification as read
#         if action == "mark_read" and notif_id:
#             updated = await sync_to_async(
#                 Notification.objects.filter(id=notif_id, user=self.user).update
#             )(is_read=True)
#             if updated:
#                 print(f"🟢 Notification {notif_id} marked read for {self.user.username}")

#         # 🔸 Mark all as read (when user views dropdown)
#         elif action == "viewed":
#             await sync_to_async(
#                 Notification.objects.filter(user=self.user, is_read=False).update
#             )(is_read=True)
#             print(f"🟠 All notifications marked read for {self.user.username}")

#     async def send_notification(self, event):
#         """✅ Receive new event from ChatConsumer or Celery task and forward to client."""
#         await self.send(text_data=json.dumps({
#             "message": event.get("message", ""),
#             "timestamp": event.get("timestamp", timezone.now().strftime("%d/%m/%Y, %H:%M:%S")),
#             "is_read": event.get("is_read", False),
#         }))
#         print(f"📩 Live notification pushed to {self.user.username}: {event.get('message', '')}")

# blog_app/consumers_notifications.py
# blog_app/consumers_notifications.py
import json
from channels.generic.websocket import AsyncWebsocketConsumer
from django.contrib.auth.models import AnonymousUser
from asgiref.sync import sync_to_async
from django.utils import timezone
from .models import Notification


class NotificationConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        """✅ Connect authenticated user to their personal and global notification WebSocket channels."""
        user = self.scope.get("user")

        # 🔒 Block unauthenticated users
        if user is None or isinstance(user, AnonymousUser) or not user.is_authenticated:
            print("⚠️ Anonymous user attempted to connect — denied.")
            await self.close()
            return

        # ✅ Assign user and group names
        self.user = user
        self.group_name = f"notifications_{user.id}"

        # ✅ Join both personal & global groups
        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.channel_layer.group_add("notifications_global", self.channel_name)
        await self.accept()

        print(f"🔔 Notifications WebSocket connected for {user.username}")

        # ✅ Send recent notifications
        latest_notifications = await sync_to_async(list)(
            Notification.objects.filter(user=user).order_by("-created_at")[:10]
        )

        notif_data = [
            {
                "id": n.id,
                "title": n.title,
                "message": n.message,
                "time": timezone.localtime(n.created_at).strftime("%d-%b-%Y %I:%M %p"),
                "is_read": n.is_read,
            }
            for n in latest_notifications
        ]

        await self.send(text_data=json.dumps({
            "type": "initial_notifications",
            "notifications": notif_data,
            "count": len([n for n in latest_notifications if not n.is_read])
        }))

    async def disconnect(self, close_code):
        """✅ Cleanly remove user from both groups when disconnected."""
        if hasattr(self, "group_name"):
            await self.channel_layer.group_discard(self.group_name, self.channel_name)
            await self.channel_layer.group_discard("notifications_global", self.channel_name)
            print(f"🔕 Disconnected WebSocket for {self.user.username}")

    async def receive(self, text_data):
        """✅ Handle WebSocket actions (mark read/viewed)."""
        data = json.loads(text_data or "{}")
        action = data.get("action")
        notif_id = data.get("id")

        # 🟩 Mark one as read
        if action == "mark_read" and notif_id:
            updated = await sync_to_async(
                Notification.objects.filter(id=notif_id, user=self.user).update
            )(is_read=True)
            if updated:
                print(f"🟢 Notification {notif_id} marked read for {self.user.username}")

        # 🟦 Mark all as viewed
        elif action == "viewed":
            await sync_to_async(
                Notification.objects.filter(user=self.user, is_read=False).update
            )(is_read=True)
            print(f"🟠 All notifications marked read for {self.user.username}")

    async def send_notification(self, event):
        """✅ Called when ChatConsumer or Celery sends a live event."""
        current_time = timezone.localtime(timezone.now()).strftime("%d-%b-%Y %I:%M %p")

        await self.send(text_data=json.dumps({
            "type": "new_notification",
            "title": event.get("title", ""),
            "message": event.get("message", ""),
            "time": event.get("time", current_time),
            "is_read": event.get("is_read", False),
        }))
        print(f"📩 Live notification pushed to {self.user.username}: {event.get('message', '')}")


# # blog_app/consumers_support.py
# import json
# from channels.generic.websocket import AsyncWebsocketConsumer
# from channels.db import database_sync_to_async
# from django.contrib.auth.models import User
# from .models import SupportMessage

# connected_users = {}   # active users
# admin_connected = False  # admin online status flag


# class SupportConsumer(AsyncWebsocketConsumer):
#     async def connect(self):
#         global admin_connected
#         self.user = self.scope["user"]

#         # ✅ Join global support room
#         await self.channel_layer.group_add("support_room", self.channel_name)
#         await self.accept()

#         if self.user.is_authenticated:
#             # ✅ If Admin joins
#             if self.user.is_superuser:
#                 admin_connected = True
#                 await self.notify_admin_status()
#             else:
#                 connected_users[self.user.id] = {
#                     "username": self.user.username,
#                     "channel": self.channel_name,
#                 }
#                 await self.send_admin_status()
#                 await self.update_active_users()

#     async def disconnect(self, close_code):
#         global admin_connected
#         if self.user.is_authenticated:
#             if self.user.is_superuser:
#                 admin_connected = False
#                 await self.notify_admin_status()
#             else:
#                 connected_users.pop(self.user.id, None)
#                 await self.update_active_users()

#         await self.channel_layer.group_discard("support_room", self.channel_name)

#     async def receive(self, text_data):
#         data = json.loads(text_data)
#         message = data.get("message")
#         receiver_id = data.get("receiver_id")

#         if not message:
#             return

#         if self.user.is_superuser:
#             # ✅ Admin sends message to a user
#             if receiver_id and receiver_id in connected_users:
#                 target = connected_users[receiver_id]
#                 await self.channel_layer.send(
#                     target["channel"],
#                     {
#                         "type": "chat_message",
#                         "sender": "Admin",
#                         "message": message,
#                         "is_admin": True,
#                     },
#                 )
#             await self.save_message(receiver_id, message, True)

#         else:
#             # ✅ User sends message to admin
#             await self.channel_layer.group_send(
#                 "support_room",
#                 {
#                     "type": "chat_message",
#                     "sender": self.user.username,
#                     "message": message,
#                     "is_admin": False,
#                 },
#             )
#             await self.save_message(self.user.id, message, False)

#     async def chat_message(self, event):
#         await self.send(text_data=json.dumps(event))

#     async def update_active_users(self):
#         """Send updated active user list to all (admin)"""
#         users = [{"id": uid, "username": info["username"]} for uid, info in connected_users.items()]
#         await self.channel_layer.group_send(
#             "support_room",
#             {"type": "user_list", "users": users}
#         )

#     async def user_list(self, event):
#         await self.send(text_data=json.dumps({"type": "user_list", "users": event["users"]}))

#     async def send_admin_status(self):
#         """Send current admin status to user"""
#         await self.send(text_data=json.dumps({
#             "type": "admin_status",
#             "status": admin_connected
#         }))

#     async def notify_admin_status(self):
#         """Broadcast admin status change to all"""
#         await self.channel_layer.group_send(
#             "support_room",
#             {
#                 "type": "admin_status_broadcast",
#                 "status": admin_connected
#             }
#         )

#     async def admin_status_broadcast(self, event):
#         await self.send(text_data=json.dumps({
#             "type": "admin_status",
#             "status": event["status"]
#         }))

#     @database_sync_to_async
#     def save_message(self, user_id, message, is_admin):
#         user = User.objects.filter(id=user_id).first()
#         if user:
#             SupportMessage.objects.create(user=user, message=message, is_admin=is_admin)

# blog_app/consumers_support.py
import json
from channels.generic.websocket import AsyncWebsocketConsumer
from channels.db import database_sync_to_async
from django.contrib.auth.models import User
from .models import SupportMessage

# Track online users and admin connection
connected_users = {}
admin_connected = False


class SupportConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        global admin_connected
        self.user = self.scope["user"]

        await self.channel_layer.group_add("support_room", self.channel_name)
        await self.accept()

        # ✅ Fetch messages safely for both admin & user
        if self.user.is_authenticated:
            if self.user.is_superuser:
                # Admin sees last 50 global messages
                messages = await self.get_recent_messages()
            else:
                # User sees only their own chat history
                messages = await self.get_chat_history(self.user.id)

            for msg in messages:
                sender_name = "Admin" if msg.is_admin else (msg.user.username if msg.user else "Unknown")
                await self.send(text_data=json.dumps({
                    "type": "chat_message",
                    "sender": sender_name,
                    "message": msg.message,
                    "is_admin": msg.is_admin,
                }))

        # ✅ Track connected users
        if self.user.is_authenticated:
            if self.user.is_superuser:
                admin_connected = True
                await self.notify_admin_status()
            else:
                connected_users[self.user.id] = {
                    "username": self.user.username,
                    "channel": self.channel_name,
                }
                await self.send_admin_status()
                await self.update_active_users()

    async def disconnect(self, close_code):
        global admin_connected
        if self.user.is_authenticated:
            if self.user.is_superuser:
                admin_connected = False
                await self.notify_admin_status()
            else:
                connected_users.pop(self.user.id, None)
                await self.update_active_users()

        await self.channel_layer.group_discard("support_room", self.channel_name)

    # ===========================================================
    # 💬 Handle Messages / Search / Chat History
    # ===========================================================
    async def receive(self, text_data):
        data = json.loads(text_data)
        msg = data.get("message")
        receiver_id = data.get("receiver_id")
        history_for = data.get("history_for")
        search_query = data.get("search_query")

        # 🔍 Admin searches user by name
        if search_query and self.user.is_superuser:
            results = await self.search_users(search_query)
            await self.send(text_data=json.dumps({
                "type": "search_results",
                "results": results
            }))
            return

        # 📜 Load chat history for selected user
        if history_for and self.user.is_superuser:
            messages = await self.get_chat_history(history_for)
            for msg in messages:
                sender_name = "Admin" if msg.is_admin else (msg.user.username if msg.user else "Unknown")
                await self.send(text_data=json.dumps({
                    "type": "chat_message",
                    "sender": sender_name,
                    "message": msg.message,
                    "is_admin": msg.is_admin,
                }))
            return

        # ⛔ No message entered
        if not msg:
            return

        # ===========================================================
        # 🧩 ADMIN → USER
        # ===========================================================
        if self.user.is_superuser:
            if receiver_id and receiver_id in connected_users:
                target = connected_users[receiver_id]
                await self.channel_layer.send(
                    target["channel"],
                    {
                        "type": "chat_message",
                        "sender": "Admin",
                        "message": msg,
                        "is_admin": True,
                    },
                )

            # Show instantly in admin chat window
            await self.send(text_data=json.dumps({
                "type": "chat_message",
                "sender": "Admin",
                "message": msg,
                "is_admin": True,
            }))

            # Save message
            await self.save_message(receiver_id, msg, True)

        # ===========================================================
        # 🧩 USER → ADMIN
        # ===========================================================
        else:
            # Broadcast message to admin
            await self.channel_layer.group_send(
                "support_room",
                {
                    "type": "chat_message",
                    "sender": self.user.username,
                    "message": msg,
                    "is_admin": False,
                }
            )

            # Save message
            await self.save_message(self.user.id, msg, False)

            # 🔔 Notify admin in real-time + highlight user in Recent Chats
            await self.channel_layer.group_send(
                "support_room",
                {
                    "type": "notify_admin",
                    "sender": self.user.username,
                    "message": msg,
                    "user_id": self.user.id,
                    "new_user": self.user.id not in connected_users  # highlight new users
                }
            )

    # ===========================================================
    # 🔔 WebSocket Event Handlers
    # ===========================================================
    async def chat_message(self, event):
        await self.send(text_data=json.dumps(event))

    async def notify_admin(self, event):
        """Send real-time popup + sidebar update to admin"""
        if self.user.is_superuser:
            await self.send(text_data=json.dumps({
                "type": "notification",
                "title": "💬 New Support Message",
                "sender": event["sender"],
                "message": event["message"],
                "user_id": event["user_id"],
                "new_user": event["new_user"]
            }))

    async def update_active_users(self):
        """Broadcast list of connected users"""
        users = [{"id": uid, "username": info["username"]} for uid, info in connected_users.items()]
        await self.channel_layer.group_send(
            "support_room",
            {"type": "user_list", "users": users}
        )

    async def user_list(self, event):
        await self.send(text_data=json.dumps({"type": "user_list", "users": event["users"]}))

    async def send_admin_status(self):
        await self.send(text_data=json.dumps({"type": "admin_status", "status": admin_connected}))

    async def notify_admin_status(self):
        await self.channel_layer.group_send(
            "support_room",
            {"type": "admin_status_broadcast", "status": admin_connected}
        )

    async def admin_status_broadcast(self, event):
        await self.send(text_data=json.dumps({
            "type": "admin_status",
            "status": event["status"]
        }))

    # ===========================================================
    # 🧱 Database-safe Operations
    # ===========================================================
    @database_sync_to_async
    def save_message(self, user_id, message, is_admin):
        """Save message safely"""
        user = User.objects.filter(id=user_id).first()
        if user:
            SupportMessage.objects.create(user=user, message=message, is_admin=is_admin)

    @database_sync_to_async
    def get_recent_messages(self):
        """Return latest 50 messages for admin dashboard"""
        return list(
            SupportMessage.objects.select_related("user")
            .order_by("id")
            .all()[:50]
        )

    @database_sync_to_async
    def get_chat_history(self, user_id):
        """Return chat history between admin and given user"""
        return list(
            SupportMessage.objects
            .select_related("user")
            .filter(user_id=user_id)
            .order_by("id")
        )

    @database_sync_to_async
    def search_users(self, query):
        """Admin user search"""
        return list(
            User.objects.filter(username__icontains=query)
            .values("id", "username")[:10]
        )

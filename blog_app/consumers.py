
import json
from channels.generic.websocket import AsyncWebsocketConsumer
from asgiref.sync import sync_to_async
from django.utils import timezone
from django.contrib.auth.models import User
from channels.layers import get_channel_layer
from .models import ChatMessage, Notification


class ChatConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        """Connect a user to a chat room."""
        self.room_name = self.scope["url_route"]["kwargs"]["room_name"]
        self.room_group_name = f"chat_{self.room_name}"
        self.user = self.scope["user"]

        await self.channel_layer.group_add(self.room_group_name, self.channel_name)

        # ✅ Add global chat users to global notification group
        if self.room_name in ["💬 Global Chat", "Global Chat"]:
            await self.channel_layer.group_add("notifications_global", self.channel_name)

        await self.accept()
        print(f"💬 Connected: {self.user.username} → {self.room_group_name}")

    async def disconnect(self, close_code):
        """Remove user from all groups on disconnect."""
        await self.channel_layer.group_discard(self.room_group_name, self.channel_name)

        # ✅ Remove from global notifications if needed
        if self.room_name in ["💬 Global Chat", "Global Chat"]:
            await self.channel_layer.group_discard("notifications_global", self.channel_name)

    async def receive(self, text_data):
        """Handles sending messages for both Global and Private chat."""
        data = json.loads(text_data)
        message = data["message"]
        user = self.user
        room_name = self.room_name

        # ✅ Save chat message to DB
        await sync_to_async(ChatMessage.objects.create)(
            user=user, message=message, room_name=room_name
        )

        # ✅ Broadcast to everyone in this chat room
        await self.channel_layer.group_send(
            self.room_group_name,
            {
                "type": "chat_message",
                "message": message,
                "username": user.username,
            },
        )

        # ✅ Private Chat Notification
        if room_name.lower().startswith("private_"):
            await self._create_private_notification(room_name, user, message)

        # ✅ Global Chat Notification
        elif room_name in ["💬 Global Chat", "Global Chat"]:
            await self._create_global_notification(user, message)

    async def chat_message(self, event):
        """Send message to WebSocket"""
        await self.send(text_data=json.dumps({
            "message": event["message"],
            "username": event["username"],
        }))

    # --------------------------------------------------
    # 🔔 PRIVATE CHAT NOTIFICATION
    # --------------------------------------------------
    async def _create_private_notification(self, room_name, sender, message):
        """Create and push live notification for a private chat."""
        parts = room_name.split("_")
        if len(parts) >= 3:
            sender_id, receiver_id = parts[-2], parts[-1]
            receiver = await sync_to_async(User.objects.get)(id=receiver_id)

            notif = await sync_to_async(Notification.objects.create)(
                user=receiver,
                title="💬 Private Chat",
                message=f"{sender.username}: {message[:60]}",
                notification_type="chat",
                is_read=False,
            )

            # 🟢 Push live to receiver
            channel_layer = get_channel_layer()
            await channel_layer.group_send(
                f"notifications_{receiver.id}",
                {
                    "type": "send_notification",
                    "title": notif.title,
                    "message": notif.message,
                    "time": timezone.localtime(notif.created_at).strftime("%d-%b-%Y %I:%M %p"),
                },
            )
            print(f"📨 Private notification sent to {receiver.username}: {notif.message}")

    # --------------------------------------------------
    # 🌍 GLOBAL CHAT NOTIFICATION
    # --------------------------------------------------
    async def _create_global_notification(self, sender, message):
        """Create and broadcast Global Chat notification."""
        notif_text = f"{sender.username}: {message[:60]}"

        # Save one notification per user (except sender)
        all_users = await sync_to_async(list)(User.objects.exclude(id=sender.id))
        for u in all_users:
            await sync_to_async(Notification.objects.create)(
                user=u,
                title="🌍 Global Chat",
                message=notif_text,
                notification_type="global_chat",
                is_read=False,
            )

        # 🌐 Broadcast to everyone listening to notifications_global
        await self.channel_layer.group_send(
            "notifications_global",
            {
                "type": "send_notification",
                "title": "🌍 Global Chat",
                "message": notif_text,
                "time": timezone.localtime(timezone.now()).strftime("%d-%b-%Y %I:%M %p"),
            },
        )

        print(f"🌍 Global notification sent: {notif_text}")
# =================================================================================================================
# ======================================================ai chat====================================================
import json, time
import google.generativeai as genai
from django.conf import settings
from channels.generic.websocket import AsyncWebsocketConsumer
from asgiref.sync import sync_to_async
from .models import AIChatMessage, AIChatSettings, AIUserControl

# ✅ Configure Gemini API
genai.configure(api_key=settings.GEMINI_API_KEY)
model = genai.GenerativeModel("models/gemini-2.5-flash")


class AIChatConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        """When a user connects to the AI Chat WebSocket"""
        self.user = self.scope["user"]
        self.room_group_name = "ai_chat_room"
        await self.channel_layer.group_add(self.room_group_name, self.channel_name)
        await self.accept()

    async def disconnect(self, close_code):
        """When user disconnects"""
        await self.channel_layer.group_discard(self.room_group_name, self.channel_name)

    async def receive(self, text_data):
        """Handle incoming messages and AI responses"""
        try:
            data = json.loads(text_data)
            user_message = data.get("message", "").strip()
            typing_flag = data.get("typing")

            # 🟢 Handle typing indicator
            if typing_flag is not None:
                await self.channel_layer.group_send(
                    self.room_group_name,
                    {"type": "typing_indicator", "typing": typing_flag},
                )
                return

            # 🚫 Ignore empty messages
            if not user_message:
                return

            # 💾 Save user message to DB
            await sync_to_async(AIChatMessage.objects.create)(
                user=self.user,
                role="user",
                message=user_message,
            )

            # =====================================================
            # 🧩 PERMISSION CHECKS (Admin Global + Per User)
            # =====================================================

            # 🔹 1. Check global AI setting
            settings_obj, _ = await sync_to_async(AIChatSettings.objects.get_or_create)(id=1)
            if not settings_obj.auto_response_enabled:
                await self.send(text_data=json.dumps({
                    "role": "assistant",
                    "username": "AI Assistant",
                    "message": "🚫 AI responses are globally disabled by the admin.",
                    "timestamp": time.strftime("%Y-%m-%d %H:%M"),
                }))
                return

            # 🔹 2. Check individual user permission
            user_control, _ = await sync_to_async(AIUserControl.objects.get_or_create)(user=self.user)
            if not user_control.ai_enabled:
                await self.send(text_data=json.dumps({
                    "role": "assistant",
                    "username": "AI Assistant",
                    "message": "⚠️ Your AI access has been disabled by the admin.",
                    "timestamp": time.strftime("%Y-%m-%d %H:%M"),
                }))
                return

            # =====================================================
            # 🧠 Generate AI Response
            # =====================================================

            # 🕒 Start response timer
            start = time.time()

            # Generate AI reply using Gemini
            response = await sync_to_async(model.generate_content)(user_message)
            ai_text = response.text or "⚠️ (empty response)"

            # 🕒 End timer
            end = time.time()
            response_time = round(end - start, 2)

            # 💾 Save AI reply
            await sync_to_async(AIChatMessage.objects.create)(
                user=self.user,
                role="assistant",
                message=ai_text,
                response_time=response_time,
            )

            # ⏱ Update total usage time for the user
            user_control.total_usage_time += response_time
            await sync_to_async(user_control.save)()

            # ✅ Broadcast AI reply to all users
            await self.channel_layer.group_send(
                self.room_group_name,
                {
                    "type": "chat_message",
                    "role": "assistant",
                    "username": "AI Assistant",
                    "message": ai_text,
                    "response_time": response_time,
                    "timestamp": time.strftime("%Y-%m-%d %H:%M"),
                },
            )

        except Exception as e:
            await self.send(text_data=json.dumps({
                "role": "assistant",
                "username": "System",
                "message": f"⚠️ Error: {str(e)}",
            }))

    async def chat_message(self, event):
        """Send broadcast chat messages to frontend"""
        await self.send(text_data=json.dumps(event))

    async def typing_indicator(self, event):
        """Send typing indicator updates"""
        await self.send(text_data=json.dumps({"typing": event["typing"]}))




# # blog_app/routing.py
# from django.urls import re_path
# from . import consumers, consumers_notifications

# websocket_urlpatterns = [
#     re_path(r"ws/chat/(?P<room_name>\w+)/$", consumers.ChatConsumer.as_asgi()),
#     re_path(r"ws/notifications/$", consumers_notifications.NotificationConsumer.as_asgi()),
# ]

# blog_app/routing.py
# blog_app/routing.py
from django.urls import re_path
from . import consumers, consumers_notifications, consumers_support

websocket_urlpatterns = [
    # 💬 Chat rooms (global + private)
    re_path(r"ws/chat/(?P<room_name>[^/]+)/$", consumers.ChatConsumer.as_asgi()),

    # 🔔 Notifications — both general and per-user
    re_path(r"ws/notifications/$", consumers_notifications.NotificationConsumer.as_asgi()),
    re_path(r"ws/notifications/(?P<user_id>\d+)/$", consumers_notifications.NotificationConsumer.as_asgi()),

    # 🆘 Support chat (user ↔ admin)
    re_path(r"ws/support/$", consumers_support.SupportConsumer.as_asgi()),
    re_path("ws/ai_chat/", consumers.AIChatConsumer.as_asgi()),
    
]

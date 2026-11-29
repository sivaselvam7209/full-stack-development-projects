"""
Project-wide WebSocket routes. Add each app's `websocket_urlpatterns` here.
"""

from blog_app.routing import websocket_urlpatterns as blog_websocket_urlpatterns

websocket_urlpatterns = [
    *blog_websocket_urlpatterns,
]

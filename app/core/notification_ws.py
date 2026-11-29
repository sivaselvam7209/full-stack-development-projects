import asyncio
import logging
from fastapi import WebSocket

logger = logging.getLogger(__name__)


class NotificationConnectionManager:
    """
    Tracks connected admin browsers and pushes new notifications to them instantly.

    Notification creation happens inside sync request handlers (sync SQLAlchemy
    session, runs in FastAPI's threadpool) — broadcast_sync() bridges that sync
    code onto the main asyncio event loop where the websocket connections live.
    """

    def __init__(self):
        self._connections: list[WebSocket] = []
        self._loop: asyncio.AbstractEventLoop | None = None

    def set_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self._connections.append(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        if websocket in self._connections:
            self._connections.remove(websocket)

    async def _broadcast(self, message: dict) -> None:
        dead = []
        for conn in list(self._connections):
            try:
                await conn.send_json(message)
            except Exception:
                dead.append(conn)
        for d in dead:
            self.disconnect(d)

    def broadcast_sync(self, message: dict) -> None:
        if not self._loop or not self._connections:
            return
        try:
            asyncio.run_coroutine_threadsafe(self._broadcast(message), self._loop)
        except Exception:
            logger.exception("Failed to broadcast notification over websocket")


manager = NotificationConnectionManager()

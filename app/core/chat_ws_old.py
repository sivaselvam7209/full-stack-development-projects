from collections import defaultdict

from fastapi import WebSocket


class ChatConnectionManager:
    """Two kinds of live channels:

    - rooms: one per conversation, for the open chat thread (messages, typing, reads).
    - inboxes: one per signed-in (role, id), so a user's chat badge and
      conversation list update the instant a message lands in ANY of their
      conversations — even ones they don't have open.
    """

    def __init__(self):
        self._rooms: dict[int, set[WebSocket]] = defaultdict(set)
        self._inboxes: dict[tuple[str, int], set[WebSocket]] = defaultdict(set)

    async def connect(self, conversation_id: int, websocket: WebSocket) -> None:
        await websocket.accept()
        self._rooms[conversation_id].add(websocket)

    def disconnect(self, conversation_id: int, websocket: WebSocket) -> None:
        room = self._rooms.get(conversation_id)
        if not room:
            return
        room.discard(websocket)
        if not room:
            self._rooms.pop(conversation_id, None)

    async def broadcast(self, conversation_id: int, payload: dict, exclude: WebSocket | None = None) -> None:
        dead = []
        for connection in list(self._rooms.get(conversation_id, set())):
            if connection is exclude:
                continue
            try:
                await connection.send_json(payload)
            except Exception:
                dead.append(connection)
        for connection in dead:
            self.disconnect(conversation_id, connection)

    async def connect_inbox(self, key: tuple[str, int], websocket: WebSocket) -> None:
        await websocket.accept()
        self._inboxes[key].add(websocket)

    def disconnect_inbox(self, key: tuple[str, int], websocket: WebSocket) -> None:
        sockets = self._inboxes.get(key)
        if not sockets:
            return
        sockets.discard(websocket)
        if not sockets:
            self._inboxes.pop(key, None)

    async def notify_inboxes(self, keys: list[tuple[str, int]], payload: dict) -> None:
        for key in keys:
            dead = []
            for connection in list(self._inboxes.get(key, set())):
                try:
                    await connection.send_json(payload)
                except Exception:
                    dead.append(connection)
            for connection in dead:
                self.disconnect_inbox(key, connection)


chat_manager = ChatConnectionManager()

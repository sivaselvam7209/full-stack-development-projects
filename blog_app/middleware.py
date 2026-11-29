import time
from django.utils import timezone
from django.db import OperationalError, transaction, connections
from .models import ActiveUser

class ActiveUserMiddleware:
    """Middleware to safely track last active user time without DB locking."""
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)

        if request.user.is_authenticated:
            try:
                with transaction.atomic():
                    ActiveUser.objects.update_or_create(
                        user=request.user,
                        defaults={'last_seen': timezone.now()}
                    )
            except OperationalError:
                # If DB is locked, just skip update (no crash)
                print("⚠️ Skipped ActiveUser update due to DB lock")
                for conn in connections.all():
                    conn.close()
                time.sleep(0.2)

        return response

"""
Celery app. Start a worker with:  celery -A auth_project worker -l info
(on Windows add `--pool=solo`).
"""

import os

from celery import Celery

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "auth_project.settings")

app = Celery("auth_project")
# Read every CELERY_* setting from Django settings.
app.config_from_object("django.conf:settings", namespace="CELERY")
app.autodiscover_tasks()


@app.task(bind=True, ignore_result=True)
def debug_task(self):
    print(f"Request: {self.request!r}")

"""Test bootstrap: isolate env BEFORE any app import (eager Celery, tmp data)."""
import os
import tempfile

_TMP = tempfile.mkdtemp(prefix="melodia-test-")
os.environ["MELODIA_DATA_DIR"] = _TMP
os.environ["MELODIA_CELERY_TASK_ALWAYS_EAGER"] = "true"
os.environ["MELODIA_MAKE_MP3"] = "false"
os.environ["MELODIA_LLM_PROVIDER_ORDER"] = "offline"

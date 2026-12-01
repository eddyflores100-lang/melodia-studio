.PHONY: help install-backend install-frontend dev-api dev-worker dev demo test docker-up docker-down clean

help:
	@echo "MelodIA Studio"
	@echo "  make install-backend   pip install core requirements (into a venv recommended)"
	@echo "  make install-frontend  npm install + build the React studio"
	@echo "  make dev-api           run API+UI on :8000 (needs Redis for queueing)"
	@echo "  make dev-worker        run the Celery audio worker"
	@echo "  make demo              run EVERYTHING in one process, no Redis needed (eager mode)"
	@echo "  make test              backend pytest suite"
	@echo "  make docker-up         docker compose up --build (api + worker + redis)"
	@echo "  make docker-down       stop the stack"

install-backend:
	pip install -r backend/requirements.txt

install-frontend:
	cd frontend && npm install && npm run build

dev-api:
	cd backend && uvicorn app.main:app --reload --port 8000

dev-worker:
	cd backend && celery -A app.celery_app.celery_app worker -Q audio -l info --concurrency=1

demo:
	cd backend && MELODIA_CELERY_TASK_ALWAYS_EAGER=true MELODIA_MAKE_MP3=false \
		uvicorn app.main:app --port 8000
	@echo "Open http://localhost:8000 — tasks run in-process, no Redis required."

test:
	cd backend && python -m pytest

docker-up:
	docker compose up --build -d
	@echo "Open http://localhost:8000"

docker-down:
	docker compose down

clean:
	rm -rf data frontend/node_modules backend/.pytest_cache backend/tests/_out_*.wav
	find . -name "__pycache__" -type d -exec rm -rf {} + 2>/dev/null || true

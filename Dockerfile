# Swapify - single stage image, no build step, no third-party dependencies
FROM python:3.12-slim

WORKDIR /app
COPY . /app

ENV PORT=8000 \
    SWAPIFY_DB=/data/swapify.db \
    PYTHONUNBUFFERED=1

VOLUME ["/data"]
EXPOSE 8000

# seed the database on first boot, then serve the app
CMD ["sh", "-c", "python backend/seed.py || true; python backend/server.py"]

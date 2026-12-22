# ---- builder: compilers and dev headers live only here ----
FROM python:3.13-slim AS builder

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc \
    libpq-dev \
    && rm -rf /var/lib/apt/lists/*

# Install uv directly from official Astral binary
COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /bin/

# Dependencies first so this layer caches until pyproject/uv.lock change
COPY pyproject.toml uv.lock* /app/
RUN uv sync --no-dev --no-install-project

# Source, then install the project itself into the same venv
COPY . /app
RUN uv sync --no-dev


# ---- runtime: venv + source only, no compilers ----
FROM python:3.13-slim AS runtime

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    libpq5 \
    && rm -rf /var/lib/apt/lists/*

# uv kept so `uv run python scripts/seed.py` works; NO_SYNC stops it trying to build anything
COPY --from=builder /bin/uv /bin/uvx /bin/
ENV PATH="/app/.venv/bin:$PATH" UV_NO_SYNC=1

# Same /app path as the builder, so the venv's absolute paths stay valid
COPY --from=builder /app /app

EXPOSE 8000

# One worker only: the Telegram poller runs inside the app, and two would compete for /start
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]

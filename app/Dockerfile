FROM python:3.13-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

RUN apt-get update && apt-get install -y \
    gcc \
    libpq-dev \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .

RUN pip install --no-cache-dir -r requirements.txt

# SeShat RAG layer (app/ai): CPU-only PyTorch, multilingual embeddings, FAISS.
# docker-compose builds with INSTALL_RAG=true; a plain build keeps the
# original dependency footprint.
ARG INSTALL_RAG=false
COPY requirements-rag.txt .
RUN if [ "$INSTALL_RAG" = "true" ]; then \
    pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu && \
    pip install --no-cache-dir -r requirements-rag.txt; \
    fi

COPY . .

EXPOSE 8000

CMD ["uvicorn","app.main:app","--host","0.0.0.0","--port","8000","--workers","1","--log-level","debug","--access-log"]
"""Index public knowledge without importing app.main or changing SQL data.

Run from the backend root: python -m scripts.index_ai_knowledge
For one refresh process: python -m scripts.index_ai_knowledge --watch
"""
import argparse
import json
import logging
import os
import time
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--env-file", type=Path, default=Path(__file__).resolve().parents[1] / ".env")
    parser.add_argument("--watch", action="store_true")
    parser.add_argument("--interval", type=int, default=300)
    args = parser.parse_args()
    if args.interval < 60:
        parser.error("Refresh interval must be at least 60 seconds")
    from dotenv import load_dotenv
    load_dotenv(args.env_file)
    from sqlalchemy.orm import Session
    from app.ai.config import RagSettings
    from app.ai.embeddings import get_embedder
    from app.ai.knowledge import load_documents, load_file_documents, source_engine
    from app.ai.vector_store import publish

    url = (os.getenv("RAG_DATABASE_URL") or os.getenv("DATABASE_URL", "")).strip()
    if not url:
        parser.error("Set DATABASE_URL for the read-only source connection")
    settings = RagSettings.from_env()
    engine = source_engine(url)
    embedder = get_embedder(settings)
    try:
        while True:
            try:
                with Session(engine) as db:
                    documents = load_documents(db)
                documents += load_file_documents(settings.document_dir)
                print(json.dumps(publish(settings, documents, embedder)), flush=True)
            except Exception as error:
                logging.error("RAG indexing failed: %s (previous snapshot retained)", type(error).__name__)
                if not args.watch:
                    raise SystemExit(1) from None
            if not args.watch:
                break
            time.sleep(args.interval)
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()

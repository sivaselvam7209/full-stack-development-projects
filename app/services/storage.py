"""
Where iCruise keeps uploaded files and generated media: the local disk
(default — local development) or an S3 bucket (the AWS server:
STORAGE_BACKEND=s3).

Paths stay exactly what the database already stores — "/api/uploads/…",
"uploads/…", "media/etickets/…" — and map to the same key in the bucket
("uploads/…", "media/…"). Nothing stored needs changing, and the URLs the pages
use keep working: in S3 mode the backend answers them itself, streaming
each file from the bucket — one trip for the browser (a redirect to S3 cost a
second trip plus a new secure connection: ~1 s more per file from India to
us-west-2), while the server reaches S3 inside AWS in milliseconds. Video
seeking works (range requests); uploads/… are cached by the browser for a day
(their URLs never change, unlike signed S3 links). The bucket stays private.
S3_REDIRECT=true sends uploads/… to a signed S3 link instead (e.g. once a CDN
sits in front of the bucket).

Settings (.env / ICRUISE_ENV):
  STORAGE_BACKEND   local (default) | s3
  S3_BUCKET         the bucket's name
  S3_REGION         e.g. us-west-2 (default: AWS_REGION / AWS_DEFAULT_REGION)
  S3_PREFIX         optional key prefix, e.g. "test/" to share a bucket
  S3_URL_EXPIRES    seconds a signed link stays valid (default 3600)
  S3_REDIRECT       true: answer uploads/… with a redirect to a signed S3 link
                    (default: stream them through the server)
  credentials       boto3's usual lookup: the EC2 instance role (recommended)
                    or AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY
"""
import logging
import mimetypes
import os
import tempfile
from typing import Optional

logger = logging.getLogger(__name__)

ROOTS = ("uploads", "media")
UPLOAD_CACHE = "public, max-age=86400"   # uploads/… names never change — a day in the browser

# Folders the app files into — made on startup when missing (ensure_folders)
FOLDERS = (
    "uploads/cruise_images", "uploads/cruises", "uploads/profiles", "uploads/requests",
    "uploads/travel_styles", "uploads/video", "media/etickets", "media/etickets/pdf",
)


def ensure_folders() -> list:
    """Make sure every folder in FOLDERS exists — on the disk, or in the bucket
    as the empty "folder/" marker the S3 console's "Create folder" makes.
    What's already there is left as it is. Returns the folders it created;
    best-effort (a failure is logged, never stops the app)."""
    made = []
    for folder in FOLDERS:
        try:
            if s3_enabled():
                marker = _prefix() + folder + "/"
                try:
                    client().head_object(Bucket=_bucket(), Key=marker)
                    continue
                except Exception as e:
                    if not _missing(e):
                        raise
                client().put_object(Bucket=_bucket(), Key=marker, Body=b"")
                made.append(folder)
            elif not os.path.isdir(folder):
                os.makedirs(folder, exist_ok=True)
                made.append(folder)
        except Exception:
            logger.exception("Couldn't create the storage folder %s", folder)
    return made


def s3_enabled() -> bool:
    return os.getenv("STORAGE_BACKEND", "local").strip().lower() == "s3" and bool(_bucket())


def _bucket() -> str:
    return (os.getenv("S3_BUCKET") or "").strip()


def _prefix() -> str:
    prefix = (os.getenv("S3_PREFIX") or "").strip().strip("/")
    return f"{prefix}/" if prefix else ""


def client():
    """The S3 client (boto3 is only needed in S3 mode; tests replace this)."""
    import boto3
    from botocore.config import Config
    region = (os.getenv("S3_REGION") or os.getenv("AWS_REGION") or os.getenv("AWS_DEFAULT_REGION") or "").strip()
    # SigV4 signed links on the bucket's own regional address (what every region accepts)
    return boto3.client("s3", region_name=region or None,
                        config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}))


def key(path) -> Optional[str]:
    """"/api/uploads/x.jpg", "uploads\\x.jpg", "media/etickets/…" → "uploads/x.jpg" /
    "media/etickets/…"; None for anything outside uploads/ and media/ (or "..")."""
    text = str(path or "").replace("\\", "/").strip().lstrip("/")
    if text.startswith("api/"):
        text = text[4:]
    parts = [p for p in text.split("/") if p not in ("", ".")]
    if not parts or parts[0] not in ROOTS or ".." in parts or len(parts) < 2:
        return None
    return "/".join(parts)


def _content_type(name: str) -> str:
    return mimetypes.guess_type(name)[0] or "application/octet-stream"


def save(path, data: bytes, content_type: Optional[str] = None) -> str:
    """Store the file under the path the database keeps; returns its key."""
    k = key(path)
    if not k:
        raise ValueError(f"Not a storage path: {path!r}")
    if s3_enabled():
        extra = {"CacheControl": UPLOAD_CACHE} if k.startswith("uploads/") else {}
        client().put_object(Bucket=_bucket(), Key=_prefix() + k, Body=data,
                            ContentType=content_type or _content_type(k), **extra)
        return k
    os.makedirs(os.path.dirname(k), exist_ok=True)
    fd, partial = tempfile.mkstemp(dir=os.path.dirname(k), prefix=".part-")
    try:   # never a half-written file under the real name
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        os.replace(partial, k)
    except Exception:
        if os.path.exists(partial):
            os.remove(partial)
        raise
    return k


CRUISE_IMAGE_DIR = "uploads/cruise_images"


def save_cruise_image(filename: str, data: bytes, content_type: Optional[str] = None) -> str:
    """A cruise photo (admin / partner add & edit, partner change requests) goes
    in uploads/cruise_images/ — on the disk or in the bucket; returns the URL the
    database keeps ("/api/uploads/cruise_images/<file>"). Photos saved earlier
    straight under uploads/ keep their own URLs."""
    save(f"{CRUISE_IMAGE_DIR}/{filename}", data, content_type)
    return f"/api/{CRUISE_IMAGE_DIR}/{filename}"


def read(path) -> Optional[bytes]:
    """The file's bytes, or None when it isn't there."""
    k = key(path)
    if not k:
        return None
    if s3_enabled():
        try:
            return client().get_object(Bucket=_bucket(), Key=_prefix() + k)["Body"].read()
        except Exception as e:
            if _missing(e):
                return None
            raise
    if not os.path.isfile(k):
        return None
    with open(k, "rb") as f:
        return f.read()


def exists(path) -> bool:
    k = key(path)
    if not k:
        return False
    if s3_enabled():
        try:
            client().head_object(Bucket=_bucket(), Key=_prefix() + k)
            return True
        except Exception as e:
            if _missing(e):
                return False
            raise
    return os.path.isfile(k)


def delete(path) -> bool:
    """Remove the file; True when it was there."""
    k = key(path)
    if not k:
        return False
    if s3_enabled():
        if not exists(k):
            return False
        client().delete_object(Bucket=_bucket(), Key=_prefix() + k)
        return True
    if os.path.isfile(k):
        os.remove(k)
        return True
    return False


def list_keys(prefix: str) -> list:
    """Every stored file under prefix ("media/etickets/") — disk or bucket."""
    k = key(prefix.rstrip("/") + "/x")
    if not k:
        return []
    folder = k[:-1]
    if s3_enabled():
        keys = []
        for page in client().get_paginator("list_objects_v2").paginate(Bucket=_bucket(), Prefix=_prefix() + folder):
            for item in page.get("Contents") or []:
                name = item["Key"][len(_prefix()):]
                if not name.endswith("/"):
                    keys.append(name)
        return keys
    found = []
    for root, _, files in os.walk(folder.rstrip("/")):
        for name in files:
            found.append(os.path.join(root, name).replace("\\", "/"))
    return found


def _code(error) -> str:
    return str(((getattr(error, "response", None) or {}).get("Error") or {}).get("Code") or "")


def _missing(error) -> bool:
    return _code(error) in {"404", "NoSuchKey", "NotFound"}


def _file_headers(meta: dict, cache: str) -> dict:
    headers = {"Cache-Control": cache, "Accept-Ranges": "bytes"}
    if meta.get("ContentLength") is not None:
        headers["Content-Length"] = str(meta["ContentLength"])
    if meta.get("ETag"):
        headers["ETag"] = meta["ETag"]
    modified = meta.get("LastModified")
    if modified is not None and hasattr(modified, "astimezone"):
        from datetime import timezone
        from email.utils import format_datetime
        try:   # boto3 dates use dateutil's tzutc, which usegmt refuses — convert to timezone.utc first
            headers["Last-Modified"] = format_datetime(modified.astimezone(timezone.utc), usegmt=True)
        except Exception:
            pass   # an optional header: never fail the file over it
    return headers


def response(path, method: str = "GET", range_header: Optional[str] = None):
    """S3 mode: the HTTP answer for a stored file's URL — the file streamed from
    the bucket (see the module notes); range requests answered 206 (video
    seeking), HEAD with the headers only."""
    from fastapi.responses import JSONResponse, RedirectResponse, Response, StreamingResponse

    k = key(path)
    if not k:
        return JSONResponse({"detail": "Not Found"}, status_code=404)
    uploads = k.startswith("uploads/")
    if uploads and os.getenv("S3_REDIRECT", "").strip().lower() in {"1", "true", "yes", "on"}:
        url = client().generate_presigned_url(
            "get_object", Params={"Bucket": _bucket(), "Key": _prefix() + k},
            ExpiresIn=int(os.getenv("S3_URL_EXPIRES", "3600") or 3600))
        return RedirectResponse(url, status_code=307, headers={"Cache-Control": "private, max-age=600"})

    cache = UPLOAD_CACHE if uploads else "no-cache"   # media/… (e-tickets) can be saved again
    params = {"Bucket": _bucket(), "Key": _prefix() + k}
    try:
        if method == "HEAD":
            head = client().head_object(**params)
            return Response(status_code=200, media_type=head.get("ContentType") or _content_type(k),
                            headers=_file_headers(head, cache))
        if range_header and range_header.strip().lower().startswith("bytes="):
            params["Range"] = range_header.strip()
        obj = client().get_object(**params)
    except Exception as e:
        if _missing(e):
            return JSONResponse({"detail": "Not Found"}, status_code=404)
        if _code(e) == "InvalidRange":
            return Response(status_code=416, headers={"Content-Range": "bytes */*"})
        raise
    headers = _file_headers(obj, cache)
    status = 200
    if obj.get("ContentRange"):
        headers["Content-Range"] = obj["ContentRange"]
        status = 206
    return StreamingResponse(obj["Body"].iter_chunks(chunk_size=256 * 1024), status_code=status,
                             media_type=obj.get("ContentType") or _content_type(k), headers=headers)

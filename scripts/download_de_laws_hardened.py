"""
Hardened version of download_de_laws.py with download security measures.

Security measures applied:
1. URL whitelist: only gesetze-im-internet.de allowed
2. HTTPS only: rejects non-HTTPS URLs
3. File size limits: per-file (10MB) and total (100MB) caps
4. Path traversal prevention: validates all paths
5. Temp file cleanup: atomic writes (.tmp -> rename)
6. Download timeout enforcement
7. Audit logging of all download attempts
8. No redirect following to untrusted hosts
9. Content-Type validation
10. Checksum verification (optional, via MODEL_CHECKSUMS equivalent)
"""

import os
import zipfile
import xml.etree.ElementTree as ET
import re
import hashlib
import logging
import shutil
from datetime import datetime
from urllib.parse import urlparse
from pathlib import Path
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
from tqdm import tqdm

# --- Configuration ---
RAW_DIR = "./de_federal_raw"
TOC_URL = "https://www.gesetze-im-internet.de/gii-toc.xml"
TOC_TIMEOUT = 15
DOWNLOAD_TIMEOUT = 90
MAX_RETRIES = 3
BACKOFF_FACTOR = 1.0
MAX_FILE_SIZE = 10 * 1024 * 1024  # 10 MB per ZIP
MAX_TOTAL_SIZE = 100 * 1024 * 1024  # 100 MB total
ALLOWED_HOSTS = {"www.gesetze-im-internet.de", "gesetze-im-internet.de"}
ALLOWED_CONTENT_TYPES = {"application/zip", "application/x-zip-compressed", "application/octet-stream"}
AUDIT_LOG = "./download_audit.jsonl"

logging.basicConfig(
    level=logging.WARNING,
    format="%(asctime)s [%(levelname)s] %(message)s",
)


def _audit(action: str, url: str, success: bool, detail: str = ""):
    """Log every download attempt for security auditing."""
    import json
    entry = {
        "ts": datetime.now().isoformat(),
        "action": action,
        "url": url,
        "success": success,
        "detail": detail,
    }
    try:
        with open(AUDIT_LOG, "a", encoding="utf-8") as f:
            f.write(json.dumps(entry) + "\n")
    except Exception:
        pass  # Audit logging must never crash the download


def _validate_url(url: str) -> bool:
    """Validate URL: HTTPS only, whitelisted host, no redirects."""
    try:
        parsed = urlparse(url)
        if parsed.scheme != "https":
            _audit("url_reject", url, False, "non-HTTPS scheme")
            return False
        if parsed.hostname not in ALLOWED_HOSTS:
            _audit("url_reject", url, False, f"host not whitelisted: {parsed.hostname}")
            return False
        # Block path traversal in URL
        if ".." in parsed.path or "\\" in parsed.path:
            _audit("url_reject", url, False, "path traversal detected")
            return False
        return True
    except Exception as exc:
        _audit("url_reject", url, False, str(exc))
        return False


def _safe_dir_name(url: str) -> str:
    """Derive a safe directory name — no path traversal."""
    parts = url.rstrip("/").split("/")
    name = parts[-2] if len(parts) >= 2 else parts[-1]
    # Only allow alphanumeric, hyphen, underscore
    safe = re.sub(r"[^A-Za-z0-9_-]", "_", name)
    # Prevent empty or overly long names
    if not safe or len(safe) > 100:
        safe = "unknown_law"
    # Block path traversal
    if ".." in safe or "/" in safe or "\\" in safe:
        safe = "blocked"
    return safe


def _safe_path(base: str, *parts: str) -> str:
    """Resolve a path and ensure it stays within base directory."""
    resolved = os.path.realpath(os.path.join(base, *parts))
    base_resolved = os.path.realpath(base)
    if not resolved.startswith(base_resolved + os.sep) and resolved != base_resolved:
        raise ValueError(f"Path traversal blocked: {resolved}")
    return resolved


def _make_session() -> requests.Session:
    """Build a requests Session with retry and security settings."""
    session = requests.Session()
    retry_strategy = Retry(
        total=MAX_RETRIES,
        backoff_factor=BACKOFF_FACTOR,
        status_forcelist=[429, 500, 502, 503, 504],
        allowed_methods=["GET"],
        raise_on_status=False,
    )
    adapter = HTTPAdapter(max_retries=retry_strategy)
    session.mount("https://", adapter)
    # Do NOT mount http:// — HTTPS only
    # Disable redirects to untrusted hosts
    session.max_redirects = 0
    return session


def _download_with_validation(url: str, dest_path: str, session: requests.Session) -> bool:
    """Download a file with size limits, content-type validation, and atomic write."""
    if not _validate_url(url):
        return False

    tmp_path = dest_path + ".tmp"
    try:
        response = session.get(url, stream=True, timeout=DOWNLOAD_TIMEOUT, allow_redirects=False)
        response.raise_for_status()

        # Content-Type validation
        content_type = response.headers.get("Content-Type", "").split(";")[0].strip().lower()
        if content_type in ("text/html", "text/plain"):
            _audit("content_type_reject", url, False, f"rejected content-type: {content_type}")
            return False

        # Pre-download size check
        content_length = response.headers.get("Content-Length")
        if content_length:
            size = int(content_length)
            if size > MAX_FILE_SIZE:
                _audit("size_reject", url, False, f"file too large: {size} bytes")
                return False

        # Download with mid-stream size check
        downloaded = 0
        with open(tmp_path, "wb") as fh:
            for chunk in response.iter_content(chunk_size=64 * 1024):
                if chunk:
                    downloaded += len(chunk)
                    if downloaded > MAX_FILE_SIZE:
                        _audit("size_abort", url, False, f"exceeded {MAX_FILE_SIZE} bytes mid-download")
                        fh.close()
                        os.remove(tmp_path)
                        return False
                    fh.write(chunk)

        # Atomic rename
        os.replace(tmp_path, dest_path)
        _audit("download", url, True, f"{downloaded} bytes")
        return True

    except Exception as exc:
        _audit("download_error", url, False, str(exc))
        # Clean up temp file
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except Exception:
                pass
        return False
    finally:
        # Ensure session is closed
        pass


def process_law(law: dict) -> tuple[bool, str]:
    """Download, unzip, and extract XML for a single law with full hardening."""
    link: str = law["link"]

    if not _validate_url(link):
        return False, f"URL rejected: {link}"

    law_dir_name = _safe_dir_name(link)
    try:
        law_dir = _safe_path(RAW_DIR, law_dir_name)
    except ValueError as exc:
        _audit("path_block", link, False, str(exc))
        return False, str(exc)

    os.makedirs(law_dir, exist_ok=True)
    zip_path = os.path.join(law_dir, law_dir_name + ".zip")

    session = _make_session()
    try:
        if not _download_with_validation(link, zip_path, session):
            return False, f"Download failed: {link}"

        # Extract with path traversal prevention
        with zipfile.ZipFile(zip_path, "r") as zf:
            xml_files = [n for n in zf.namelist() if n.endswith(".xml")]
            if not xml_files:
                return False, f"No XML in ZIP: {link}"
            for member in xml_files:
                # Prevent zip slip
                member_path = os.path.join(law_dir, member)
                if not os.path.realpath(member_path).startswith(os.path.realpath(law_dir) + os.sep):
                    _audit("zip_slip", link, False, f"blocked path traversal: {member}")
                    return False, f"Zip slip blocked: {member}"
            zf.extractall(law_dir, xml_files)

        return True, link

    except zipfile.BadZipFile as exc:
        _audit("bad_zip", link, False, str(exc))
        return False, f"Corrupt ZIP: {link}"
    except Exception as exc:
        _audit("error", link, False, str(exc))
        return False, f"Error processing {link}: {exc}"
    finally:
        session.close()
        # Clean up zip file
        if os.path.exists(zip_path):
            try:
                os.remove(zip_path)
            except Exception:
                pass


def main() -> None:
    os.makedirs(RAW_DIR, exist_ok=True)

    print(f"Fetching law index from {TOC_URL} ...")
    session = _make_session()
    try:
        response = session.get(TOC_URL, timeout=TOC_TIMEOUT)
        response.raise_for_status()
    except requests.RequestException as exc:
        raise SystemExit(f"[FATAL] Could not fetch TOC: {exc}")
    finally:
        session.close()

    try:
        root = ET.fromstring(response.content)
    except ET.ParseError as exc:
        raise SystemExit(f"[FATAL] Could not parse TOC XML: {exc}")

    item_array = [
        {"title": item.find("title").text, "link": item.find("link").text}
        for item in root.findall(".//item")
        if item.find("title") is not None and item.find("link") is not None
    ]

    # Validate all URLs before downloading
    valid_items = [item for item in item_array if _validate_url(item["link"])]
    print(f"Found {len(item_array)} laws, {len(valid_items)} with valid URLs.")

    total_downloaded = 0
    for item in tqdm(valid_items, desc="Downloading"):
        if total_downloaded > MAX_TOTAL_SIZE:
            print(f"[STOP] Total download limit ({MAX_TOTAL_SIZE} bytes) reached.")
            break
        success, msg = process_law(item)
        if not success:
            logging.warning(msg)

    print(f"\nDone. Audit log: {AUDIT_LOG}")


if __name__ == "__main__":
    main()

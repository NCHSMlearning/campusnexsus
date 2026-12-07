#!/usr/bin/env python3
"""Static regression checks for the public CampusNexus website."""
from __future__ import annotations

import json
import re
import subprocess
import tempfile
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
PAGES = ("index.html", "admin-dashboard.html", "app/index.html", "app-download.html", "privacy.html")


class PageAudit(HTMLParser):
    def __init__(self, path: str):
        super().__init__(convert_charrefs=True)
        self.path = path
        self.ids: list[str] = []
        self.anchors: list[str] = []
        self.script_open = 0
        self.script_close = 0
        self._script_type = ""
        self._script_external = False
        self._script_chunks: list[str] = []
        self.inline_scripts: list[tuple[str, str]] = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.append(attrs["id"])
        if tag == "a":
            href = attrs.get("href", "")
            if href.startswith("#") and len(href) > 1:
                self.anchors.append(href[1:])
        if tag == "script":
            self.script_open += 1
            self._script_type = (attrs.get("type") or "").lower()
            self._script_external = bool(attrs.get("src"))
            self._script_chunks = []

    def handle_data(self, data):
        if self._script_type is not None and not self._script_external:
            self._script_chunks.append(data)

    def handle_endtag(self, tag):
        if tag == "script":
            self.script_close += 1
            code = "".join(self._script_chunks).strip()
            if code and not self._script_external and self._script_type not in {
                "application/ld+json", "application/json", "application/manifest+json"
            }:
                self.inline_scripts.append((self._script_type, code))
            self._script_type = ""
            self._script_external = False
            self._script_chunks = []


def fail(message: str):
    raise SystemExit("FAIL: " + message)


for relative in PAGES:
    path = ROOT / relative
    if not path.is_file():
        fail(f"Required page is missing: {relative}")
    source = path.read_text(encoding="utf-8")
    parser = PageAudit(relative)
    parser.feed(source)
    parser.close()

    duplicates = sorted({item for item in parser.ids if parser.ids.count(item) > 1})
    if duplicates:
        fail(f"{relative}: duplicate element IDs: {duplicates}")
    missing = sorted(set(parser.anchors) - set(parser.ids))
    if missing:
        fail(f"{relative}: in-page links have no target: {missing}")
    if parser.script_open != parser.script_close:
        fail(f"{relative}: script tag count mismatch ({parser.script_open}/{parser.script_close})")

    for index, (script_type, code) in enumerate(parser.inline_scripts, 1):
        suffix = ".mjs" if script_type == "module" else ".js"
        with tempfile.NamedTemporaryFile("w", suffix=suffix, encoding="utf-8") as tmp:
            tmp.write(code)
            tmp.flush()
            result = subprocess.run(
                ["node", "--check", tmp.name], capture_output=True, text=True
            )
        if result.returncode:
            fail(f"{relative}: inline script {index} has a syntax error:\n{result.stderr}")

    for style_index, block in enumerate(re.findall(r"<style\b[^>]*>([\s\S]*?)</style>", source, re.I), 1):
        depth = 0
        for char in block:
            if char == "{":
                depth += 1
            elif char == "}":
                depth -= 1
                if depth < 0:
                    fail(f"{relative}: CSS block {style_index} closes before it opens")
        if depth:
            fail(f"{relative}: CSS block {style_index} has unbalanced braces")

    print(f"PASS {relative}: {len(parser.ids)} IDs, {parser.script_open} scripts, {len(parser.inline_scripts)} inline scripts")


manifest = json.loads((ROOT / "app-update.json").read_text(encoding="utf-8"))
version = str(manifest.get("version", ""))
if not re.fullmatch(r"\d+\.\d+\.\d+", version):
    fail("app-update.json: invalid semantic version")
if not isinstance(manifest.get("versionCode"), int) or manifest["versionCode"] < 1:
    fail("app-update.json: invalid versionCode")
if not re.fullmatch(r"[a-fA-F0-9]{64}", str(manifest.get("sha256", ""))):
    fail("app-update.json: invalid SHA-256")
apk_path = urlparse(str(manifest.get("apkUrl", ""))).path
if not re.fullmatch(r"/downloads/Campus-Nexus-App-\d+\.\d+\.\d+\.apk", apk_path):
    fail("app-update.json: APK path does not match the versioned same-origin download route")

for relative in ("app/index.html", "app-download.html"):
    source = (ROOT / relative).read_text(encoding="utf-8")
    if "downloads/app-update.json" not in source or "No older APK will be offered as a fallback." not in source:
        fail(f"{relative}: must use the verified release manifest and fail closed")

homepage = (ROOT / "index.html").read_text(encoding="utf-8")
if "endAgentConversation" not in homepage or "agentChatApi('close_session')" not in homepage:
    fail("Homepage support chat must expose the visitor close-conversation flow")
if "if(!agentConversationClosed)agentPollTimer=setInterval(refresh,4500);" not in homepage:
    fail("Closed support conversations must stop polling")

admin = (ROOT / "admin-dashboard.html").read_text(encoding="utf-8")
if "async function closeCurrentChat()" not in admin or "status:'closed'" not in admin:
    fail("Admin dashboard must expose the conversation close workflow")


robots = (ROOT / "robots.txt").read_text(encoding="utf-8")
for route in ("/platform/", "/admin-reset-password.html", "/studentexam/", "/examlogin/", "/adminexams/"):
    if f"Disallow: {route}" not in robots:
        fail(f"robots.txt: private route is not excluded: {route}")

chat_api = (ROOT / "supabase/functions/public-chat-api/index.ts").read_text(encoding="utf-8")
if 'action==="close_session"' not in chat_api or 'session.status==="closed"' not in chat_api:
    fail("Tracked public-chat-api must support closing sessions and reject sends to closed sessions")
migration = (ROOT / "supabase/migrations/20261207094500_chat_session_updated_at.sql").read_text(encoding="utf-8")
if "ADD COLUMN IF NOT EXISTS updated_at" not in migration:
    fail("Chat session timestamp migration is missing its idempotent updated_at column")

print("PASS app-update.json: version, versionCode, checksum and versioned APK path")
print("PASS release pages: verified manifest and fail-closed behaviour")
print("PASS live chat: visitor and administrator closure controls")
print("CampusNexus public-site audit passed.")

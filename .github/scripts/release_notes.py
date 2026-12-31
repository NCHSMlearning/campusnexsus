"""Release notes for the update notice, each tagged with the dashboards it concerns.

A dashboard only shows the changes tagged with its own area (see js/global-version-check.js).
Changes that touch no dashboard (database, server functions, build files) are tagged with none.
"""
import re
import subprocess
from pathlib import Path

# Files that belong to one dashboard.
OWNED = [
    ("lecturer", r"^(platform/(js/)?lecturer|lecturer)"),
    ("student", r"^(platform/(js/)?student|student|exam\.(html|js|css)$|studentexam)"),
    ("exam-admin", r"^(platform/examinations/|adminexams|admin-exams)"),
    ("institution-admin", r"^(platform/institution-admin|institution-admin|admin-dashboard|platform/admin\.)"),
    ("superadmin", r"^(platform/(js/)?superadmin|superadmin)"),
    ("finance", r"^platform/(js/)?finance"),
    ("hod", r"^platform/(js/)?hod[.-]"),
]
# The pages of each dashboard, to work out who loads a shared script or stylesheet.
PAGES = {
    "lecturer": ["platform/lecturer.html", "platform/lecturerexams.html", "platform/lecturerexams/*.html"],
    "student": ["platform/student.html", "platform/student-exams.html", "exam.html"],
    "exam-admin": ["platform/examinations/**/*.html"],
    "institution-admin": ["platform/institution-admin.html", "platform/admin.html"],
    "superadmin": ["platform/superadmin.html", "platform/superadmin/**/*.html"],
    "finance": ["platform/finance/**/*.html"],
    "hod": ["platform/hod.html"],
}


def owner(path):
    return next((area for area, pattern in OWNED if re.search(pattern, path)), None)


def loaders(root):
    texts = {}
    for area, patterns in PAGES.items():
        files = [f for pattern in patterns for f in root.glob(pattern)]
        texts[area] = "\n".join(f.read_text(encoding="utf-8", errors="ignore") for f in files)
    return texts


def areas_for(paths, pages):
    owned = {owner(path) for path in paths} - {None}
    if owned:
        return sorted(owned)
    shared = set()
    for path in paths:
        if path.endswith((".js", ".css")) and not path.startswith((".github/", "secure-exam-browser/", "supabase/")):
            reference = re.compile(r"""["'/]""" + re.escape(path.rsplit("/", 1)[-1]) + r"""(\?[^"']*)?["']""")
            shared.update(area for area, text in pages.items() if reference.search(text))
    return sorted(shared)


def build_entries(root=Path("."), count=60):
    raw = subprocess.check_output(
        ["git", "-C", str(root), "log", "-n", str(count), "--pretty=format:%x1e%H%x1f%s", "--name-only"],
        text=True, encoding="utf-8",
    )
    pages = loaders(Path(root))
    entries = []
    for block in raw.split("\x1e")[1:]:
        head, *files = block.strip("\n").split("\n")
        sha, subject = head.split("\x1f", 1)
        files = [f.strip() for f in files if f.strip()]
        entries.append({"sha": sha, "text": subject.strip()[:180], "areas": areas_for(files, pages)})
    return entries

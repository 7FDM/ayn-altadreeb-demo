"""يختم ملفات الموقع ببصماتها حتى لا يجمع المتصفح ملفات من نسختين. شغّله بعد أي تعديل وقبل الرفع: python3 stamp.py"""
import hashlib
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).parent
SKIP = {"README.md", "wrangler.jsonc", ".assetsignore", "stamp.py", "sw.js", "version.json", ".nojekyll"}
sha = lambda name: hashlib.sha256((ROOT / name).read_bytes()).hexdigest()

MARKS = {"worker": "worker.js", "app": "app.zip", "import": "import.js", "detect": "detect.js"}
for html in ("index.html", "demo.html"):
    page = (ROOT / html).read_text()
    page = re.sub(r'((?:src|href)=")([\w./-]+\.(?:js|css))(?:\?v=\w+)?"', lambda m: f'{m[1]}{m[2]}?v={sha(m[2])[:12]}"', page)
    page = re.sub(r'(<meta name="ayn-(worker|app|import|detect)" content=")\w*"', lambda m: f'{m[1]}{sha(MARKS[m[2]])}"', page)
    (ROOT / html).write_text(page)

names = subprocess.run(["git", "ls-files", "-co", "--exclude-standard"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split("\n")
files = {n: sha(n) for n in sorted(names) if n and n not in SKIP and not n.startswith(("pyodide/", "vendor/", ".github/", "supabase/", "cloudflare/"))}
(ROOT / "version.json").write_text(json.dumps({"files": files}, indent=1) + "\n")
print(len(files), "files stamped")

"""Read-only manual lookup for the resolution voice mode.

Nothing here runs a command the model wrote. The model names a product and a topic, both validated as plain words:
  aws <service> [<command>]  -> `aws <service> [<command>] help` when the AWS CLI is installed, else the official
                                AWS CLI reference page on docs.aws.amazon.com (fixed host, validated path)
  abinitio | redshift <topic> -> the team's own notes in data/manuals/<product>/<topic>.md
Ab Initio documentation is licensed and not public, so its manuals must be added to data/manuals/abinitio/ by the team.
"""
import os
import re
import shutil
import subprocess
import urllib.request
from html.parser import HTMLParser

from .config import DATA

WORD = re.compile(r"^[a-z0-9][a-z0-9-]{0,62}$")
MAX_CHARS = 6000  # what a voice answer can use; the top of a CLI page has synopsis + description + main options
LOCAL = DATA / "manuals"
AWS_DOCS = "https://docs.aws.amazon.com/cli/latest/reference/{path}.html"


class _Text(HTMLParser):
    BLOCK = {"p", "div", "li", "pre", "dt", "dd", "tr", "br", "h1", "h2", "h3", "h4", "section"}

    def __init__(self):
        super().__init__()
        self.out, self.skip = [], 0

    def handle_starttag(self, tag, attrs):
        self.skip += tag in ("script", "style", "nav", "header", "footer")

    def handle_endtag(self, tag):
        if tag in ("script", "style", "nav", "header", "footer"):
            self.skip = max(0, self.skip - 1)
        elif tag in self.BLOCK:
            self.out.append("\n")

    def handle_data(self, data):
        if not self.skip:
            self.out.append(data)


def html_to_text(html: str) -> str:
    p = _Text()
    p.feed(html)
    text = re.sub(r"[ \t]+", " ", "".join(p.out))
    return re.sub(r"\n\s*\n+", "\n\n", text).strip()


def local_topics():
    """{product: [topic, ...]} for the notes the team has added."""
    if not LOCAL.exists():
        return {}
    return {d.name: sorted(f.stem for f in d.glob("*.md")) for d in sorted(LOCAL.iterdir()) if d.is_dir()}


def _fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "night-watch-manuals"})
    with urllib.request.urlopen(req, timeout=10) as r:
        return r.read(2_000_000).decode("utf-8", "replace")


def _aws(words):
    if shutil.which("aws"):
        env = {**os.environ, "AWS_PAGER": "", "PAGER": "cat", "MANPAGER": "cat"}
        r = subprocess.run(["aws", *words, "help"], capture_output=True, text=True, timeout=15, env=env)
        if r.returncode == 0 and r.stdout.strip():
            return {"source": f"aws {' '.join(words)} help", "text": re.sub(r".\x08", "", r.stdout)}  # strip man bold
    url = AWS_DOCS.format(path="/".join(words) if len(words) == 2 else f"{words[0]}/index")
    return {"source": url, "text": html_to_text(_fetch(url))}


def read(product: str, topic: str) -> dict:
    product = (product or "").strip().lower()
    words = (topic or "").strip().lower().split()
    if not words or len(words) > 2 or not all(WORD.match(w) for w in words):
        return {"error": "topic must be 1-2 plain words, e.g. 'ec2 start-instances' or 'redshift describe-clusters'"}
    if product == "aws":
        try:
            got = _aws(words)
        except Exception as e:  # not found, timeout, network
            return {"error": f"no AWS CLI manual for '{' '.join(words)}' ({type(e).__name__}); try search_web"}
    elif product in local_topics():
        name = "-".join(words)
        if name not in local_topics()[product]:
            return {"error": f"no {product} note '{name}'", "available": local_topics()[product]}
        got = {"source": f"data/manuals/{product}/{name}.md", "text": (LOCAL / product / f"{name}.md").read_text()}
    else:
        return {"error": f"unknown product '{product}'", "products": ["aws", *local_topics()]}
    text = got["text"]
    return {**got, "text": text[:MAX_CHARS], "truncated": len(text) > MAX_CHARS}

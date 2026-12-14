#!/usr/bin/env python3
"""The scheduled re-attempt debrief check, through the installed LOCAL rebuild API only.

  check [--day YYYY-MM-DD]   count the day's re-attempts and list what needs writing
  example                    print a walkthrough file to copy
  add FILE                   save one walkthrough (validated by the app)
  add-similar UID FILE       save follow-up similar questions: {"similar": [...]}
  day [--day YYYY-MM-DD]     what the Debrief page shows for a day
  show UID                   one question's view (keys of unanswered questions stay hidden)

Output is JSON. Exit codes: 0 done, 1 refused or failed, 2 rebuild not reachable, 3 exam hold.
No credentials, hosted connector or external requests are used. See docs/reattempt-debrief.md.
"""

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime
from pathlib import Path

BASE = "http://127.0.0.1:8765"
API = "/v1/reattempt-debrief"
#: Official question images ship with the app; anything else is cached here.
INSTALLED = Path("/Applications/rebuild.app/Contents/Resources/dist")
CACHE = Path.home() / "Library" / "Caches" / "rebuild-debrief"
# Local traffic must stay local even when proxy environment variables exist.
OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))

EXAMPLE = {
    "question_uid": "go:000000",
    "title": "Virtual to physical address with a page table",
    "question_text": "Pages are $2$ KB. Pages $0, 1, 2, 3$ sit in frames $1, 3, 2, 0$. "
    "Find the physical address of virtual address $2500$.",
    "basics": [
        {"name": "Pages and frames", "body": "Memory is cut into equal blocks: **pages** ..."},
        {"name": "Splitting an address", "body": "$\\text{page} = \\lfloor v / P \\rfloor$ ..."},
    ],
    "build_up": "Given the page size and the page table, split the address ...",
    "steps": ["$2500 = 1 \\times 2048 + 452$, so page $1$, offset $452$.", "..."],
    "answer": "$6596$",
    "key_check": "matches-key",
    "likely_slip": {
        "your_answer": "An answer of $6144$ is the start of frame $3$ with no offset added ...",
        "hypothesis": "Possibly the offset was taken from a different split ...",
    },
    "remember": ["The offset passes through unchanged; only the page number is swapped."],
    "similar": [
        {
            "type": "NAT",
            "kind": "application",
            "prompt": "Pages are $4$ KB ... Find the physical address of $9000$.",
            "answer": 29480,
            "tolerance": 0,
            "explanation": "$9000 = 2 \\times 4096 + 808$ ...",
            "checked_by": "Solved twice; arithmetic checked in Python",
        },
        {
            "type": "MCQ",
            "kind": "boundary",
            "prompt": "Pages are $1$ KB ... Where does $3071$ go?",
            "choices": ["$10239$", "$1023$", "$5119$", "$3071$"],
            "answer": "B",
            "explanation": "$3071 = 2 \\times 1024 + 1023$ ...",
            "checked_by": "Solved twice; every choice checked in Python",
        },
    ],
}


class Unavailable(Exception):
    pass


def base() -> str:
    url = os.environ.get("REBUILD_API_URL", BASE).rstrip("/")
    if urllib.parse.urlsplit(url).hostname not in {"127.0.0.1", "localhost", "::1"}:
        raise SystemExit(f"Refusing {url}: the debrief reads only the local app on this Mac.")
    return url


def request(path, body=None, method=None):
    req = urllib.request.Request(
        base() + path,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"Content-Type": "application/json"},
        method=method,
    )
    try:
        with OPENER.open(req, timeout=60) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        try:
            detail = json.load(error)
        except ValueError:
            detail = {"detail": error.reason}
        return {"error": error.code, **(detail if isinstance(detail, dict) else {"detail": detail})}
    except (urllib.error.URLError, TimeoutError, ConnectionError) as error:
        raise Unavailable(f"rebuild is not answering at {base()}: {error}") from error


def ensure_local():
    health = request("/health/ready")
    if health.get("checks", {}).get("storage") != "local":
        raise Unavailable("The rebuild API did not report local storage, so nothing was read.")


def image_file(path):
    """A local file for a /pyq/... image: the installed copy, else a cached download."""
    if not path or ".." in path or not path.startswith("/pyq/"):
        return None
    installed = INSTALLED / path.lstrip("/")
    if installed.is_file():
        return str(installed)
    target = CACHE / Path(path).name
    if not target.is_file():
        CACHE.mkdir(parents=True, exist_ok=True)
        try:
            with OPENER.open(base() + path, timeout=60) as response:
                target.write_bytes(response.read())
        except (urllib.error.URLError, TimeoutError):
            return None
    return str(target)


def day_query(day):
    return f"?day={urllib.parse.quote(day)}" if day else ""


def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawTextHelpFormatter
    )
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("check", "day"):
        commands.add_parser(name).add_argument("--day")
    commands.add_parser("example")
    commands.add_parser("add").add_argument("file")
    similar = commands.add_parser("add-similar")
    similar.add_argument("uid")
    similar.add_argument("file")
    commands.add_parser("show").add_argument("uid")
    args = parser.parse_args()

    if args.command == "example":
        print(json.dumps(EXAMPLE, indent=2, ensure_ascii=False))
        return 0
    try:
        ensure_local()
        if args.command == "check":
            result = request(f"{API}/checks{day_query(args.day)}", body={}, method="POST")
            for task in result.get("needs_walkthrough", []) + result.get("needs_follow_up", []):
                task["image_file"] = image_file(task.get("image_path"))
        elif args.command == "day":
            day = args.day or datetime.now().astimezone().date().isoformat()
            result = request(f"{API}/days/{urllib.parse.quote(day)}")
        elif args.command == "add":
            result = request(f"{API}/walkthroughs", body=json.loads(Path(args.file).read_text()))
        elif args.command == "add-similar":
            body = json.loads(Path(args.file).read_text())
            uid = urllib.parse.quote(args.uid, safe="")
            result = request(f"{API}/walkthroughs/{uid}/similar", body=body)
        else:
            result = request(f"{API}/questions/{urllib.parse.quote(args.uid, safe='')}")
    except Unavailable as error:
        print(json.dumps({"error": "unavailable", "message": str(error)}))
        return 2
    print(json.dumps(result, indent=2, ensure_ascii=False))
    if "error" in result:
        return 1
    return 3 if result.get("status") == "hold" else 0


if __name__ == "__main__":
    sys.exit(main())

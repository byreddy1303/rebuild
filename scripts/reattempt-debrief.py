#!/usr/bin/env python3
"""The scheduled re-attempt debrief check, through the installed LOCAL rebuild API only.

  check [--day D] [--claim N]  count the day's re-attempts and list what needs writing: today's
                             re-attempts, then every answer of finished tests; --claim N takes
                             N of each list and holds them for 150 minutes
  example                    print a walkthrough file to copy
  add FILE                   save one walkthrough (validated by the app)
  revise UID FILE            rewrite a walkthrough; answered similar questions stay
  add-similar UID FILE       save follow-up similar questions: {"similar": [...]}
  day [--day YYYY-MM-DD]     what the Debrief page shows for a day
  show UID                   one question's view (keys of unanswered questions stay hidden)
  tests                      finished tests with walkthroughs written or waiting
  test ID                    a finished test's answers, each with its walkthrough state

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
    "intuition": "Think of an address as a street name and a house number. Paging renames "
    "the street (page to frame) and never touches the house number (the offset) ...",
    "basics": [
        {
            "name": "Pages and frames",
            "body": "Memory is cut into equal blocks: **pages** ...",
        },
        {"name": "Splitting an address", "body": "Dividing by the page size gives ..."},
    ],
    "notation": [
        {"symbol": "$P$", "meaning": "The page size in bytes; here $P = 2048$."},
        {
            "symbol": "$p = \\lfloor v / P \\rfloor$",
            "meaning": "Read: p is v divided by P, rounded down. Which page v falls in.",
        },
        {
            "symbol": "$d = v \\bmod P$",
            "meaning": "How far into that page v sits, in bytes.",
        },
    ],
    "build_up": "We are given the page size and the page table and asked for one address. "
    "The plan: split, look up, rebuild. Recognise it next time by ...",
    "steps": [
        {
            "title": "Split the virtual address",
            "work": "$2500 = 1 \\times 2048 + 452$, so $p = 1$ and $d = 452$.",
            "why": "The page number says which block; the offset says where inside it ...",
        },
        {"title": "Look up the frame", "work": "...", "why": "..."},
        {"title": "Rebuild the physical address", "work": "...", "why": "..."},
    ],
    "answer": "$6596$",
    "key_check": "matches-key",
    "cross_check": "In binary the low 11 bits of $2500$ and $6596$ agree ...",
    "nuances": [
        "If the page size changed to $4$ KB the same address would ...",
        "The frame number is never computed from the page number ...",
    ],
    "gate_tricks": [
        "When the page size is a power of two, the offset is just the low bits: read it off "
        "in binary instead of dividing ... (and why that is safe)",
        "Eliminate any choice smaller than the frame's start address ...",
    ],
    "likely_slip": {
        "your_answer": "An answer of $6144$ is the start of frame $3$ with no offset added ...",
        "hypothesis": "Possibly the offset was taken from a different split ...",
    },
    "remember": ["The offset passes through unchanged; only the page number is swapped."],
    "similar": [
        {
            "type": "NAT",
            "kind": "application",
            "difficulty": "moderate",
            "prompt": "Pages are $4$ KB ... Find the physical address of $9000$.",
            "answer": 29480,
            "tolerance": 0,
            "idea": "The same split-look-up-rebuild with a different page size.",
            "explanation": "**Step 1.** $9000 = 2 \\times 4096 + 808$ ... (every step, "
            "with what each number means)",
            "trap": "Using $1000$ instead of $1024$ for a kilobyte gives ...",
            "intuition": "Same street-and-house picture: only the street changes ...",
            "gate_trick": "Write $9000$ in binary once; the low 12 bits are the offset ...",
            "remember": ["Kilobyte means $1024$ bytes in paging questions."],
            "checked_by": "Solved twice; arithmetic checked in Python",
        },
        {
            "type": "MCQ",
            "kind": "boundary",
            "difficulty": "moderate",
            "prompt": "Pages are $1$ KB ... Where does $3071$ go?",
            "choices": ["$10239$", "$1023$", "$5119$", "$3071$"],
            "answer": "B",
            "idea": "The last byte of a page lands on the last byte of its frame.",
            "explanation": "...",
            "choice_notes": [
                "Frame 9 ...",
                "Right: frame 0 ...",
                "Frame 4 ...",
                "No swap ...",
            ],
            "intuition": "The last house on a street maps to the last house on the new street ...",
            "gate_trick": "An offset of page size minus one always ends the frame: check only the "
            "choice that is one less than a multiple of $1024$ ...",
            "remember": ["Offsets run from $0$ to $P - 1$."],
            "checked_by": "Solved twice; every choice checked in Python",
        },
        {"...": "a level 2 (hard) question: a nuance, a method choice or a reversed question"},
        {"...": "a level 3 (toughest) question: two ideas together, as hard as GATE gets"},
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
        return {
            "error": error.code,
            **(detail if isinstance(detail, dict) else {"detail": detail}),
        }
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
    check = commands.add_parser("check")
    check.add_argument("--day")
    check.add_argument(
        "--claim",
        type=int,
        default=0,
        help="take this many questions and hold them for 150 minutes, so a run that starts "
        "meanwhile is given different ones",
    )
    commands.add_parser("day").add_argument("--day")
    commands.add_parser("example")
    commands.add_parser("add").add_argument("file")
    revise = commands.add_parser("revise")
    revise.add_argument("uid")
    revise.add_argument("file")
    similar = commands.add_parser("add-similar")
    similar.add_argument("uid")
    similar.add_argument("file")
    commands.add_parser("show").add_argument("uid")
    commands.add_parser("tests")
    commands.add_parser("test").add_argument("test_id")
    args = parser.parse_args()

    if args.command == "example":
        print(json.dumps(EXAMPLE, indent=2, ensure_ascii=False))
        return 0
    try:
        ensure_local()
        if args.command == "check":
            body = {"claim": args.claim} if args.claim else {}
            result = request(f"{API}/checks{day_query(args.day)}", body=body, method="POST")
            for task in result.get("needs_walkthrough", []) + result.get("needs_follow_up", []):
                task["image_file"] = image_file(task.get("image_path"))
        elif args.command == "day":
            day = args.day or datetime.now().astimezone().date().isoformat()
            result = request(f"{API}/days/{urllib.parse.quote(day)}")
        elif args.command == "add":
            result = request(f"{API}/walkthroughs", body=json.loads(Path(args.file).read_text()))
        elif args.command == "revise":
            body = json.loads(Path(args.file).read_text())
            uid = urllib.parse.quote(args.uid, safe="")
            result = request(f"{API}/walkthroughs/{uid}", body=body, method="PUT")
        elif args.command == "add-similar":
            body = json.loads(Path(args.file).read_text())
            uid = urllib.parse.quote(args.uid, safe="")
            result = request(f"{API}/walkthroughs/{uid}/similar", body=body)
        elif args.command == "tests":
            result = request(f"{API}/tests")
        elif args.command == "test":
            result = request(f"{API}/tests/{urllib.parse.quote(args.test_id, safe='')}")
            for item in result.get("items", []) if isinstance(result, dict) else []:
                receipt = item.get("reattempt") or {}
                receipt["image_file"] = image_file(receipt.get("image_path"))
        else:
            result = request(f"{API}/questions/{urllib.parse.quote(args.uid, safe='')}")
    except Unavailable as error:
        print(json.dumps({"error": "unavailable", "message": str(error)}))
        return 2
    print(json.dumps(result, indent=2, ensure_ascii=False))
    if isinstance(result, dict) and "error" in result:
        return 1
    return 3 if isinstance(result, dict) and result.get("status") == "hold" else 0


if __name__ == "__main__":
    sys.exit(main())

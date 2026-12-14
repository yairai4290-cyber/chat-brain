"""Turns a Claude Code transcript into a graph: topics (what the person asked), files, tools, and how they are tied.
Reads only. Prints JSON. Usage: brain.py <transcript.jsonl>"""
import json
import math
import os
import re
import sys
from collections import Counter, defaultdict

EXT = "py|ts|tsx|js|mjs|jsx|json|md|html|css|sql|db|cmd|ps1|sh|yml|yaml|toml|prisma|txt|csv|bat"
NAME = re.compile(rf"[\w.\-]+\.(?:{EXT})\b")
SKIP = {"node_modules", "dist", "build", "var", "graphify-out", "__pycache__", "venv", "coverage"}
PRIVATE = re.compile(r"key|token|secret|password|credential|\.env|dev\.json", re.I)  # never shown, not even by name
CODE = re.compile(r"\.(py|tsx?|m?jsx?)$")
GO_ON = re.compile(r"^(כן|לא|סבבה|תודה|אוקיי|אישור|בסדר|yes|ok|okay|no|thanks|go ahead)\b", re.I)
COMMON = {"c:", "users", ".claude", "skills", "dev-mods", "projects", "src", "apps", "packages"}
ROOT, MEMORY, MODS, TOOLS, OTHER = "מסמכי הפרויקט", "זיכרון", "מודים ומיומנויות", "כלים ותזכורות", "קבצים אחרים"
KINDS = {"py": "קוד פייתון", "ts": "קוד", "js": "קוד", "mjs": "קוד", "tsx": "קוד של מסך", "jsx": "קוד של מסך", "json": "הגדרות ונתונים", "md": "מסמך", "html": "דף", "css": "עיצוב", "sql": "מסד נתונים",
         "db": "מסד נתונים", "prisma": "מסד נתונים", "cmd": "סקריפט הרצה", "ps1": "סקריפט הרצה", "sh": "סקריפט הרצה", "bat": "סקריפט הרצה", "txt": "טקסט", "csv": "נתונים"}
DRAWN_ITEMS, DRAWN_TOPICS = 34, 12


def walk(root, limit=20000):
    n = 0
    for folder, dirs, files in os.walk(root):
        dirs[:] = [d for d in dirs if d not in SKIP and not d.startswith(".git") and "backup" not in d]
        for f in files:
            n += 1
            if n > limit:
                return
            yield os.path.join(folder, f).replace("\\", "/")


class Files:
    def __init__(self, cwd, transcript):
        home = os.path.expanduser("~").replace("\\", "/")
        self.cwd = cwd.replace("\\", "/").rstrip("/")
        self.memory = os.path.dirname(transcript).replace("\\", "/") + "/memory"
        self.mods = [f"{home}/.claude/skills", f"{home}/.claude/dev-mods"]
        self.index = defaultdict(list)
        self.seen = {}
        for root in ([] if self.cwd.lower() == home.lower() else [self.cwd]) + [self.memory] + self.mods:
            for p in walk(root):
                self.index[os.path.basename(p).lower()].append(p)

    def find(self, name, text):
        """The file a name in a command means: the one whose folders the command also names, else the only one so called."""
        key = (name, text)
        if key not in self.seen:
            words = set(re.split(r"[/\s'\"=]+", text.replace("\\", "/").lower()))
            got = self.index.get(name.lower(), [])
            score = {p: len((set(p.lower().split("/")[:-1]) - COMMON - set(self.cwd.lower().split("/"))) & words) for p in got}
            best = max(got, key=score.get, default=None)  # of equals the first, so an installed mod wins over its draft
            own = [p for p in got if not p.startswith(tuple(self.mods))]
            self.seen[key] = best if best and score[best] else own[0] if len(own) == 1 else None
        return self.seen[key]

    def area(self, path):
        if path.startswith(self.memory):
            return MEMORY
        if path.startswith(tuple(self.mods)):
            return MODS
        if path.lower().startswith(self.cwd.lower() + "/"):
            parts = path[len(self.cwd) + 1:].split("/")
            return parts[0] if len(parts) > 1 else ROOT
        return OTHER


def strings(x):
    if isinstance(x, str):
        yield x
    elif isinstance(x, dict):
        for v in x.values():
            yield from strings(v)
    elif isinstance(x, list):
        for v in x:
            yield from strings(v)


def mentions(tool, given, files):
    """What one tool call touched: {id: (label, area, path)}."""
    got = {}
    if tool == "Skill":
        name = str(given.get("skill", ""))
        got[f"tool:{name}"] = (name.split(":")[-1], MODS, "")
    elif "scheduled-tasks__" in tool and given.get("taskId"):
        got[f"tool:{given['taskId']}"] = (given["taskId"], TOOLS, "")
    elif (given.get("container") or {} if isinstance(given.get("container"), dict) else {}).get("kind") == "project":
        got["tool:claude-doc"] = ("מסמך משותף", TOOLS, "")
    # What a file holds names many others; only where a call points counts.
    text = "\n".join(strings({k: v for k, v in given.items() if k not in ("content", "new_string", "old_string", "prompt", "items")}))
    text = re.sub(r"(cat > [^\n]*<<'?(\w+)'?).*?\n\2(?=\n|$)", r"\1", text, flags=re.S)  # a file being written out
    for name in set(NAME.findall(text)):
        path = files.find(name, text)
        if path and not PRIVATE.search(os.path.basename(path)):
            got[path] = (os.path.basename(path), files.area(path), path)
    return got


def title(text):
    text = re.sub(r"<[^>]{0,80}>", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def read(transcript, files):
    topics, items, links = [], {}, Counter()
    for raw in open(transcript, encoding="utf-8"):
        try:
            row = json.loads(raw)
        except ValueError:
            continue  # the line being written right now
        body = (row.get("message") or {}).get("content")
        if row.get("type") == "user" and (row.get("origin") or {}).get("kind") == "human":
            text = title(body if isinstance(body, str) else " ".join(b.get("text", "") for b in body if b.get("type") == "text"))
            # A short "yes, do it" goes on with what was asked before.
            if text and (not topics or not (len(text.split()) <= 3 or (GO_ON.match(text) and len(text.split()) <= 5))):
                topics.append({"id": f"topic:{len(topics)}", "label": text[:90], "n": 0})
        elif row.get("type") == "assistant" and isinstance(body, list) and topics:
            for b in body:
                if b.get("type") != "tool_use" or not isinstance(b.get("input"), dict):
                    continue
                for i, (label, area, path) in mentions(b["name"], b["input"], files).items():
                    one = items.setdefault(i, {"id": i, "label": label, "area": area, "path": path, "n": 0, "last": 0})
                    one["n"] += 1
                    one["last"] = len(topics)
                    links[(topics[-1]["id"], i)] += 1
    for (t, _), n in links.items():
        topics[int(t.split(":")[1])]["n"] += n
    return [t for t in topics if t["n"]], list(items.values()), links


def imports(items):
    """Code ties: a file that brings in another one of the graph."""
    by = {i["path"]: i for i in items if i["path"] and CODE.search(i["path"])}
    ties = set()
    for path in by:
        try:
            text = open(path, encoding="utf-8", errors="replace").read(400_000)
        except OSError:
            continue
        here = os.path.dirname(path)
        if path.endswith(".py"):
            names = [n.strip().split(" ")[0] for a, b in re.findall(r"^\s*(?:import ([\w., ]+)|from ([\w.]+) import)", text, re.M) for n in (a or b).split(",")]
            found = [f"{here}/{n.replace('.', '/')}.py" for n in names]
        else:
            names = re.findall(r"""(?:from|import|require\()\s*['"](\.[^'"]+)['"]""", text)
            base = [os.path.normpath(f"{here}/{re.sub(r'[.]js$', '', n)}").replace("\\", "/") for n in names]
            found = [b + e for b in base for e in ("", ".ts", ".tsx", ".js", "/index.ts", "/index.tsx", "/index.d.ts")]
        ties |= {(path, f) for f in found if f in by and f != path}
    return ties


def kind(item):
    name = item["label"].lower()
    if not item["path"]:
        return "מיומנות" if item["area"] == MODS else "כלי"
    if CODE.search(name) and re.search(r"(^|[._])test([._]|$)", name):
        return "בדיקות"
    return KINDS.get(name.rsplit(".", 1)[-1], "הגדרות")


def about(path):
    """What a file says of itself in its first words: a docstring, a comment or a heading."""
    if not (CODE.search(path) or path.endswith(".md")):
        return ""
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            text = f.read(3000).lstrip("\ufeff").lstrip()
    except OSError:
        return ""
    if path.endswith(".md"):
        found = re.search(r"\A---.*?^description: *(.+?)$", text, re.M | re.S) or re.search(r"^#+ +(.+)$", text, re.M)
    elif path.endswith(".py"):
        found = re.match(r'(?:#.*\n\s*)*[rR]?"""\s*(.+?)\s*(?:"""|\n|$)', text) or re.match(r"#(?!!) *(.+)", text)
    else:
        found = re.match(r"/\*+[\s*]*(.+?)\s*(?:\*/|\n|$)", text) or re.match(r"// *(.+)", text)
    said = found.group(1).strip(" \"'") if found else ""
    return "" if re.search(r"[\w+/\-]{32,}", said) else said[:160]  # a run that long may be a key


def place(nodes, edges, areas):
    """Same input, same picture: areas sit in their own part of the galaxy, ties pull, everything else pushes apart."""
    cx, cy, rx, ry = 200, 148, 168, 112
    spot = {a: (cx + 112 * math.cos(2.3 + i * 2 * math.pi / max(1, len(areas))), cy + 72 * math.sin(2.3 + i * 2 * math.pi / max(1, len(areas))))
            for i, a in enumerate(areas)}
    at = {}
    for i, n in enumerate(nodes):
        hx, hy = spot.get(n.get("area"), (cx, cy))
        at[n["id"]] = [hx + 22 * math.cos(i * 2.4), hy + 22 * math.sin(i * 2.4)]
    ids = list(at)
    home = {n["id"]: spot.get(n.get("area"), (cx, cy)) for n in nodes}
    for step in range(260):
        cool = 1 - step / 260
        push = {i: [0.0, 0.0] for i in ids}
        for a in range(len(ids)):
            for b in range(a + 1, len(ids)):
                p, q = at[ids[a]], at[ids[b]]
                dx, dy = p[0] - q[0], p[1] - q[1]
                d2 = dx * dx + dy * dy + 0.01
                if d2 < 3600:
                    f = 150 / d2
                    push[ids[a]][0] += dx * f
                    push[ids[a]][1] += dy * f
                    push[ids[b]][0] -= dx * f
                    push[ids[b]][1] -= dy * f
        for a, b in edges:
            dx, dy = at[b][0] - at[a][0], at[b][1] - at[a][1]
            push[a][0] += dx * 0.012
            push[a][1] += dy * 0.012
            push[b][0] -= dx * 0.012
            push[b][1] -= dy * 0.012
        for i in ids:
            k = 0.10 if home[i] != (cx, cy) else 0.03
            x = at[i][0] + max(-8, min(8, push[i][0] + (home[i][0] - at[i][0]) * k)) * cool
            y = at[i][1] + max(-8, min(8, push[i][1] + (home[i][1] - at[i][1]) * k)) * cool
            r = math.hypot((x - cx) / rx, (y - cy) / ry)
            at[i] = [cx + (x - cx) / max(1, r), cy + (y - cy) / max(1, r)]
    return at


def started_in(transcript):
    """The folder the chat began in; it may have moved since."""
    with open(transcript, encoding="utf-8") as f:
        for raw in f:
            if '"cwd"' in raw:
                return json.loads(raw)["cwd"]
    return os.getcwd()


def graph(transcript):
    files = Files(started_in(transcript), transcript)
    topics, items, links = read(transcript, files)
    ties = imports(items)
    newest = max([i["last"] for i in items], default=0)
    areas = list(dict.fromkeys(i["area"] for i in items))  # by first use, so an area keeps its colour as the chat grows
    items.sort(key=lambda i: -(i["n"] + (4 if newest - i["last"] < 3 else 0)))
    shown = {i["id"] for i in items[:DRAWN_ITEMS]}
    topics = topics[::-1]
    drawn = items[:DRAWN_ITEMS] + [t for t in topics[:DRAWN_TOPICS] if any((t["id"], i) in links for i in shown)]
    ids = {n["id"] for n in drawn}
    edges = [[a, b, "used", n] for (a, b), n in links.items()] + [[a, b, "code", 1] for a, b in sorted(ties)]
    at = place(drawn, [(a, b) for a, b, *_ in edges if a in ids and b in ids], areas)
    for n in items + topics:
        n["at"] = [round(v, 1) for v in at[n["id"]]] if n["id"] in at else None
    for i in items:
        i["kind"], i["about"] = kind(i), about(i["path"])
    live = {t["id"] for t in topics}
    return {"areas": areas, "items": items, "topics": topics, "edges": [e for e in edges if e[2] == "code" or e[0] in live]}


if __name__ == "__main__":
    print(json.dumps(graph(sys.argv[1])))

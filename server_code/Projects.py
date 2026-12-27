"""Tracing projects: a picture + how to show it (look, colour, size, grid...) + tracing progress. Private to their owner.

A second painter (Crew.py) may open one project the owner handed over: they see the picture, its size, the marks on the wall and
what is done, never the notes, the minutes or anything else. Saves run in a transaction that reads the row again, and ticks are
sent as changes (add / take away), so two painters saving at the same moment both keep their work.

Signed-out visitors keep projects in their browser instead (web/pages/_wt.html, WT.store); the same shapes are used, so
"Save to my account" just calls create_project with what the browser has.
"""
import re

import anvil.server
from anvil.tables import app_tables
import anvil.tables as tables

from . import common as C
from . import Stencils

MAX_PROJECTS = 80
LOOKS = ("photo", "lines", "outline", "zones", "shapes", "stencil")
STATUSES = ("tracing", "done")

# Every project setting: default, then a (min, max) range, a [list] of allowed values, bool, or "color".
SETTINGS: dict = {
    "look": ("lines", list(LOOKS)),
    "detail": (50, (0, 100)),          # outline: edge sensitivity; lines/stencil: darkness threshold
    "levels": (4, (2, 8)),             # zones: how many tones
    "contrast": (0, (-100, 100)),
    "brightness": (0, (-100, 100)),
    "color": ("#00e5ff", "color"),     # line colour in the headset
    "thickness": (2, (1, 6)),
    "halo": (True, bool),              # dark edge round light lines (reads on any wall)
    "invert": (False, bool),
    "mirror": (False, bool),
    "rotate": (0, [0, 90, 180, 270]),
    "opacity": (0.85, (0.1, 1.0)),
    "grid": (False, bool),
    "cols": (4, (1, 16)),
    "labels": (True, bool),
    "marks": (True, bool),             # registration crosses at the corners and centre
    "marks_hidden": (True, bool),      # keep the crosses when the picture is hidden
    "width_cm": (100, (5, 1000)),
    "unit": ("cm", ["cm", "in"]),
    "pencil": ("right", ["right", "left"]),
    "blink": (0, [0, 3, 5, 10]),       # seconds between automatic peeks (0 = off)
    "wall": ("#f3efe8", "color"),      # wall colour for the flat preview
    "rot": (0, (-180, 180)),           # extra turn on the wall, degrees
    "smooth": (True, bool),            # outline/lines/silhouette drawn as smooth vector curves (wt-vector.js)
    "trace": ("logo", ["logo", "photo", "pixel"]),  # shapes look: colour-trace style
}
COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")


def _number(v, lo, hi):
    """v as a number between lo and hi, or None when it isn't one."""
    try:
        n = float(v)
    except (TypeError, ValueError):
        return None
    return None if n != n else round(max(lo, min(hi, n)), 2)


def clean_room(v):
    """The room a picture hangs in (theme/assets/wt-plan.js, WT.plan.room): only choices people made; the page adds the defaults."""
    out: dict = {}
    if not isinstance(v, dict):
        return out
    for key, lo, hi in (("wall_w", 50, 3000), ("wall_h", 50, 1500), ("x", 0, 3000), ("y", 0, 1500)):
        n = _number(v.get(key), lo, hi)
        if n is not None:
            out[key] = n
    for key, allowed in (("person", (0, 110, 170)), ("furniture", ("none", "sofa", "bed", "sideboard")),
                         ("light", ("morning", "day", "lamp")), ("show", ("painted", "paints", "lines"))):
        if v.get(key) in allowed and v.get(key) is not None:
            out[key] = v[key]
    for key in ("bare", "marks"):
        if isinstance(v.get(key), bool):
            out[key] = v[key]
    return out


def clean_paint(v):
    """The paint list's choices (WT.plan.paint): how many colours, coats, coverage in m2 per litre, spare %, which colours stay
    bare wall, their names. Colours are kept by their hex value."""
    out: dict = {}
    if not isinstance(v, dict):
        return out
    for key, lo, hi in (("n", 2, 12), ("coats", 1, 5), ("cover", 1, 30), ("extra", 0, 100)):
        n = _number(v.get(key), lo, hi)
        if n is not None:
            out[key] = n
    if isinstance(v.get("base"), bool):
        out["base"] = v["base"]
    for key in ("skip", "names"):
        d = v.get(key)
        if isinstance(d, dict):
            good = [(k.lower(), x) for k, x in list(d.items())[:60] if isinstance(k, str) and COLOR.match(k)]
            out[key] = {k: (bool(x) if key == "skip" else C.text(x, 60)) for k, x in good}
    return out


SETTINGS["room"] = ({}, clean_room)


def clean_bend(v):
    """The wall's own shape (theme/assets/wt-wall.js, WT.bend): nothing saved = flat."""
    if not isinstance(v, dict) or v.get("kind") not in ("corner", "column", "slope"):
        return {}
    out: dict = {"kind": v["kind"]}
    for key, lo, hi in (("at", 0, 100), ("angle", -150, 150), ("round", 30, 2000)):
        n = _number(v.get(key), lo, hi)
        if n is not None:
            out[key] = n
    if isinstance(v.get("inward"), bool):
        out["inward"] = v["inward"]
    return out


def clean_ladder(v):
    """How the wall is split into zones you can reach (WT.ladder)."""
    out: dict = {}
    if isinstance(v, dict):
        for key, lo, hi in (("reach", 80, 300), ("span", 30, 400), ("tall", 30, 300), ("floor", 0, 1500)):
            n = _number(v.get(key), lo, hi)
            if n is not None:
                out[key] = n
    return out


SETTINGS["paint"] = ({}, clean_paint)
SETTINGS["bend"] = ({}, clean_bend)
SETTINGS["ladder"] = ({}, clean_ladder)


def clean_settings(raw, base=None):
    """Merge `raw` over `base` (or the defaults), keeping only known keys with sane values."""
    out = {k: v[0] for k, v in SETTINGS.items()}
    if isinstance(base, dict):
        out.update({k: v for k, v in base.items() if k in SETTINGS})
    if not isinstance(raw, dict):
        return out
    for k, v in raw.items():
        if k not in SETTINGS:
            continue
        default, rule = SETTINGS[k]
        if callable(rule) and rule is not bool:
            out[k] = rule(v)
        elif rule is bool:
            out[k] = bool(v)
        elif rule == "color":
            if isinstance(v, str) and COLOR.match(v):
                out[k] = v.lower()
        elif isinstance(rule, list):
            if v in rule:
                out[k] = v
        else:
            try:
                n = float(v)
            except (TypeError, ValueError):
                continue
            n = max(rule[0], min(rule[1], n))
            out[k] = round(n, 3) if isinstance(default, float) else int(round(n))
    return out


def clean_done(done):
    if not isinstance(done, list):
        return []
    cells = []
    for c in done[:400]:
        if isinstance(c, str) and re.match(r"^\d{1,2},\d{1,2}$", c) and c not in cells:
            cells.append(c)
    return cells


MAX_MARKS = 6
WALL_KEY = re.compile(r"^(#[0-9a-f]{6}|z:\d{1,2},\d{1,2}|f:\d{1,2})$")   # a finished colour, ladder zone or floor zone


def clean_hold(v):
    """The marks on the wall (WT.marks): where each one sits seen from the middle of the picture, in metres, + the direction of
    "up" when they were touched. {} = no marks."""
    if not isinstance(v, dict) or not isinstance(v.get("marks"), list):
        return {}
    marks: list = []
    for m in v["marks"][:MAX_MARKS]:
        if not isinstance(m, dict):
            continue
        xyz = [_number3(m.get(k)) for k in ("x", "y", "z")]
        if None in xyz:
            continue
        marks.append({"x": xyz[0], "y": xyz[1], "z": xyz[2], "name": C.text(m.get("name"), 40)})
    if not marks:
        return {}
    out: dict = {"marks": marks, "by": v["by"] if v.get("by") in ("touch", "tape") else "tape"}
    up = v.get("up")
    if isinstance(up, list) and len(up) == 3 and None not in [_number3(n) for n in up]:
        out["up"] = [_number3(n) for n in up]
    if isinstance(v.get("fit"), list) and len(v["fit"]) == 4 and None not in [_number3(n) for n in v["fit"]]:
        out["fit"] = [max(-0.15, min(0.15, _number3(n) or 0)) for n in v["fit"]]   # step 2's corner depths belong to this wall
    w = _number(v.get("width_cm"), 5, 1000)
    if w is not None:
        out["width_cm"] = w
    out["rot"] = _number(v.get("rot"), -180, 180) or 0
    return out


def _number3(v):
    """A place on the wall in metres (to a tenth of a millimetre), or None."""
    try:
        n = float(v)
    except (TypeError, ValueError):
        return None
    return round(n, 4) if n == n and abs(n) <= 60 else None


def clean_changes(v):
    """{"add": [cells], "del": [cells]}: only what this device changed since its last save."""
    v = v if isinstance(v, dict) else {}
    return clean_done(v.get("add")), clean_done(v.get("del"))


def _merge_done(r, add, gone, who):
    """The cells and their times after these changes. who: 0 = the owner, else the painter's number in this project."""
    done = [c for c in (r["done"] or []) if c not in gone]
    done += [c for c in add if c not in done]
    done = done[:400]
    times: dict = {k: t for k, t in (r["traced"] or {}).items() if k in done}
    stamp = int(C.now().timestamp())
    for c in done:
        if c in add and c not in times:
            times[c] = [stamp, who]
    return {"done": done, "traced": times}


def clean_painted(v):
    """{"#c4552d": seconds, "z:0,1": seconds}: finished colours and ladder zones with the moment they were ticked."""
    if not isinstance(v, dict):
        return {}
    return {k: _count_s(t) for k, t in list(v.items())[:400] if isinstance(k, str) and WALL_KEY.match(k)}


def clean_times(v, done):
    """The ticking times of a project that was kept in the browser: {cell: [seconds, 0]}."""
    if not isinstance(v, dict):
        return {}
    cells = clean_done(done)
    return {k: [_count_s(t[0]), 0] for k, t in v.items() if k in cells and isinstance(t, list) and t}


def _count_s(v):
    try:
        return max(0, min(int(C.now().timestamp()), int(v)))
    except (TypeError, ValueError):
        return 0


def _count(v):
    try:
        return max(0, min(100000, int(v or 0)))
    except (TypeError, ValueError):
        return 0


def _summary(r):
    return {"id": r.get_id(), "title": r["title"], "thumb": r["thumb"], "w": r["width_px"] or 1000, "h": r["height_px"] or 1000,
            "settings": clean_settings(None, r["settings"]), "done": r["done"] or [], "minutes": round(r["minutes"] or 0, 1),
            "sessions": r["sessions"] or 0, "status": r["status"] or "tracing", "notes": r["notes"] or "", "source": r["source"] or "",
            "created": C.iso(r["created"]), "updated": C.iso(r["updated"]), "last_traced": C.iso(r["last_traced"]),
            "hold": r["hold"] or {}, "traced": r["traced"] or {}, "painted": r["painted"] or {}, "crew": False}


def _crew_summary(r, seat):
    """What a second painter sees: what they need to paint, nothing else."""
    d = _summary(r)
    d.update(minutes=round(seat["minutes"] or 0, 1), sessions=0, notes="", source=(r["source"] or "").split(":")[0], created=None, last_traced=None,
             crew=True, owner=C.short_name(seat["owner"]), seat=seat.get_id())
    return d


def reach(project_id):
    """(me, project, seat): seat is None for the owner, a crew row for a second painter who joined; project None = no access."""
    me = C.require_user()
    r = C.row_by_id(app_tables.projects, project_id)
    if r is None:
        return me, None, None
    if r["user"] == me:
        return me, r, None
    for seat in app_tables.crew.search(project=r, member=me, status="joined"):
        return me, r, seat
    return me, None, None


def seat_number(r, seat):
    return 0 if seat is None else int(seat["number"] or 1)


GONE = "That project isn't yours, or it was deleted or is no longer shared with you."


def _mine(project_id):
    me = C.require_user()
    r = C.row_by_id(app_tables.projects, project_id)
    if r is None or r["user"] != me:
        return me, None
    return me, r


@anvil.server.callable(require_user=True)
def list_projects():
    me = C.require_user()
    rows = list(app_tables.projects.search(tables.order_by("updated", ascending=False), user=me))
    seats = [s for s in app_tables.crew.search(member=me, status="joined") if s["project"] is not None]
    return {"projects": [_summary(r) for r in rows], "shared": [_crew_summary(s["project"], s) for s in seats],
            "stats": {"count": len(rows), "minutes": round(sum(r["minutes"] or 0 for r in rows)),
                      "done": len([r for r in rows if r["status"] == "done"])}}


@anvil.server.callable(require_user=True)
def get_project(project_id):
    """One project with its full picture (a data URL)."""
    me, r, seat = reach(project_id)
    if r is None:
        return C.fail(GONE)
    d = _summary(r) if seat is None else _crew_summary(r, seat)
    d["image"] = C.data_url(r["image"])
    return C.ok(project=d)


@anvil.server.callable(require_user=True)
def create_project(data):
    """data: title, settings, and either stencil_id (start from the library) or image + thumb + w + h (an upload)."""
    me = C.require_user()
    if not isinstance(data, dict):
        return C.fail("Nothing to save.")
    if len(app_tables.projects.search(user=me)) >= MAX_PROJECTS:
        return C.fail("You have %d projects, the most we keep per person. Delete a finished one first." % MAX_PROJECTS)
    if C.rate_limited("create_project", 40, 3600):
        return C.fail("That's a lot of new projects in one hour. Please try again a bit later.")
    title = C.text(data.get("title"), 80) or "Untitled wall"
    settings = clean_settings(data.get("settings"))
    if data.get("stencil_id"):
        st = C.row_by_id(app_tables.stencils, data.get("stencil_id"))
        if st is None or not st["published"]:
            return C.fail("That stencil isn't in the library any more.")
        image, thumb, w, h, source = st["image"], st["thumb"], st["width_px"], st["height_px"], "stencil:" + (st["key"] or "")
        if not data.get("settings"):
            settings = clean_settings({"look": "lines", "width_cm": st["cm"] or 100})
        Stencils.bump_uses(st.get_id())
    else:
        image = C.media_from_data_url(data.get("image"), name="project")
        if image is None:
            return C.fail("Choose a JPEG, PNG or WebP picture (up to about 4 MB).")
        thumb = C.clean_thumb(data.get("thumb"))
        try:
            w, h = int(data.get("w") or 0), int(data.get("h") or 0)
        except (TypeError, ValueError):
            w, h = 0, 0
        if not (8 <= w <= 8000 and 8 <= h <= 8000):
            return C.fail("That picture's size looks wrong. Try another picture.")
        source = C.text(data.get("source"), 40) or "upload"
    stamp = C.now()
    r = app_tables.projects.add_row(user=me, title=title, image=image, thumb=thumb, width_px=w, height_px=h, settings=settings,
                                    done=clean_done(data.get("done")), minutes=float(_count(data.get("minutes"))),
                                    sessions=_count(data.get("sessions")),
                                    status="done" if data.get("status") == "done" else "tracing", notes=C.text(data.get("notes"), 2000, multiline=True),
                                    source=source, created=stamp, updated=stamp, last_traced=None, is_demo=False,
                                    hold=clean_hold(data.get("hold")), painted=clean_painted(data.get("painted")), traced=clean_times(data.get("traced"), data.get("done")))
    return C.ok(project=_summary(r))


@anvil.server.callable(require_user=True)
@tables.in_transaction
def update_project(project_id, patch):
    """patch may hold: title, settings (only the changed keys; merged), notes, status, hold (the marks), and either
    done_changes {"add", "del"} or, from an older page still open somewhere, done (the whole list)."""
    me, r = _mine(project_id)
    if r is None:
        return C.fail(GONE)
    if not isinstance(patch, dict):
        return C.fail("Nothing to save.")
    changes = {}
    if "title" in patch:
        t = C.text(patch["title"], 80)
        if len(t) < 1:
            return C.fail("Give the project a name.")
        changes["title"] = t
    if "settings" in patch:
        changes["settings"] = clean_settings(patch["settings"], r["settings"])
    if "notes" in patch:
        changes["notes"] = C.text(patch["notes"], 2000, multiline=True)
    if "status" in patch:
        if patch["status"] not in STATUSES:
            return C.fail("Unknown status.")
        changes["status"] = patch["status"]
    if "hold" in patch:
        changes["hold"] = clean_hold(patch["hold"])
    if "done_changes" in patch:
        add, gone = clean_changes(patch["done_changes"])
        changes.update(_merge_done(r, add, gone, 0))
    elif "done" in patch:
        changes.update(_whole_list(r, patch["done"]))
    changes["updated"] = C.now()
    r.update(**changes)
    return C.ok(project=_summary(r))


def _whole_list(r, done):
    want = clean_done(done)
    return dict(_merge_done(r, want, [c for c in (r["done"] or []) if c not in want], 0), done=want)


@anvil.server.callable(require_user=True)
@tables.in_transaction
def log_session(project_id, minutes, done=None, new_session=False, settings=None, changes=None):
    """Called from the tracing page every minute or so, and when the session ends. changes = {"add": [cells], "del": [cells]};
    done (the whole list) only comes from a page opened before this version. A second painter's minutes count on their own seat,
    their ticks go to the project, and they can't change its settings."""
    me, r, seat = reach(project_id)
    if r is None:
        return C.fail(GONE)
    try:
        add_min = max(0.0, min(240.0, float(minutes or 0)))
    except (TypeError, ValueError):
        return C.fail("Minutes must be a number.")
    out: dict = {"last_traced": C.now(), "updated": C.now()}
    if changes is not None:
        add, gone = clean_changes(changes)
        out.update(_merge_done(r, add, gone, seat_number(r, seat)))
    elif done is not None:
        out.update(_whole_list(r, done) if seat is None else _merge_done(r, clean_done(done), [], seat_number(r, seat)))
    if seat is None:
        out["minutes"] = round((r["minutes"] or 0) + add_min, 2)
        if new_session:
            out["sessions"] = (r["sessions"] or 0) + 1
        if isinstance(settings, dict):
            out["settings"] = clean_settings(settings, r["settings"])
    else:
        seat.update(minutes=round((seat["minutes"] or 0) + add_min, 2), last_seen=C.now())
    r.update(**out)
    return C.ok(project=_summary(r) if seat is None else _crew_summary(r, seat))


@anvil.server.callable(require_user=True)
@tables.in_transaction
def mark_wall(project_id, key, on):
    """A colour ("#c4552d") or a ladder zone ("z:0,1") is finished, or not after all. The owner and a second painter may both do it."""
    me, r, seat = reach(project_id)
    if r is None:
        return C.fail(GONE)
    if not isinstance(key, str) or not WALL_KEY.match(key):
        return C.fail("That part of the wall is unknown.")
    painted: dict = dict(r["painted"] or {})
    if on:
        painted.setdefault(key, int(C.now().timestamp()))
    else:
        painted.pop(key, None)
    if len(painted) > 400:
        return C.fail("That's more finished parts than we can keep for one wall.")
    r.update(painted=painted, updated=C.now())
    return C.ok(painted=painted)


@anvil.server.callable(require_user=True)
def wall_now(project_id):
    """What is finished right now, by everybody: the tracing page asks when two painters work on one wall."""
    me, r, seat = reach(project_id)
    if r is None:
        return C.fail(GONE)
    return C.ok(done=r["done"] or [], traced=r["traced"] or {}, painted=r["painted"] or {})


@anvil.server.callable(require_user=True)
def duplicate_project(project_id):
    me, r = _mine(project_id)
    if r is None:
        return C.fail("That project isn't yours, or it was deleted.")
    if len(app_tables.projects.search(user=me)) >= MAX_PROJECTS:
        return C.fail("You have %d projects, the most we keep per person." % MAX_PROJECTS)
    stamp = C.now()
    copy = app_tables.projects.add_row(user=me, title=(r["title"] + " (copy)")[:80], image=r["image"], thumb=r["thumb"],
                                       width_px=r["width_px"], height_px=r["height_px"], settings=clean_settings(None, r["settings"]),
                                       done=[], minutes=0, sessions=0, status="tracing", notes=r["notes"], source=r["source"],
                                       created=stamp, updated=stamp, last_traced=None, is_demo=False, hold={}, traced={}, painted={})
    return C.ok(project=_summary(copy))


@anvil.server.callable(require_user=True)
@tables.in_transaction
def delete_project(project_id):
    me, r = _mine(project_id)
    if r is not None:
        for table in (app_tables.share_links, app_tables.crew, app_tables.previews):   # its links, painters and client previews go with it
            for row in table.search(project=r):
                row.delete()
        r.delete()
    return C.ok()


def stats():
    rows = [r for r in app_tables.projects.search() if not r["is_demo"]]
    return {"projects": len(rows), "minutes": round(sum(r["minutes"] or 0 for r in rows)),
            "finished": len([r for r in rows if r["status"] == "done"])}

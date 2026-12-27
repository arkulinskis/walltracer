"""Hand the wall over: a second painter opens the owner's project and lines it up on the same marks (#join/<token>).

One link = one painter. The owner makes it for ONE project, the first signed-in person who accepts it gets the seat, and the
link is used up. A seat shows the picture, its size, the marks and what is done; never the notes, the minutes, the paint choices
of other projects or anybody's email. Ticks of both painters go into the same project (Projects.log_session merges changes).
The owner ends a seat at any time, the painter can leave; either way the project is closed to them at the next request.
An unused link stops after INVITE_DAYS (checked when somebody opens it; nothing runs in the background).
Free: FREE_SEATS seats at a time over all your projects; lifetime access: MAX_SEATS.
"""
import datetime as dt
import re
import secrets

import anvil.server
from anvil.tables import app_tables
import anvil.tables as tables

from . import common as C
from . import Lifetime, Projects

FREE_SEATS = 1
MAX_SEATS = 10
INVITE_DAYS = 14
TOKEN = re.compile(r"^[A-Za-z0-9_-]{20,40}$")
DEAD = "This link was used already, was ended, or isn't complete. Ask the painter who sent it for a new one."


def _expired(s):
    return s["status"] == "invited" and s["created"] is not None and C.now() - s["created"] > dt.timedelta(days=INVITE_DAYS)


def _seat(s):
    p = s["project"]
    return {"id": s.get_id(), "label": s["label"] or "", "status": "expired" if _expired(s) else s["status"], "token": s["token"] if s["status"] == "invited" else "",
            "name": C.short_name(s["member"], "") if s["status"] == "joined" else "", "minutes": round(s["minutes"] or 0, 1), "number": int(s["number"] or 1),
            "squares": len([t for t in (p["traced"] or {}).values() if t[1] == s["number"]]) if p is not None else 0,
            "title": p["title"] if p is not None else "", "joined": C.iso(s["joined"]), "last_seen": C.iso(s["last_seen"])}


def _open_seats(me):
    return [s for s in app_tables.crew.search(owner=me) if s["status"] in ("invited", "joined") and not _expired(s)]


@anvil.server.callable(require_user=True)
def crew_state(project_id):
    """The painters of one project (owner only) and how many seats this person uses."""
    me = C.require_user()
    r = C.row_by_id(app_tables.projects, project_id)
    if r is None or r["user"] != me:
        return C.fail("Only the owner of this wall can hand it over.")
    mine = [s for s in app_tables.crew.search(tables.order_by("created"), project=r) if s["status"] != "ended"]
    return C.ok(seats=[_seat(s) for s in mine], used=len(_open_seats(me)), limit=MAX_SEATS if Lifetime.unlocked(me) else FREE_SEATS, most=MAX_SEATS, days=INVITE_DAYS,
                my_name=me["display_name"] or "")


@anvil.server.callable(require_user=True)
@tables.in_transaction
def crew_invite(project_id, label=""):
    """A link for one more painter. {"full": True} when every seat is in use."""
    me = C.require_user()
    r = C.row_by_id(app_tables.projects, project_id)
    if r is None or r["user"] != me:
        return C.fail("Only the owner of this wall can hand it over.")
    paid = Lifetime.unlocked(me)
    if len(_open_seats(me)) >= (MAX_SEATS if paid else FREE_SEATS):
        if paid:
            return C.fail("You have %d painters or open links, the most per person. End one first." % MAX_SEATS)
        return {"ok": True, "full": True, "seat": None}
    numbers = [int(s["number"] or 0) for s in app_tables.crew.search(project=r)]
    s = app_tables.crew.add_row(token=secrets.token_urlsafe(18), project=r, owner=me, member=None, label=C.text(label, 40), status="invited",
                                number=max(numbers + [0]) + 1, minutes=0, created=C.now(), joined=None, ended=None, last_seen=None)
    return C.ok(seat=_seat(s))


@anvil.server.callable(require_user=True)
@tables.in_transaction
def crew_end(seat_id):
    """The owner ends a seat or takes an unused link back; the painter leaves. What was painted stays ticked."""
    me = C.require_user()
    s = C.row_by_id(app_tables.crew, seat_id)
    if s is None:
        return C.ok()
    if s["owner"] != me and s["member"] != me:
        return C.fail("That isn't your wall.")
    if s["status"] != "ended":
        s.update(status="ended", ended=C.now())
    return C.ok()


def _by_token(token):
    if not isinstance(token, str) or not TOKEN.match(token):
        return None
    s = app_tables.crew.get(token=token)
    return None if s is None or s["project"] is None else s


@anvil.server.callable
def crew_peek(token):
    """Public: what an invitation is for, before signing in. The same answer for a wrong, used or ended link."""
    if C.rate_limited("crew_peek", 60, 3600):
        return C.fail("That's a lot of links in one hour. Please try again later.")
    s, me = _by_token(token), C.me()
    if s is None:
        return C.fail(DEAD)
    if s["status"] == "joined" and me is not None and s["member"] == me:
        return C.ok(state="joined", project=s["project"].get_id(), title=s["project"]["title"])
    if s["status"] != "invited" or _expired(s):
        return C.fail(DEAD)
    p = s["project"]
    return C.ok(state="own" if me is not None and s["owner"] == me else "open", title=p["title"], thumb=p["thumb"], owner=C.short_name(s["owner"]),
                marks=len((p["hold"] or {}).get("marks") or []), w=p["width_px"] or 1000, h=p["height_px"] or 1000,
                settings=Projects.clean_settings(None, p["settings"]))


@anvil.server.callable(require_user=True)
@tables.in_transaction
def crew_join(token):
    """The first signed-in person who accepts gets the seat (the row is read inside the transaction, so two can't both win)."""
    me = C.require_user()
    s = _by_token(token)
    if s is None or s["status"] == "ended":
        return C.fail(DEAD)
    p = s["project"]
    if s["owner"] == me:
        return C.fail("This is your own wall. Send the link to the painter who takes over.")
    if s["status"] == "joined":
        return C.ok(project=p.get_id()) if s["member"] == me else C.fail(DEAD)
    if _expired(s):
        return C.fail(DEAD)
    for other in app_tables.crew.search(project=p, member=me, status="joined"):   # already on this wall: the link stays free
        return C.ok(project=other["project"].get_id())
    s.update(member=me, status="joined", joined=C.now(), last_seen=C.now())
    return C.ok(project=p.get_id())

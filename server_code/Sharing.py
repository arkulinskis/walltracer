"""Shared links (#see/<token>): a read-only look at ONE project for whoever has the link, and reports about public pictures.

A link shows the picture, its title, size, room and paint list. Never the owner's name or email, notes, minutes or other projects.
The owner turns it off at any time (the row is deleted, the address stops working at once); deleting the project does the
same. An admin can block a link after a report. Everyone may have FREE_LINKS links at a time, lifetime access gives MAX_LINKS.
"""
import re
import secrets

import anvil.server
from anvil.tables import app_tables
import anvil.tables as tables

from . import common as C
from . import Lifetime, Projects

FREE_LINKS = 2
MAX_LINKS = 25
TOKEN = re.compile(r"^[A-Za-z0-9_-]{20,40}$")
KINDS = ("share", "showcase", "preview")
REASONS = ("rights", "person", "harmful", "other")


def _link(r):
    p = r["project"]
    return {"id": r.get_id(), "token": r["token"], "title": p["title"] if p is not None else "", "views": r["views"] or 0,
            "blocked": bool(r["blocked"]), "created": C.iso(r["created"]), "project": p.get_id() if p is not None else ""}


@anvil.server.callable(require_user=True)
def share_state(project_id):
    """The link of one project (or None) and how many links this person uses."""
    me = C.require_user()
    r = C.row_by_id(app_tables.projects, project_id)
    if r is None or r["user"] != me:
        return C.fail("That project isn't yours, or it was deleted.")
    rows = list(app_tables.share_links.search(tables.order_by("created", ascending=False), user=me))
    mine = [x for x in rows if x["project"] == r]
    return C.ok(link=_link(mine[0]) if mine else None, others=[_link(x) for x in rows if x["project"] != r and x["project"] is not None],
                used=len(rows), limit=MAX_LINKS if Lifetime.unlocked(me) else FREE_LINKS, most=MAX_LINKS)


@anvil.server.callable(require_user=True)
@tables.in_transaction
def share_create(project_id):
    """Make (or return) the link of a project. {"full": True} when all links are in use."""
    me = C.require_user()
    r = C.row_by_id(app_tables.projects, project_id)
    if r is None or r["user"] != me:
        return C.fail("That project isn't yours, or it was deleted.")
    rows = list(app_tables.share_links.search(user=me))
    for x in rows:
        if x["project"] == r:
            return C.ok(link=_link(x))
    paid = Lifetime.unlocked(me)
    if len(rows) >= (MAX_LINKS if paid else FREE_LINKS):
        if paid:
            return C.fail("You have %d shared links, the most per person. Turn one off first." % MAX_LINKS)
        return {"ok": True, "full": True, "link": None}
    x = app_tables.share_links.add_row(token=secrets.token_urlsafe(18), project=r, user=me, views=0, blocked=False, created=C.now())
    return C.ok(link=_link(x))


@anvil.server.callable(require_user=True)
def share_stop(link_id):
    """Turn a link off for good (a new one gets a new address)."""
    me = C.require_user()
    x = C.row_by_id(app_tables.share_links, link_id)
    if x is not None:
        if x["user"] != me:
            return C.fail("That link isn't yours.")
        if x["blocked"]:   # deleting it would let the same picture get a fresh link
            return C.fail("An admin blocked this link after a report, so nobody can open it. Write to us if you think that is a mistake.")
        x.delete()
    return C.ok()


@tables.in_transaction(relaxed=True)
def count_view(table, row_id):
    x = C.row_by_id(table, row_id)
    if x is not None:
        x["views"] = (x["views"] or 0) + 1


def _by_token(token):
    if not isinstance(token, str) or not TOKEN.match(token):
        return None
    x = app_tables.share_links.get(token=token)
    return None if x is None or x["project"] is None else x


@anvil.server.callable
def share_open(token):
    """Public: what a shared link shows. The same answer for a wrong, turned-off or blocked link."""
    if C.rate_limited("share_open", 120, 3600):
        return C.fail("That's a lot of links in one hour. Please try again later.")
    x = _by_token(token)
    if x is None or (x["blocked"] and not C.is_admin(C.me())):
        return C.fail("This link was turned off, or the address isn't complete.")
    p, me = x["project"], C.me()
    mine = me is not None and x["user"] == me
    if not mine:
        count_view(app_tables.share_links, x.get_id())
    return C.ok(mine=mine, project={"id": "", "title": p["title"], "w": p["width_px"] or 1000, "h": p["height_px"] or 1000,
                                    "source": (p["source"] or "upload").split(":")[0], "settings": Projects.clean_settings(None, p["settings"]),
                                    "image": C.data_url(p["image"])})


# ------------------------------------------------------------------------------------------------ reports
@anvil.server.callable
def report_content(kind, target, reason, details=""):
    """Public: someone tells us a shared link or a Showcase wall should not be there. target = the link's token or the post's id."""
    if kind not in KINDS or reason not in REASONS:
        return C.fail("Choose what is wrong with it.")
    if C.rate_limited("report_content", 6, 3600):
        return C.fail("Thank you, we already have several reports from you. Please try again later.")
    if kind == "share":
        x = _by_token(target)
        title = x["project"]["title"] if x is not None else None
    elif kind == "preview":
        x = app_tables.previews.get(token=target) if isinstance(target, str) and TOKEN.match(target) else None
        title = x["title"] if x is not None else None
    else:
        x = C.row_by_id(app_tables.showcase, target)
        title = x["title"] if x is not None else None
    if x is None:
        return C.fail("That picture isn't there any more.")
    app_tables.reports.add_row(kind=kind, target=target, title=title, reason=reason, details=C.text(details, 600, multiline=True),
                               user=C.me(), status="new", created=C.now())
    return C.ok()


def new_reports():
    return len(app_tables.reports.search(status="new"))


@anvil.server.callable(require_user=True)
def admin_reports():
    """Open reports first, then the last closed ones, each with what it is about."""
    C.require_admin()
    out = []
    rows = list(app_tables.reports.search(tables.order_by("created", ascending=False)))
    rows = [r for r in rows if r["status"] == "new"] + [r for r in rows if r["status"] != "new"][:30]
    for r in rows:
        thumb, gone, hidden = None, True, False
        if r["kind"] == "share":
            x = _by_token(r["target"])
            if x is not None:
                thumb, gone, hidden = x["project"]["thumb"], False, bool(x["blocked"])
        elif r["kind"] == "preview":
            x = app_tables.previews.get(token=r["target"])
            if x is not None:
                thumb, gone, hidden = x["thumb"], False, bool(x["blocked"])
        else:
            x = C.row_by_id(app_tables.showcase, r["target"])
            if x is not None:
                thumb, gone, hidden = x["thumb"], False, x["status"] != "approved"
        out.append({"id": r.get_id(), "kind": r["kind"], "target": r["target"], "title": r["title"], "reason": r["reason"], "details": r["details"] or "",
                    "status": r["status"], "created": C.iso(r["created"]), "thumb": thumb, "gone": gone, "hidden": hidden})
    return {"reports": out, "new": new_reports()}


@anvil.server.callable(require_user=True)
def admin_close_report(report_id, take_down):
    """Take the picture off the public pages (a link is blocked, a wall goes to Rejected), or leave it up. Both close the report."""
    C.require_admin()
    r = C.row_by_id(app_tables.reports, report_id)
    if r is None:
        return C.fail("That report no longer exists.")
    if take_down:
        if r["kind"] == "share":
            x = _by_token(r["target"])
            if x is not None:
                x["blocked"] = True
        elif r["kind"] == "preview":
            x = app_tables.previews.get(token=r["target"])
            if x is not None:
                x["blocked"] = True
        else:
            x = C.row_by_id(app_tables.showcase, r["target"])
            if x is not None:
                x["status"] = "rejected"
        for other in app_tables.reports.search(kind=r["kind"], target=r["target"], status="new"):
            other["status"] = "removed"
        r["status"] = "removed"
    else:
        r["status"] = "kept"
    return C.ok()

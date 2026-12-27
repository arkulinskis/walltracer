"""Client previews (#preview/<token>): the design on a photo of the client's wall, for a yes or a change before painting.

The painter makes the picture in the browser (#mockup) and sends it: the photo before, the photo with the design, a title, the
size and a note. Each preview is a fixed snapshot: nothing in it can be edited afterwards, a new version is a new preview with
its own link. The client needs no account: they approve (with a name they type) or ask for a change. An approval stores what was
approved (the snapshot and its fingerprint) and when, and stays as it is. It is a preview, not a contract; the page says so.
The painter's name is only shown when they typed one. No emails are sent. Links can be closed; an admin can block one.
Free: FREE_OPEN previews at a time; lifetime access: MAX_OPEN.
"""
import hashlib
import re
import secrets

import anvil.server
from anvil.tables import app_tables
import anvil.tables as tables

from . import common as C
from . import Lifetime

FREE_OPEN = 2
MAX_OPEN = 40
TOKEN = re.compile(r"^[A-Za-z0-9_-]{20,40}$")
DEAD = "This preview was closed, or the address isn't complete. Ask the painter for a new link."


def _row(x):
    return {"id": x.get_id(), "token": x["token"], "title": x["title"], "size": x["size"] or "", "note": x["note"] or "", "thumb": x["thumb"], "version": int(x["version"] or 1),
            "status": x["status"], "client_name": x["client_name"] or "", "client_note": x["client_note"] or "", "decided": C.iso(x["decided"]), "print": (x["print"] or "")[:12],
            "views": x["views"] or 0, "closed": bool(x["closed"]), "blocked": bool(x["blocked"]), "created": C.iso(x["created"])}


@anvil.server.callable(require_user=True)
def preview_list(project_id):
    me = C.require_user()
    p = C.row_by_id(app_tables.projects, project_id)
    if p is None or p["user"] != me:
        return C.fail("That project isn't yours, or it was deleted.")
    rows = app_tables.previews.search(tables.order_by("version", ascending=False), project=p)
    return C.ok(previews=[_row(x) for x in rows], used=len(app_tables.previews.search(user=me, closed=False)),
                limit=MAX_OPEN if Lifetime.unlocked(me) else FREE_OPEN, most=MAX_OPEN, my_name=me["display_name"] or "")


@anvil.server.callable(require_user=True)
def preview_create(project_id, data):
    """data: before, after (JPEG/PNG/WebP data URLs of the same size), thumb, size, note."""
    me = C.require_user()
    if not isinstance(data, dict):
        return C.fail("Nothing to send.")
    if C.rate_limited("preview_create", 30, 3600):
        return C.fail("That's a lot of previews in one hour. Please try again a bit later.")
    before, after = (C.media_from_data_url(data.get(k), name=k) for k in ("before", "after"))
    if before is None or after is None:
        return C.fail("The preview needs a photo of the wall. Add one and try again.")
    return _add(project_id, before, after, hashlib.sha256(after.get_bytes()).hexdigest(), C.clean_thumb(data.get("thumb")), C.text(data.get("size"), 60),
                C.text(data.get("note"), 600, multiline=True))


@tables.in_transaction
def _add(project_id, before, after, fingerprint, thumb, size, note):
    me = C.require_user()
    p = C.row_by_id(app_tables.projects, project_id)
    if p is None or p["user"] != me:
        return C.fail("That project isn't yours, or it was deleted.")
    paid = Lifetime.unlocked(me)
    if len(app_tables.previews.search(user=me, closed=False)) >= (MAX_OPEN if paid else FREE_OPEN):
        if paid:
            return C.fail("You have %d open previews, the most per person. Close an old one first." % MAX_OPEN)
        return {"ok": True, "full": True, "preview": None}
    versions = [int(x["version"] or 0) for x in app_tables.previews.search(project=p)]
    x = app_tables.previews.add_row(token=secrets.token_urlsafe(18), project=p, user=me, version=max(versions + [0]) + 1, title=p["title"], size=size, note=note,
                                    before=before, after=after, print=fingerprint, thumb=thumb, status="waiting", client_name="", client_note="", decided=None,
                                    views=0, closed=False, blocked=False, created=C.now())
    return C.ok(preview=_row(x))


@anvil.server.callable(require_user=True)
@tables.in_transaction
def preview_close(preview_id):
    """The link stops working. The preview and its answer stay in the painter's list."""
    me = C.require_user()
    x = C.row_by_id(app_tables.previews, preview_id)
    if x is not None:
        if x["user"] != me:
            return C.fail("That preview isn't yours.")
        x["closed"] = True
    return C.ok()


@anvil.server.callable(require_user=True)
def preview_picture(preview_id):
    """The stored picture of one of your own previews: what exactly was approved."""
    me = C.require_user()
    x = C.row_by_id(app_tables.previews, preview_id)
    if x is None or x["user"] != me:
        return C.fail("That preview isn't yours.")
    return C.ok(after=C.data_url(x["after"]), preview=_row(x))


def _by_token(token):
    if not isinstance(token, str) or not TOKEN.match(token):
        return None
    x = app_tables.previews.get(token=token)
    return None if x is None or x["project"] is None or x["closed"] or x["blocked"] else x


@anvil.server.callable
def preview_open(token):
    """Public: one preview for the client. The same answer for a wrong, closed or blocked link."""
    if C.rate_limited("preview_open", 120, 3600):
        return C.fail("That's a lot of links in one hour. Please try again later.")
    x, me = _by_token(token), C.me()
    if x is None:
        return C.fail(DEAD)
    mine = me is not None and x["user"] == me
    if not mine:
        _seen(x.get_id())
    return C.ok(mine=mine, title=x["title"], size=x["size"] or "", note=x["note"] or "", version=int(x["version"] or 1), painter=C.short_name(x["user"], ""),
                before=C.data_url(x["before"]), after=C.data_url(x["after"]), status=x["status"], client_name=x["client_name"] or "", client_note=x["client_note"] or "",
                decided=C.iso(x["decided"]), created=C.iso(x["created"]), print=(x["print"] or "")[:12])


@tables.in_transaction(relaxed=True)
def _seen(row_id):
    x = C.row_by_id(app_tables.previews, row_id)
    if x is not None:
        x["views"] = (x["views"] or 0) + 1


@anvil.server.callable
def preview_answer(token, answer, name, note=""):
    """Public: "approved" or "change". An approval is final for this version; a change may still turn into an approval."""
    if answer not in ("approved", "change"):
        return C.fail("Choose Approve or Ask for a change.")
    name, note = C.text(name, 60), C.text(note, 1000, multiline=True)
    if len(name) < 2:
        return C.fail("Please type your name, so the painter knows who answered.")
    if answer == "change" and len(note) < 3:
        return C.fail("Please write what should change.")
    if C.rate_limited("preview_answer", 20, 3600):
        return C.fail("That's a lot of answers in one hour. Please try again later.")
    return _answer(token, answer, name, note)


@tables.in_transaction
def _answer(token, answer, name, note):
    x, me = _by_token(token), C.me()
    if x is None:
        return C.fail(DEAD)
    if me is not None and x["user"] == me:
        return C.fail("This is your own preview. Your client answers it.")
    if x["status"] == "approved":
        return C.fail("This version was already approved by %s. If something should change now, please talk to the painter." % (x["client_name"] or "someone"))
    x.update(status=answer, client_name=name, client_note=note, decided=C.now())
    return C.ok(status=answer, client_name=name, client_note=note, decided=C.iso(x["decided"]))

from anvil import *
from anvil.js import window

from ._anvil_designer import ClientTemplate
from ... import lifetime, router, state, wt


class Client(ClientTemplate):
    """#client/<id>: previews for a client (server: Previews.py). The picture comes from #mockup ("Send to a client"), which
    leaves it in WT.previewDraft; here the painter adds a note and makes the link. Below: every version with its answer."""

    waits = True

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.pid = args[0] if args else ""
        self.draft: dict = {}
        for link in (self.back_link, self.photo_link):
            state.set_attr(link, "href", router.href("mockup", self.pid))

    @handle("", "show")
    def form_show(self, **event_args):
        d = wt.WT.previewDraft
        if d and str(d.id) == self.pid:
            self.draft = wt.py_value(d) or {}
        self.load()
        window.UI_READY = True

    def load(self):
        r = state.ask("preview_list", self.pid)   # (a project kept in this browser has no such row: the server says so)
        ok, d = bool(r.get("ok")), self.dom_nodes
        self.body.visible, self.problem.visible = ok, not ok
        if not ok:
            d["problem_text"].textContent = r.get("error") or ""
            return
        self.new_part.visible = bool(self.draft)
        self.start_part.visible = not self.draft
        if self.draft:
            wt.WT.map.compare(d["compare"], self.draft["before"], self.draft["after"], "")
        items = r["previews"]
        self.list_panel.items = [dict(x, host=self) for x in items]
        self.list_part.visible = bool(items)
        d["used"].textContent = "%d of %d open previews in use over all your walls. Close one to free its place." % (r["used"], r["limit"])
        self.nameless.visible = not r["my_name"]

    @handle("make_button", "click")
    def make_button_click(self, **event_args):
        r = state.call("preview_create", self.pid, {"before": self.draft["before"], "after": self.draft["after"], "thumb": self.draft["thumb"], "size": self.draft["size"], "note": self.dom_nodes["note"].value or ""})
        if r is None:
            return
        if r.get("full"):
            lifetime.offer("More than 2 open client previews")
            return
        self.draft = {}
        wt.WT.previewDraft = None
        self.load()
        self.copy_link(r["preview"])

    def url(self, x):
        return str(window.location.origin) + str(window.location.pathname) + router.href("preview", x["token"])

    # ---- Items/PreviewRow calls these
    def copy_link(self, x):
        wt.copy(self.url(x), "Link copied. Send it to your client.", True)

    def close(self, x):
        if confirm("The link stops working at once. The picture and the answer stay in this list.", title="Close version %d?" % x["version"],
                   buttons=[("Keep it open", False), ("Close it", True)], role="app-dialog"):
            if state.call("preview_close", x["id"]) is not None:
                self.load()

    def keep_picture(self, x):
        """The stored picture of a version, exactly as the client saw it, as a file."""
        r = state.call("preview_picture", x["id"])
        if r is not None:
            wt.WT.map.save(r["after"], "%s version %d.jpg" % (x["title"], x["version"]))

import json

from anvil import *
from anvil.js import window

from ._anvil_designer import SeeTemplate
from ... import router, state, wt
from ...Dialogs.Report import Report


class See(SeeTemplate):
    """#see/<token>: a shared picture, read-only (server: Sharing.share_open). Anyone can look round the room, copy the
    picture into their own studio (this browser or their account), or report it. Changes of light or view are not saved."""

    waits = True

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.token = args[0] if args else ""
        self.project: dict = {}

    @handle("", "show")
    def form_show(self, **event_args):
        r: dict = state.call_quiet("share_open", self.token) or {"ok": False, "error": "You seem to be offline. Try again in a moment."}
        ok = bool(r.get("ok"))
        self.body.visible, self.problem.visible = ok, not ok
        if ok:
            p = self.project = r["project"]
            self.mine_note.visible = r["mine"]
            window.document.title = p["title"] + " · " + router.APP_NAME
            self.dom_nodes["title"].textContent = p["title"]
            self.dom_nodes["lead"].textContent = "%s, shown at its real size" % wt.fmt_size(p)
            if self.scene.load(p, fixed=True):
                f = self.scene.facts()
                for key in ("w", "h", "bottom", "left"):
                    self.dom_nodes["f_" + key].textContent = f[key]
                self.dom_nodes["verdict"].textContent = " ".join(v["text"] for v in f["verdict"])
                wt.WT.paintPage.mini(self.dom_nodes["paints"], self.scene.ctl.image(), json.dumps({k: v for k, v in p.items() if k != "image"}))
        else:
            self.dom_nodes["problem_text"].textContent = str(r.get("error") or "")
        window.UI_READY = True

    @handle("copy_button", "click")
    def copy_button_click(self, **event_args):
        p = wt.attempt(wt.WT.room.copyOf(json.dumps(self.project)))
        if p:
            state.toast("A copy is in your studio. Nobody else sees what you change.", "ok")
            router.go("room", p["id"])

    def report_click(self, event):
        alert(Report(kind="share", target=self.token), buttons=[], role="app-dialog", dismissible=True)

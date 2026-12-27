from anvil import *

from ._anvil_designer import AdminReportTemplate
from ... import router, state

WHY = {"rights": "Uses someone's work or brand", "person": "Shows a person who did not agree", "harmful": "Hateful, sexual or violent", "other": "Something else"}
DONE = {"removed": "taken down", "kept": "left up"}


class AdminReport(AdminReportTemplate):
    """Admin, Reports: one report about a shared link, a client preview or a Showcase wall. item = a report from admin_reports plus host (the Admin page)."""

    def __init__(self, **properties):
        super().__init__(**properties)
        r, d = self.item, self.dom_nodes
        state.set_attr(self.photo, "src", r.get("thumb") or "_/theme/icon.svg")
        d["title"].textContent = r["title"] or "Untitled"
        bits = [{"share": "Shared link", "preview": "Client preview"}.get(r["kind"], "Showcase"), WHY.get(r["reason"], r["reason"]), state.ago(r["created"])]
        if r["gone"]:
            bits.append("already gone")
        elif r["hidden"]:
            bits.append("not public now")
        if r["status"] != "new":
            bits.append(DONE.get(r["status"], r["status"]))
        d["what"].textContent = " · ".join(b for b in bits if b)
        d["details"].textContent = r["details"]
        self.open_link.visible = r["kind"] in ("share", "preview") and not r["gone"]
        state.set_attr(self.open_link, "href", router.href("preview" if r["kind"] == "preview" else "see", r["target"]))
        self.down_button.visible = not r["gone"] and not r["hidden"]
        self.keep_button.visible = r["status"] == "new"

    @handle("down_button", "click")
    def down_button_click(self, **event_args):
        self.item["host"].close_report(self.item, True)

    @handle("keep_button", "click")
    def keep_button_click(self, **event_args):
        self.item["host"].close_report(self.item, False)

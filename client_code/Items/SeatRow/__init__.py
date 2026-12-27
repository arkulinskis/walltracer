from anvil import *

from ._anvil_designer import SeatRowTemplate
from ... import state


class SeatRow(SeatRowTemplate):
    """One painter, or one open link, in Pages/Hold. item = a seat from crew_state plus host and days."""

    def __init__(self, **properties):
        super().__init__(**properties)
        s, d = self.item, self.dom_nodes
        who = s["name"] or s["label"] or ("A painter" if s["status"] == "joined" else "Open link")
        d["who"].textContent = who + (" (%s)" % s["label"] if s["name"] and s["label"] else "")
        d["what"].textContent = {
            "joined": "Joined %s. %s ticked, %d minutes." % (state.short_date(s["joined"]), state.plural(s["squares"], "square"), round(s["minutes"])),
            "invited": "Nobody has used this link yet.",
            "expired": "This link is older than %d days and stopped working." % s["days"]}.get(s["status"], "")
        self.copy.visible = s["status"] == "invited"
        d["end_text"].textContent = "End" if s["status"] == "joined" else "Remove"
        state.set_attr(self.end, "aria-label", "%s: %s" % (d["end_text"].textContent, who))

    def copy_click(self, event):
        self.item["host"].copy_seat(self.item)

    def end_click(self, event):
        self.item["host"].end_seat(self.item)

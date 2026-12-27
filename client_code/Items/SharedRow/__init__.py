from anvil import *

from ._anvil_designer import SharedRowTemplate
from ... import router, state, wt


class SharedRow(SharedRowTemplate):
    """A wall another painter handed over to you (studio). item = the project as a second painter sees it (Projects.reach)."""

    def __init__(self, **properties):
        super().__init__(**properties)
        p, d = self.item, self.dom_nodes
        if p.get("thumb"):
            state.set_attr(self.thumb, "src", p["thumb"])
        n = len((p.get("hold") or {}).get("marks") or [])
        d["title"].textContent = p["title"]
        d["what"].textContent = "From %s · %s · %s" % (p["owner"], wt.fmt_size(p), state.plural(n, "mark") if n else "no marks yet")
        for link, page in ((self.marks_link, "hold"), (self.zones_link, "ladder"), (self.trace_link, "trace")):
            state.set_attr(link, "href", router.href(page, p["id"]))

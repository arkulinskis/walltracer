from anvil import *
import anvil.js

from ._anvil_designer import LinkRowTemplate
from ... import state


class LinkRow(LinkRowTemplate):
    """One of your other shared links in Dialogs/ShareLink. item = a link from share_state plus host (the dialog)."""

    def __init__(self, **properties):
        super().__init__(**properties)
        x = self.item
        anvil.js.get_dom_node(self.open_link).textContent = x["title"]
        state.set_attr(self.open_link, "href", x["host"].url(x))
        self.dom_nodes["views"].textContent = "blocked" if x["blocked"] else "opened %s" % state.plural(int(x["views"]), "time")
        state.set_attr(self.stop, "aria-label", "Turn off the link to %s" % x["title"])

    def stop_click(self, event):
        self.item["host"].stop(self.item)

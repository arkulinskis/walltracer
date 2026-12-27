from anvil import *

from ._anvil_designer import ZoneRowTemplate
from ... import state


class ZoneRow(ZoneRowTemplate):
    """One zone in Pages/Ladder. item = a zone from WT.map.zones(...).info() plus host."""

    def __init__(self, **properties):
        super().__init__(**properties)
        z, d = self.item, self.dom_nodes
        d["box"].checked = z["on"]
        d["box"].setAttribute("data-key", z["key"])
        d["name"].textContent = z["name"] + (", do this next" if z["next"] else "")
        d["where"].textContent = z["where"]
        self.row.classes["on"], self.row.classes["next"] = z["on"], z["next"]

    def tick(self, event):
        self.item["host"].toggle(self.item["key"])

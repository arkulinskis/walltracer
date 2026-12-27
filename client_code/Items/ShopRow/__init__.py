from anvil import *

from ._anvil_designer import ShopRowTemplate


class ShopRow(ShopRowTemplate):
    """One paint to buy in Pages/Paint. item = {key, name, nos, hex, buyText, needText, have, host}; the tick stays in this browser."""

    def __init__(self, **properties):
        super().__init__(**properties)
        x, d = self.item, self.dom_nodes
        d["box"].checked = x["have"]
        d["dot"].hidden = not x["hex"]
        if x["hex"]:
            d["dot"].style.background = x["hex"][0]
        name = "Colour %d" % x["nos"][0] if x["hex"] and x["name"] == x["hex"][0] else x["name"]
        d["name"].textContent = name + (" (colours %s)" % ", ".join(str(n) for n in x["nos"]) if len(x["nos"]) > 1 else "")
        d["buy"].textContent = x["buyText"]

    def tick(self, event):
        self.item["host"].set_have(self.item["key"], bool(event.currentTarget.checked))

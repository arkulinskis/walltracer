from anvil import *
import anvil.js

from ._anvil_designer import PaintRowTemplate
from ... import state


class PaintRow(PaintRowTemplate):
    """One colour of the paint list. item = a row of WT.plan.list plus host (the Paint page) and on (its colour is lit up)."""

    def __init__(self, **properties):
        super().__init__(**properties)
        r, d = self.item, self.dom_nodes
        sw = anvil.js.get_dom_node(self.swatch)
        sw.style.background = r["hex"]
        state.set_attr(self.swatch, "aria-label", "Show only colour %d on the map" % r["no"])
        state.set_attr(self.swatch, "aria-pressed", "true" if r["on"] else "false")
        self.row.classes["on"], self.row.classes["skipped"] = r["on"], r["skip"]
        d["no"].textContent, d["hex"].textContent, d["area"].textContent = str(r["no"]), r["hex"], r["areaText"]
        d["need"].textContent = r["needText"]
        d["buy"].textContent = "" if r["skip"] else "buy " + r["buyText"]
        self.name_box.text = r["name"]
        state.set_control_attr(self.name_box, "aria-label", "Name of paint %d" % r["no"])
        state.set_control_attr(self.name_box, "maxlength", 60)
        d_skip = anvil.js.get_dom_node(self.skip)
        d_skip.textContent = "Paint it" if r["skip"] else "Leave it bare"
        state.set_attr(self.skip, "aria-label", "%s: colour %d" % (d_skip.textContent, r["no"]))

        self.done.visible, self.skip.visible = not r["skip"], not r["done"]
        self.row.classes["wl-painted"] = r["done"]
        d["done_text"].textContent = "Finished ✓" if r["done"] else "Finished"
        state.set_attr(self.done, "aria-pressed", "true" if r["done"] else "false")
        state.set_attr(self.done, "aria-label", "Colour %d is finished" % r["no"])

    def done_click(self, event):
        self.item["host"].set_done(self.item["hex"], not self.item["done"])

    def look_click(self, event):
        self.item["host"].look_at(self.item["hex"])

    def skip_click(self, event):
        self.item["host"].set_skip(self.item["hex"], not self.item["skip"])

    @handle("name_box", "lost_focus")
    def name_box_lost_focus(self, **event_args):
        name = (self.name_box.text or "").strip()
        if name != self.item["name"]:
            self.item["name"] = name
            self.item["host"].set_name(self.item["hex"], name)

    @handle("name_box", "pressed_enter")
    def name_box_pressed_enter(self, **event_args):
        self.name_box_lost_focus()

from anvil import *

from ._anvil_designer import MarkRowTemplate
from ... import state


class MarkRow(MarkRowTemplate):
    """One mark in Pages/Hold. item = {i, letter, name, where, fixed, host}."""

    def __init__(self, **properties):
        super().__init__(**properties)
        m, d = self.item, self.dom_nodes
        d["letter"].textContent, d["where"].textContent = m["letter"], m["where"]
        self.name_box.text = m["name"]
        state.set_control_attr(self.name_box, "aria-label", "What is mark %s?" % m["letter"])
        state.set_control_attr(self.name_box, "maxlength", 40)
        self.name_box.enabled = not m["host"].crew
        self.remove.visible = not m["fixed"]
        state.set_attr(self.remove, "aria-label", "Remove mark %s" % m["letter"])

    @handle("name_box", "lost_focus")
    def name_box_lost_focus(self, **event_args):
        name = (self.name_box.text or "").strip()
        if name != self.item["name"]:
            self.item["name"] = name
            self.item["host"].rename_mark(self.item["i"], name)

    @handle("name_box", "pressed_enter")
    def name_box_pressed_enter(self, **event_args):
        self.name_box_lost_focus()

    def remove_click(self, event):
        self.item["host"].remove_mark(self.item["i"])

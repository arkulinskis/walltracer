import json

from anvil import *
from anvil.js import window

from ._anvil_designer import CostTemplate
from ... import state, wt

KEYS = ("murals", "days", "years", "headset", "keep", "app", "rent", "trip", "projector", "lamp")
# Example prices in US dollars with their source, checked 27 December 2026 (the page names them).
START = {"murals": 4, "days": 2, "years": 2, "headset": 350, "keep": 0, "app": 0, "rent": 60, "trip": 20, "projector": 360, "lamp": 20}
NAMES = {"headset": "a headset", "rent": "renting a projector", "own": "your own projector"}


class Cost(CostTemplate):
    """#cost: a headset, a rented projector or an own projector, by the number of murals a year (sums: WT.cost in wt-wall.js).
    Everybody can use it; the numbers stay in this browser. It says so when a projector is cheaper."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        kept = wt.py_value(state.store_get("cost")) or {}
        self.values: dict = dict(START, **{k: v for k, v in kept.items() if k in START and isinstance(v, (int, float))})
        self.fill()
        self.draw()

    def fill(self):
        for k in KEYS:
            v = self.values[k]
            self.dom_nodes["n_" + k].value = str(int(v) if v == int(v) else v)

    def number_input(self, event):
        t = event.currentTarget
        try:
            v = float(str(t.value).replace(",", ".") or 0)
        except ValueError:
            return
        if 0 <= v <= 1000000:
            self.values[t.getAttribute("data-key")] = v
            state.store_set("cost", wt.js_value(self.values))
            self.draw()

    @handle("reset_button", "click")
    def reset_button_click(self, **event_args):
        self.values = dict(START)
        state.store_set("cost", wt.js_value(self.values))
        self.fill()
        self.draw()

    def draw(self):
        r = json.loads(window.JSON.stringify(wt.WT.cost.sums(wt.js_value(self.values))))
        t, d = r["total"], self.dom_nodes
        top = max(list(t.values()) + [1])
        for k in ("headset", "rent", "own"):
            d["t_" + k].textContent = self.money(t[k])
            d["p_" + k].textContent = self.money(r["per"][k]) + " a mural" if r["per"][k] is not None else ""
            d["b_" + k].style.width = "%.1f%%" % (t[k] / top * 100)
        self.row_headset.classes["win"], self.row_rent.classes["win"], self.row_own.classes["win"] = r["win"] == "headset", r["win"] == "rent", r["win"] == "own"
        years = state.plural(int(r["years"]) if r["years"] == int(r["years"]) else r["years"], "year")
        if not r["murals"]:
            d["verdict"].textContent = "Type how many murals you paint in a year."
            d["even"].textContent = ""
            return
        others = sorted(v for k, v in t.items() if k != r["win"])
        close = others[0] - t[r["win"]] < 0.1 * max(1, others[0])
        d["verdict"].textContent = "Over %s, %s costs the least%s." % (years, NAMES[r["win"]], ", but the difference is small" if close else "")
        lines = []
        if r["even"] is not None:
            lines.append("Against renting, a headset pays for itself from %s a year." % state.plural(r["even"], "mural"))
        if t["own"] < t["headset"]:
            lines.append("Your own projector is cheaper than the headset with these numbers.")
        d["even"].textContent = " ".join(lines)

    def money(self, v):
        return "{:,.0f}".format(v)

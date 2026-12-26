import json

from anvil import *
from anvil.js import window

from ._anvil_designer import PaintTemplate
from ... import lifetime, router, state, wt


class Paint(PaintTemplate):
    """#paint/<id>: the finished picture split into paints: area, amount and what to buy per colour, for your coats and
    coverage. The numbered map is drawn by WT.paintPage (wt-paint.js), the sums are WT.plan (wt-plan.js), the rows are
    Items/PaintRow. Choices are kept with the project. The printed sheet and the map file belong to lifetime access."""

    waits = True

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.pid = args[0] if args else ""
        self.ctl = wt.NULL
        state.set_attr(self.back_link, "href", router.href("edit", self.pid))
        state.set_attr(self.room_link, "href", router.href("room", self.pid))
        self.focus = ""

    @handle("", "show")
    def form_show(self, **event_args):
        ok, problem = True, ""
        try:
            self.ctl = wt.WT.paintPage.openId(self.dom_nodes["host"], self.pid)
        except Exception as e:   # a deleted project or a broken picture
            ok, problem = False, wt.error_text(e)
        self.body.visible, self.problem.visible, self.room_link.visible = ok, not ok, ok
        self.dom_nodes["problem_text"].textContent = problem
        if ok:
            self.ctl.saved(self._saved)
            self.paid_note.visible = lifetime.gate_on() and not lifetime.unlocked()
            self.draw()
        window.UI_READY = True

    @handle("", "hide")
    def form_hide(self, **event_args):
        if self.ctl is not None:
            self.ctl.destroy()
            self.ctl = wt.NULL

    def _saved(self, words):
        self.dom_nodes["saved"].textContent = words

    def draw(self):
        d, n = json.loads(self.ctl.listJson()), self.dom_nodes
        p = d["paint"]
        n["title"].textContent = "%s · %s" % (self.ctl.title(), d["size"])
        n["t_litres"].textContent, n["t_area"].textContent = d["litresText"], d["paintedText"]
        used = len([r for r in d["rows"] if not r["skip"]])
        n["t_count"].textContent = state.plural(used, "colour")
        self.rows_panel.items = [dict(r, host=self, on=self.focus == r["hex"]) for r in d["rows"]]
        n["c_base"].checked = d["base"]["on"]
        n["base_text"].textContent = "%s: %s, buy %s" % (d["base"]["areaText"], d["base"]["needText"], d["base"]["buyText"]) if d["base"]["on"] else ""
        n["s_n"].value, n["n_coats"].value, n["n_extra"].value, n["n_cover"].value = str(p["n"]), str(p["coats"]), str(p["extra"]), str(d["coverValue"])
        n["o_n"].textContent = "%d colours" % p["n"]
        n["cover_label"].textContent = "Coverage (sq ft per gallon)" if d["unit"] == "in" else "Coverage (m² per litre)"

    def patch(self, **values):
        self.ctl.patch(json.dumps(values))
        self.draw()

    # ---- Items/PaintRow calls these
    def set_skip(self, colour, skip):
        d = json.loads(self.ctl.listJson())["paint"]["skip"]
        d[colour] = skip
        self.patch(skip=d)

    def set_name(self, colour, name):
        d = json.loads(self.ctl.listJson())["paint"]["names"]
        d[colour] = name
        self.ctl.patch(json.dumps({"names": d}))

    def look_at(self, colour):
        self.focus = str(self.ctl.mark(colour))
        self.draw()

    # ---- settings
    def number_change(self, event):
        t = event.currentTarget
        try:
            v = float(t.value)
        except ValueError:
            self.draw()
            return
        self.patch(**{t.getAttribute("data-key"): v})

    def base_change(self, event):
        self.patch(base=bool(event.currentTarget.checked))

    # ---- take it along
    @handle("print_button", "click")
    def print_button_click(self, **event_args):
        if lifetime.gate("The printed paint sheet"):
            self.ctl.print()

    @handle("map_button", "click")
    def map_button_click(self, **event_args):
        if lifetime.gate("The numbered paint map"):
            self.ctl.map()

    @handle("copy_button", "click")
    def copy_button_click(self, **event_args):
        wt.copy(str(self.ctl.text()), "The paint list is copied")

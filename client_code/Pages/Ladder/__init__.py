import json

from anvil import *
from anvil.js import window

from ._anvil_designer import LadderTemplate
from ... import router, state, wt


class Ladder(LadderTemplate):
    """#ladder/<id>: the picture split into zones you can reach (sums: WT.ladder in wt-wall.js, picture: WT.map.zones). Every ladder
    place is finished from the top down before the ladder moves; the part you reach from the floor comes last. Ticks are shared
    with the headset, the projector page and a second painter. Planning help only: no promise about safety."""

    waits = True

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.pid = args[0] if args else ""
        self.ctl = wt.NULL
        self.unit = "cm"
        for link, page in ((self.back_link, "edit"), (self.beam_link, "project")):
            state.set_attr(link, "href", router.href(page, self.pid))
        state.set_attr(self.source_link, "href", str(wt.WT.rest.SOURCE))

    @handle("", "show")
    def form_show(self, **event_args):
        ok, problem = True, ""
        try:
            self.ctl = wt.WT.map.zonesId(self.dom_nodes["host"], self.pid)
        except Exception as e:   # a deleted project or a broken picture
            ok, problem = False, wt.error_text(e)
        self.body.visible, self.problem.visible = ok, not ok
        self.dom_nodes["problem_text"].textContent = problem
        if ok:
            self.ctl.pressed(self.toggle)
            self.ctl.saved(self._saved)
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
        d, n = json.loads(self.ctl.info()), self.dom_nodes
        self.unit = d["unit"]
        n["title"].textContent = "%s · %s" % (d["title"], d["size"])
        key = state.focus_key()
        self.zones_panel.items = [dict(z, host=self) for z in d["zones"]]
        state.refocus(self.zones_panel, key)
        n["sum"].textContent = ("%s, so the ladder moves %s. The highest point is %s above the floor." % (
            state.plural(d["places"], "ladder place"), state.plural(d["moves"], "time"), d["top"]) if d["high"] else "You reach all of it from the floor. No ladder needed.")
        n["done"].textContent = "%d of %d finished" % (d["done"], d["total"])
        self.sizes.visible = not d["crew"]
        for k in ("reach", "span", "tall", "floor"):
            n["n_" + k].value = wt.show_len(d["opts"][k], self.unit)
            n["u_" + k].textContent = self.unit

    def toggle(self, key):
        zone = [z for z in json.loads(self.ctl.info())["zones"] if z["key"] == key][0]
        self.ctl.tick(key, not zone["on"])
        self.draw()

    def size_change(self, event):
        t = event.currentTarget
        v = wt.read_len(t.value, self.unit)
        if v is not None and v >= 0:
            self.ctl.patch(json.dumps({t.getAttribute("data-key"): v}))
        self.draw()

from anvil import *
from anvil.js import window

from ._anvil_designer import RoomTemplate
from ... import router, state, wt
from ...Dialogs.ShareLink import ShareLink


class Room(RoomTemplate):
    """#room/<id>: stand in the room. The project's picture at true size on a wall of your size, with furniture and a person
    for scale (Components/RoomScene), and the distances to mark on the real wall. Every choice is kept with the project."""

    waits = True  # router: UI_READY is set here once the picture hangs

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.pid = args[0] if args else ""
        self.scene.add_event_handler("x-changed", self._changed)
        for link, page in ((self.back_link, "edit"), (self.paint_link, "paint"), (self.trace_link, "trace")):
            state.set_attr(link, "href", router.href(page, self.pid))

    @handle("", "show")
    def form_show(self, **event_args):
        ok = self.scene.load_project(self.pid, save=True)
        self.body.visible, self.problem.visible = ok, not ok
        if ok:
            self.scene.ctl.saved(self._saved)
            self.dom_nodes["title"].textContent = str(self.scene.ctl.project().title)
            self.draw()
        else:
            self.dom_nodes["problem_text"].textContent = self.scene.dom_nodes["wait"].textContent
        for link in (self.paint_link, self.trace_link, self.share_button):
            link.visible = ok
        window.UI_READY = True

    def _saved(self, words):
        self.dom_nodes["saved"].textContent = words

    def _changed(self, final=True, **event_args):
        self.draw(controls=final)

    # ---- show the numbers
    def draw(self, controls=True):
        r, f, d = self.scene.room(), self.scene.facts(), self.dom_nodes
        if not r:
            return
        unit = r["unit"]
        for key in ("w", "h", "left", "right", "top", "bottom"):
            d["f_" + key].textContent = f[key]
        d["verdict"].textContent = " ".join(v["text"] for v in f["verdict"])
        d["verdict"].classList.toggle("bad", any(v["bad"] for v in f["verdict"]))
        d["o_width"].textContent, d["o_x"].textContent, d["o_y"].textContent = f["w"], wt.fmt_len(r["x"], unit), wt.fmt_len(r["y"], unit)
        d["hint"].textContent, d["hint_try"].textContent = f["hint"]["text"], "Try %s" % f["hint"]["label"]
        d["hint_try"].hidden = abs(f["hint"]["cm"] - r["width_cm"]) < 1
        if not controls:
            return
        d["s_width"].max = str(max(400, int(r["wall_w"]), int(r["width_cm"])))
        d["s_x"].max, d["s_y"].max = str(r["wall_w"]), str(r["wall_h"])
        d["s_width"].value, d["s_x"].value, d["s_y"].value = str(r["width_cm"]), str(r["x"]), str(r["y"])
        for key in ("wall_w", "wall_h"):
            d["n_" + key].value = wt.show_len(r[key], unit)
        d["u1"].textContent = d["u2"].textContent = unit
        d["c_bare"].checked, d["c_marks"].checked = r["bare"], r["marks"]
        d["own_wall"].value = r["wall"]
        for key in ("unit", "wall", "furniture", "person", "show"):
            wt.mark(self, "data-" + key, str(r[key]))

    # ---- controls
    def slide(self, event):
        t = event.currentTarget
        self.scene.patch(live=True, **{t.getAttribute("data-key"): float(t.value)})

    def slide_end(self, event):
        t = event.currentTarget
        self.scene.patch(**{t.getAttribute("data-key"): float(t.value)})

    def wall_change(self, event):
        t = event.currentTarget
        cm = wt.read_len(t.value, self.scene.room().get("unit"))
        if cm is None or not (50 <= cm <= 3000):
            state.toast("A wall is between 50 cm (20 in) and 30 m (1181 in).", "error")
            self.draw()
            return
        self.scene.patch(**{t.getAttribute("data-key"): cm})

    def pick_click(self, event):
        t = event.currentTarget
        for key in ("unit", "wall", "furniture", "person", "show"):
            v = t.getAttribute("data-" + key)
            if v is not None:
                self.scene.patch(**{key: int(v) if key == "person" else v})

    def own_wall_change(self, event):
        self.scene.patch(wall=str(event.currentTarget.value))

    def check_change(self, event):
        t = event.currentTarget
        self.scene.patch(**{t.getAttribute("data-key"): bool(t.checked)})

    def hint_click(self, event):
        self.scene.patch(width_cm=self.scene.facts()["hint"]["cm"])

    def centre_click(self, event):
        self.scene.ctl.centre()

    @handle("shot_button", "click")
    def shot_button_click(self, **event_args):
        self.scene.ctl.shot()

    @handle("share_button", "click")
    def share_button_click(self, **event_args):
        alert(ShareLink(project_id=self.pid), buttons=[], role="app-dialog", dismissible=True)

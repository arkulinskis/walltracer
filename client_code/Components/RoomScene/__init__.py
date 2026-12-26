import json

from anvil import *
import anvil.js

from ._anvil_designer import RoomSceneTemplate
from ... import wt


class RoomScene(RoomSceneTemplate):
    """The 3D room (WT.room in theme/assets/wt-nd.js) with its view and light buttons. Load it once the component is on
    the page (a page's show event). ctl is the engine's controller, wt.NULL until a picture hangs there."""

    def __init__(self, **properties):
        self.ctl = wt.NULL
        super().__init__(**properties)

    def _open(self, promise_fn, source, options):
        """True when the picture hangs on the wall; False when it can't be shown (the stage then says why)."""
        self.destroy()
        wait = self.dom_nodes["wait"]
        wait.hidden = False
        wait.textContent = "Hanging the picture…"
        opts = {"view": "door"}
        opts.update(options or {})
        try:
            self.ctl = promise_fn(self.dom_nodes["host"], source, json.dumps(opts))
        except Exception as e:   # a deleted project, a broken picture: say it here, the page stays usable
            wait.textContent = wt.error_text(e)
            return False
        wait.hidden = True
        self.ctl.changed(self._changed)
        self._mark(opts["view"])
        return True

    def load_project(self, project_id, **options):
        return self._open(wt.WT.room.openId, str(project_id), options)

    def load(self, project, **options):
        return self._open(wt.WT.room.open, json.dumps(project), options)

    def load_example(self, key, **options):
        """One of the drawn example murals (hills, rainbow, leaf); nothing about it is saved."""
        return self._open(wt.WT.room.open, wt.WT.room.example(key), options)

    # ---- what the page asks
    def patch(self, live=False, **values):
        if self.ctl is not None:
            self.ctl.patch(json.dumps(values), live)

    def room(self):
        return json.loads(self.ctl.roomJson()) if self.ctl is not None else {}

    def facts(self):
        return json.loads(self.ctl.facts()) if self.ctl is not None else {}

    # ---- buttons
    def _changed(self, final):
        self.raise_event("x-changed", final=bool(final))

    def _mark(self, view=None):
        light = self.room().get("light")
        view = view or (str(self.ctl.viewName()) if self.ctl is not None else "")
        wt.mark(self, "data-view", view)
        wt.mark(self, "data-light", light)

    def view_click(self, event):
        v = event.currentTarget.getAttribute("data-view")
        if self.ctl is not None:
            self.ctl.view(v)
            self._mark(v)

    def light_click(self, event):
        self.patch(light=event.currentTarget.getAttribute("data-light"))
        self._mark()

    def destroy(self):
        if self.ctl is not None:
            self.ctl.destroy()
            self.ctl = wt.NULL

    @handle("", "hide")
    def form_hide(self, **event_args):
        self.destroy()

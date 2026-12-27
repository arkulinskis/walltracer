from anvil import *

from ._anvil_designer import ProjectMenuTemplate
from ... import state, wt


class ProjectMenu(ProjectMenuTemplate):
    """A project's More menu in the studio. Closes with the chosen action: "room", "paint", "hold", "link", "done", "share", "dup" or "del"
    (Pages/Studio.more does it)."""

    def __init__(self, project, **properties):
        self.project = project
        super().__init__(**properties)
        p = project
        state.heading(self.title, 2)
        self.title.text = p.get("title") or ""
        self.meta.text = "%s · %supdated %s" % (wt.fmt_size(p), (wt.fmt_minutes(p["minutes"]) + " traced · ") if p.get("minutes") else "",
                                               state.ago(p.get("updated")))
        if p.get("status") == "done":
            self.done_button.text = "Back to tracing"
            self.done_button.role = ["btn", "btn-block", "ic-refresh"]
        self.share_button.visible = bool(state.me()) and not wt.is_device(p.get("id"))

    def _close(self, value):
        self.raise_event("x-close-alert", value=value)

    @handle("room_button", "click")
    def room_button_click(self, **event_args):
        self._close("room")

    @handle("paint_button", "click")
    def paint_button_click(self, **event_args):
        self._close("paint")

    @handle("hold_button", "click")
    def hold_button_click(self, **event_args):
        self._close("hold")

    @handle("link_button", "click")
    def link_button_click(self, **event_args):
        self._close("link")

    @handle("done_button", "click")
    def done_button_click(self, **event_args):
        self._close("done")

    @handle("share_button", "click")
    def share_button_click(self, **event_args):
        self._close("share")

    @handle("dup_button", "click")
    def dup_button_click(self, **event_args):
        self._close("dup")

    @handle("del_button", "click")
    def del_button_click(self, **event_args):
        self._close("del")

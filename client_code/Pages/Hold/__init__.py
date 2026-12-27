import json

from anvil import *
from anvil.js import window

from ._anvil_designer import HoldTemplate
from ... import lifetime, router, state, wt


class Hold(HoldTemplate):
    """#hold/<id>: the marks on the real wall that bring the picture back to its place (sums: WT.marks in wt-wall.js, the map:
    WT.map.marks in wt-map.js), and handing the wall over to a second painter who uses the same marks (server: Crew.py).
    Marks can be planned here with a tape measure, or saved in the headset (wt-hold.js), which is more exact. A second painter
    sees the marks here and can leave; only the owner changes marks or invites."""

    waits = True

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.pid = args[0] if args else ""
        self.ctl = wt.NULL
        self.crew = False
        self.seat = ""
        for link, page in ((self.back_link, "edit"), (self.trace_link, "trace"), (self.beam_link, "project"), (self.photo_link, "mockup"), (self.zones_link, "ladder")):
            state.set_attr(link, "href", router.href(page, self.pid))

    @handle("", "show")
    def form_show(self, **event_args):
        ok, problem = True, ""
        try:
            self.ctl = wt.WT.map.marksId(self.dom_nodes["host"], self.pid)
        except Exception as e:   # a deleted project, one that is no longer shared, or a broken picture
            ok, problem = False, wt.error_text(e)
        self.body.visible, self.problem.visible, self.trace_link.visible = ok, not ok, ok
        self.dom_nodes["problem_text"].textContent = problem
        if ok:
            p = wt.py_value(self.ctl.project())
            self.crew, self.seat = bool(p.get("crew")), p.get("seat") or ""
            self.dom_nodes["title"].textContent = "%s · %s%s" % (p["title"], wt.fmt_size(p), (" · shared by " + p["owner"]) if self.crew else "")
            self.mark_buttons.visible = not self.crew
            self.crew_part.visible = self.crew
            self.photo_row.visible = not self.crew
            if self.crew:
                state.set_attr(self.back_link, "href", router.href("studio"))
            self.ctl.changed(self._changed)
            self.ctl.saved(self._saved)
            self.draw()
            self.hand_over()
        window.UI_READY = True

    @handle("", "hide")
    def form_hide(self, **event_args):
        if self.ctl is not None:
            self.ctl.destroy()
            self.ctl = wt.NULL

    def _saved(self, words):
        self.dom_nodes["saved"].textContent = words

    def _changed(self, final):
        self.draw()

    # ---- the marks
    def draw(self):
        d, n = json.loads(self.ctl.info()), self.dom_nodes
        marks, fixed = d["marks"], d["fixed"]
        self.marks_panel.items = [dict(m, host=self, fixed=fixed) for m in marks]
        self.no_marks.visible = not marks
        self.use_part.visible = len(marks) >= 3
        self.free_button.visible = bool(fixed and marks and not self.crew)
        self.suggest_button.visible, self.add_button.visible = not fixed or not marks, bool(marks) and not fixed and not d["most"]
        self.suggest_button.text = "Suggest four again" if marks else "Suggest four marks"
        self.suggest_button.role = ["btn", "ic-target"] if marks else ["btn", "btn-primary", "ic-target"]
        n["warn"].textContent = " ".join(d["warn"])
        self.warn_box.visible = bool(d["warn"])
        n["note"].textContent = d["note"]
        n["expect"].textContent = ("Measured in the headset. " if fixed else "Planned here, so measure them well. ") + (
            "Touched with a steady hand, the picture's worst corner should come back to within %s." % d["expect"]) if d["expect"] else ""

    @handle("suggest_button", "click")
    def suggest_button_click(self, **event_args):
        if json.loads(self.ctl.info())["marks"] and not confirm("The marks you have now are replaced.", title="Four new marks?", role="app-dialog",
                                                                buttons=[("Keep mine", False), ("Suggest four", True)]):
            return
        self.ctl.suggest()

    @handle("add_button", "click")
    def add_button_click(self, **event_args):
        self.ctl.add()

    @handle("free_button", "click")
    def free_button_click(self, **event_args):
        if confirm("These marks were measured in the headset. If you move one here, it only fits when you move the tape on the wall too.",
                   title="Change measured marks?", buttons=[("Leave them", False), ("Change them", True)], role="app-dialog"):
            self.ctl.free()

    def remove_mark(self, i):
        self.ctl.remove(i)

    def rename_mark(self, i, name):
        self.ctl.rename(i, name)

    # ---- hand the wall over
    def hand_over(self):
        me, device = state.me(), wt.is_device(self.pid)
        self.owner_part.visible = not self.crew and bool(me) and not device
        self.guest_part.visible = not self.crew and (not me or device)
        self.signup_link.visible = not me
        self.dom_nodes["guest_text"].textContent = ("This picture is only in this browser. Save it to your account first (the button is in the editor), then invite someone."
                                                    if me else "This picture is only in this browser. With a free account a second painter can open it too.")
        if self.owner_part.visible:
            d = state.call("crew_state", self.pid)
            if d is None:
                return
            self.seats_panel.items = [dict(s, host=self, days=d["days"]) for s in d["seats"]]
            self.dom_nodes["seats_used"].textContent = "%d of %d in use%s. An unused link stops after %d days." % (
                d["used"], d["limit"], " over all your walls" if d["limit"] > 1 else "", d["days"])
            self.nameless.visible = not d["my_name"]

    @handle("invite_button", "click")
    def invite_button_click(self, **event_args):
        r = state.call("crew_invite", self.pid, self.dom_nodes["who"].value or "")
        if r is None:
            return
        if r.get("full"):
            lifetime.offer("More than one extra painter at a time")
            return
        self.dom_nodes["who"].value = ""
        self.hand_over()
        self.copy_seat(r["seat"])

    def copy_seat(self, seat):
        wt.copy(str(window.location.origin) + str(window.location.pathname) + router.href("join", seat["token"]), "Link copied. Send it to the painter.", True)

    def end_seat(self, seat):
        joined = seat["status"] == "joined"
        if joined and not confirm("They can't open this wall any more. The squares they ticked stay.", title="End it for %s?" % (seat["name"] or seat["label"] or "this painter"),
                                  buttons=[("Keep it", False), ("End it", True)], role="app-dialog"):
            return
        if state.call("crew_end", seat["id"]) is not None:
            state.toast("Ended" if joined else "The link is off", "ok")
            self.hand_over()

    @handle("leave_button", "click")
    def leave_button_click(self, **event_args):
        if confirm("It disappears from your studio. The painter who shared it can send you a new link.", title="Leave this wall?",
                   buttons=[("Stay", False), ("Leave", True)], role="app-dialog"):
            if state.call("crew_end", self.seat) is not None:
                state.toast("You left this wall")
                router.go("studio")

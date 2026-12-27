from anvil import *
from anvil.js import window

from ._anvil_designer import JoinTemplate
from ... import router, state, wt


class Join(JoinTemplate):
    """#join/<token>: an invitation to paint somebody's wall together (server: Crew.py). Anyone with the link sees what it is
    for; accepting needs a free account, and the first person who accepts gets it."""

    waits = True

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.token = args[0] if args else ""

    @handle("", "show")
    def form_show(self, **event_args):
        r = state.ask("crew_peek", self.token)
        if r.get("ok") and r["state"] == "joined":
            router.go("hold", r["project"])
            return
        ok, d = bool(r.get("ok")), self.dom_nodes
        self.body.visible, self.problem.visible = ok, not ok
        if ok:
            own, me = r["state"] == "own", state.me()
            d["title"].textContent = r["title"]
            d["lead"].textContent = "%s asks you to help paint this wall. It is %s." % (r["owner"], wt.fmt_size(r))
            d["marks"].textContent = ("%s on the wall bring the picture to its exact place on your own headset or projector." % state.plural(r["marks"], "mark")
                                      if r["marks"] else "No marks are saved yet. Ask for them, or line the picture up by hand.")
            if r.get("thumb"):
                state.set_attr(self.thumb, "src", r["thumb"])
            self.thumb.visible = bool(r.get("thumb"))
            self.own_note.visible = own
            self.join_button.visible = bool(me) and not own
            self.sign_part.visible = not me
        else:
            d["problem_text"].textContent = str(r.get("error") or "")
        window.UI_READY = True

    @handle("join_button", "click")
    def join_button_click(self, **event_args):
        r = state.call("crew_join", self.token)
        if r is not None:
            state.toast("You are in. The wall is in your studio too.", "ok")
            router.go("hold", r["project"])

    @handle("signup_button", "click")
    def signup_button_click(self, **event_args):
        router.remember_after(router.href("join", self.token))
        router.go("auth", "signup")

    @handle("signin_button", "click")
    def signin_button_click(self, **event_args):
        router.remember_after(router.href("join", self.token))
        router.go("auth")

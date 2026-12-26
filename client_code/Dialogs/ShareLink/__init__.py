from anvil import *
from anvil.js import window

from ._anvil_designer import ShareLinkTemplate
from ... import lifetime, router, state, wt


class ShareLink(ShareLinkTemplate):
    """Make, copy or turn off the shared link of one project (server: Sharing.py), and see your other links. Guests and
    projects kept in this browser are asked to save to an account first: a link needs the picture on the server."""

    def __init__(self, project_id="", **properties):
        self.project_id = project_id
        super().__init__(**properties)
        self.link: dict = {}
        self.refresh()

    def refresh(self):
        me, device = state.me(), wt.is_device(self.project_id)
        blocked = not me or device
        self.guest_part.visible = blocked
        self.off_part.visible = self.on_part.visible = self.others_part.visible = False
        if blocked:
            self.guest_link.visible = not me
            self.dom_nodes["guest_text"].textContent = (
                "This picture is only in this browser. Save it to your account first (the button is in the editor), then share it." if me
                else "This picture is only in this browser, so a link could not show it. With a free account you can save it and share it.")
            return
        d = state.call("share_state", self.project_id)
        if d is None:
            return
        self.link = d["link"] or {}
        self.on_part.visible, self.off_part.visible = bool(self.link), not self.link
        self.others_part.visible = bool(d["others"])
        self.dom_nodes["others_title"].textContent = "Your other links (%d of %d in use)" % (d["used"], d["limit"])
        self.others_panel.items = [dict(x, host=self) for x in d["others"]]
        if self.link:
            url = self.url(self.link)
            self.dom_nodes["address"].value = url
            state.set_attr(self.open_link, "href", url)
            n = int(self.link["views"])
            self.dom_nodes["views"].textContent = ("An admin has blocked this link after a report. Nobody else can open it." if self.link["blocked"]
                                                   else "Opened %s." % state.plural(n, "time") if n else "Nobody has opened it yet.")

    def url(self, link):
        return str(window.location.origin) + str(window.location.pathname) + router.href("see", link["token"])

    @handle("guest_link", "click")
    def guest_link_click(self, **event_args):
        self.raise_event("x-close-alert", value=None)
        router.go("auth", "signup")

    @handle("make_button", "click")
    def make_button_click(self, **event_args):
        r = state.call("share_create", self.project_id)
        if r is None:
            return
        if r.get("full"):
            lifetime.offer("More than 2 shared links at a time")
            return
        self.refresh()

    @handle("copy_button", "click")
    def copy_button_click(self, **event_args):
        wt.copy(self.url(self.link), "Link copied")

    @handle("stop_button", "click")
    def stop_button_click(self, **event_args):
        self.stop(self.link)

    def stop(self, link):
        if confirm("The address stops working at once, for everyone who has it.", title="Turn this link off?",
                   buttons=[("Keep it", False), ("Turn it off", True)], role="app-dialog"):
            if state.call("share_stop", link["id"]) is not None:
                state.toast("The link is off", "ok")
                self.refresh()

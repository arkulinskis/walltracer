from anvil import *

from ._anvil_designer import LandingTemplate
from ... import router, state, wt

# The app's video on the Addanapp YouTube channel (APP_MAKER/youtube/manifest.json), shown in the Watch section.
YT_VIDEO = "E2BxlTugBdE"
# The step-by-step how-to video (APP_MAKER/youtube/watch_both.py), the second frame in the Watch section.
YT_HOWTO = "3LTQFqJTfTM"


class Landing(LandingTemplate):
    """#landing (also "About" for members): the promise, an example mural in the 3D room (Components/RoomScene: three
    examples, a width slider, the paints it needs, and "Stop for the night": four marks bring the picture back), how it works, the five ways onto the wall, features, real walls from the
    Showcase (our own examples are left out), questions, the Watch section. Static copy lives in the template."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.night = wt.NULL
        me = state.me()
        self.guest_cta.visible = self.band_guest.visible = not me
        self.member_cta.visible = self.band_member.visible = bool(me)
        self.dom_nodes["yt_cover"].addEventListener("click", self._play)
        self.dom_nodes["yt_cover_howto"].addEventListener("click", self._play_howto)
        self.show_section.visible = False
        d = state.call_quiet("list_showcase", "top")
        posts = [p for p in (d or {}).get("posts") or [] if not p.get("demo")]
        if posts:
            self.show_panel.items = posts[:4]
            self.show_section.visible = True

    # ---- the example room
    @handle("", "show")
    def form_show(self, **event_args):
        self.scene.add_event_handler("x-changed", self._changed)
        self.show_example("hills")

    @handle("", "hide")
    def form_hide(self, **event_args):
        if self.night is not None:
            self.night.destroy()
            self.night = wt.NULL

    def show_example(self, key):
        wt.mark(self, "data-example", key)
        if self.night is not None:
            self.night.destroy()
            self.night = wt.NULL
        if self.scene.load_example(key):
            self.dom_nodes["width"].value = str(self.scene.ctl.project().settings.width_cm)
            self.night = wt.WT.map.night(self.scene.dom_nodes["host"], self.scene.ctl)   # "Stop for the night": the marks
            self._changed()

    def example_click(self, event):
        self.show_example(event.currentTarget.getAttribute("data-example"))

    def width_slide(self, event):
        if self.night is not None:
            self.night.end()
        self.scene.patch(live=True, width_cm=float(event.currentTarget.value))

    def width_end(self, event):
        self.scene.patch(width_cm=float(event.currentTarget.value))

    def _changed(self, final=True, **event_args):
        f, d = self.scene.facts(), self.dom_nodes
        d["size"].textContent = "%s wide, %s high" % (f["w"], f["h"])
        if final:
            ctl = self.scene.ctl
            total = wt.WT.paintPage.mini(d["paints"], ctl.image(), ctl.project())
            d["litres"].textContent = str(total)

    def own_click(self, event):
        p = wt.pick_and_create()
        if p:
            router.go("room", p["id"])

    def _play(self, event):
        """Swap the video's cover for YouTube's player (privacy-enhanced); nothing loads from YouTube before this click."""
        self.dom_nodes["yt_frame"].innerHTML = (
            '<iframe src="https://www.youtube-nocookie.com/embed/' + YT_VIDEO + '?autoplay=1&rel=0&playsinline=1" '
            'title="WallTracer video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen '
            'referrerpolicy="strict-origin-when-cross-origin"></iframe>')


    def _play_howto(self, event):
        """Swap the how-to video's cover for YouTube's player (privacy-enhanced); nothing loads from YouTube before this click."""
        self.dom_nodes["yt_frame_howto"].innerHTML = (
            '<iframe src="https://www.youtube-nocookie.com/embed/' + YT_HOWTO + '?autoplay=1&rel=0&playsinline=1" '
            'title="WallTracer how-to video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen '
            'referrerpolicy="strict-origin-when-cross-origin"></iframe>')
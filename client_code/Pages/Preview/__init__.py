from anvil import *
from anvil.js import window

from ._anvil_designer import PreviewTemplate
from ... import state, wt
from ...Dialogs.Report import Report


class Preview(PreviewTemplate):
    """#preview/<token>: what the painter's client sees (server: Previews.py). Before and after, then approve or ask for a
    change. No account; the name is what they type. An approval is final for this version."""

    waits = True

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.token = args[0] if args else ""

    @handle("", "show")
    def form_show(self, **event_args):
        r = state.ask("preview_open", self.token)
        ok, d = bool(r.get("ok")), self.dom_nodes
        self.body.visible, self.problem.visible = ok, not ok
        if ok:
            window.document.title = "%s · preview" % r["title"]
            d["title"].textContent = r["title"]
            d["lead"].textContent = "%s. Version %d, sent %s%s." % (r["size"], r["version"], state.short_date(r["created"]), " by " + r["painter"] if r["painter"] else "")
            d["note"].textContent = r["note"]
            self.note_box.visible = bool(r["note"])
            wt.WT.map.compare(d["compare"], r["before"], r["after"], r["title"])
            self.mine_note.visible = r["mine"]
            self.draw(r)
        else:
            d["problem_text"].textContent = str(r.get("error") or "")
        window.UI_READY = True

    def draw(self, r):
        done, change = r["status"] == "approved", r["status"] == "change"
        self.done_part.visible = done or change
        self.ask_part.visible = not done and not r.get("mine")
        day, d = state.short_date(r["decided"]), self.dom_nodes
        d["done_title"].textContent = "Approved" if done else "A change was asked for"
        d["done_text"].textContent = "%s, %s. %s" % (r["client_name"], day, "The painter can go ahead with exactly this version." if done
                                                   else "The painter makes a new version, with a new link. If this one is fine after all, you can still approve it.")
        d["done_note"].textContent = r["client_note"]

    def _answer(self, answer):
        d = self.dom_nodes
        r = state.call("preview_answer", self.token, answer, d["name"].value or "", d["words"].value or "")
        if r is not None:
            d["words"].value = ""
            state.toast("Thank you. The painter sees it in their list.", "ok")
            self.draw(r)

    @handle("yes_button", "click")
    def yes_button_click(self, **event_args):
        self._answer("approved")

    @handle("change_button", "click")
    def change_button_click(self, **event_args):
        self._answer("change")

    def report_click(self, event):
        alert(Report(kind="preview", target=self.token), buttons=[], role="app-dialog", dismissible=True)

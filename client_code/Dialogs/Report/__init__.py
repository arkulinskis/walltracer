from anvil import *

from ._anvil_designer import ReportTemplate
from ... import state

REASONS = [("It uses my work or a brand without permission", "rights"), ("It shows a person who did not agree", "person"),
           ("It is hateful, sexual or violent", "harmful"), ("Something else", "other")]


class Report(ReportTemplate):
    """Report a shared link, a client preview or a Showcase wall (server: Sharing.report_content; read in Admin, Reports). Closes with True when sent."""

    def __init__(self, kind="share", target="", **properties):
        self.kind, self.target = kind, target
        super().__init__(**properties)
        self.reason_box.items = REASONS
        state.set_control_attr(self.details_box, "maxlength", 600)

    @handle("cancel_button", "click")
    def cancel_button_click(self, **event_args):
        self.raise_event("x-close-alert", value=None)

    @handle("send_button", "click")
    def send_button_click(self, **event_args):
        if state.call("report_content", self.kind, self.target, self.reason_box.selected_value, self.details_box.text or "") is not None:
            state.toast("Thank you. An admin will look at it.", "ok")
            self.raise_event("x-close-alert", value=True)

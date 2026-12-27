from anvil import *

from ._anvil_designer import PreviewRowTemplate
from ... import state


class PreviewRow(PreviewRowTemplate):
    """One version of a client preview in Pages/Client. item = a preview from preview_list plus host."""

    def __init__(self, **properties):
        super().__init__(**properties)
        x, d = self.item, self.dom_nodes
        if x["thumb"]:
            state.set_attr(self.thumb, "src", x["thumb"])
        d["title"].textContent = "Version %d, %s" % (x["version"], state.short_date(x["created"]))
        who, day = x["client_name"], state.short_date(x["decided"])
        d["answer"].textContent = ("Approved by %s on %s" % (who, day) if x["status"] == "approved" else "%s asked for a change on %s" % (who, day) if x["status"] == "change"
                                   else "An admin has blocked this link after a report" if x["blocked"] else "Closed without an answer" if x["closed"]
                                   else "No answer yet, opened %s" % state.plural(x["views"], "time"))
        self.answer_line.classes["wl-good"], self.answer_line.classes["wl-ask"] = x["status"] == "approved", x["status"] == "change"
        d["note"].textContent = x["client_note"]
        self.copy.visible = self.shut.visible = not x["closed"] and not x["blocked"]
        for button, word in ((self.copy, "Copy the link to"), (self.shut, "Close"), (self.keep, "Download")):
            state.set_attr(button, "aria-label", "%s version %d" % (word, x["version"]))

    def copy_click(self, event):
        self.item["host"].copy_link(self.item)

    def shut_click(self, event):
        self.item["host"].close(self.item)

    def keep_click(self, event):
        self.item["host"].keep_picture(self.item)

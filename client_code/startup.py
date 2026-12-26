"""The app starts here (anvil.yaml: startup module). One server call to learn who is signed in (Anvil's loading
spinner shows meanwhile), the Privacy & Terms kit, the engines' bridge (wt.setup), then the page for the address."""
import anvil.server

from . import legal, router, state, wt
from . import session_guard
from . import visit_count

session_guard.start()  # an expired server session reloads quietly instead of "Session expired, refresh now"
visit_count.start()  # +1 on today's visits after 10 seconds; nothing about the visitor is kept

LEGAL_THEME = {"accent": "#c4552d"}  # colours for the Privacy & Terms page (match --c-brand in app.css)

legal.setup(LEGAL_THEME)
wt.setup()
state.set_me(anvil.server.call("get_me"))
if state.me():
    legal.refresh_soon()
from . import lifetime  # one-time unlock: free until the App Secret stripe_secret_key is set
lifetime.handle_return()
router.start()

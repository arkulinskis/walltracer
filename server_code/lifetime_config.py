"""What lifetime access means in THIS app (Lifetime.py is the same in every app; this file is the app's own).

    APP_NAME   shown on the offer and on the Stripe receipt
    FREE       what everyone gets (shown on the offer, so people see what they keep)
    PAID       what the one-time price unlocks (shown on the offer); keep each line short
    PRICE      the one-time price in US dollars
    CAPS       fair-use limits for lifetime buyers per month (none here: Sharing.MAX_LINKS caps the links)
    FREE_CAPS  the same limits for free users
Where it is checked: Sharing.share_create, Crew.crew_invite and Previews.preview_create (server: how many at a time); Pages/Paint (page: printed sheet and map file, which are
drawn in the browser, so that part is a page check and not a lock).
"""
APP_NAME = "WallTracer"
FREE = [
    "Tracing in every mode: headset, projector, tablet, wall photo and print",
    "Your own pictures, stencils, lettering and SVG files",
    "Stand in the room, and the whole paint list on screen",
    "2 shared links at a time",
    "Marks that bring the picture back, one colour at a time, ladder zones, bent walls, the break timer and the time-lapse",
    "1 second painter and 2 open client previews at a time",
]
PAID = [
    "The paint sheet to print or save as a PDF",
    "The numbered paint map as a picture",
    "25 shared links at a time",
    "10 painters on your walls at a time",
    "40 open client previews at a time",
]
PRICE = 9
CAPS = {}
FREE_CAPS = {}

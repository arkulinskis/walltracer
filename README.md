# WallTracer

A virtual projector for tracing pictures onto real walls. You prepare a picture (your own, a stencil from the library, or
lettering), open it in a Meta Quest headset with passthrough, pin it to the wall at its real size, lock it, put the controllers
down and trace it with a pencil. One button (A/X) or a pinch of your free hand hides it so you can check your lines.
For DIY muralists, parents painting a kid's room, sign painters, and anyone hanging a gallery wall. Built on [Anvil](https://anvil.works).

- **App repo:** github.com/arkulinskis/walltracer (branch `master`). Anvil pulls `master`.
- **Live:** https://walltracer.arvifun.com

## What it does

**For everyone (no account needed):**
- **Landing page:** the promise, labelled example murals in the 3D room with a width slider and their paints, how it works, five ways onto
  the wall, features, real Showcase walls, FAQ, the videos.
- **Studio** (`#studio`, home): your projects as cards (preview on the project's wall colour, real size, look, minutes traced,
  grid progress, Trace / Adjust / more: finished, share, duplicate, delete). New from a picture (button or drag-and-drop anywhere),
  from the library, or lettering. Visitors' projects live in the browser (IndexedDB); once signed in, "Save to my account" moves them.
- **Stencil library** (`#library`): 17 original line-art stencils drawn in code (botanical, animals, kids, patterns, landscapes,
  objects, templates: gallery-wall planner with nail spots, lettering guidelines, a true-size growth chart), search, categories,
  preview with real size, "Trace this". Plus the **Lettering maker**: text in 8 Google fonts, outlined, as a picture.
- **Editor** (`#edit/<id>`): live preview on a choice of wall colours; six **looks** (Lines, Outline = edge detection joined into
  smooth lines, Tones = posterised zones with borders, Shapes = colour vector trace in Logo / Photo / Pixel art style,
  Silhouette, Photo) with darkness/detail, tones, contrast, brightness, invert; **smooth vector lines** (Outline, Lines and
  Silhouette drawn as curves, `theme/assets/wt-vector.js`) and **Download SVG** at the real size in cm;
  headset line colour (neon swatches), line width, dark halo, opacity; **real size** in cm or inches with presets and a 170 cm person
  for scale; turn and mirror; **grid** with square names and done squares; **registration crosses** (kept when hidden); blink check;
  pencil hand; notes. Saves by itself.
- **Trace** (`#trace/<id>`): the session. In a headset (WebXR `immersive-ar` passthrough on Quest, AR on Android, or VR):
  place by **aiming** at the wall (hit-test ring + ghost preview), **touching 3 points** with a controller tip, or **floating** it;
  three steps (click the right stick = next, left stick = back): **1 place & size** (trigger moves it, grip drags, right stick
  size/turn, left stick slides); **2 fit corners** (dots on the 4 corners, 4 edges and middle: left stick or trigger picks one,
  right stick pushes it into / out of the wall, a controller tip on the wall + trigger snaps it there; the picture bends
  smoothly between the corners); **3 look & trace** (right stick opacity/look, a button per look, More tools for grid,
  spotlight, blink, crosses). Held by a spatial anchor, persisted on Quest with the step and corner depths, so the next
  session restores the spot; then hands-free: **A/X or a free-hand pinch hides/shows**, B opacity,
  Y or a long pinch opens the floating menu, blink peeks automatically, **spotlight** one grid square at a time, mark squares done.
  On any screen: the same steps in a 3D **practice room** (click to place, drag/scroll/Q/E to adjust, a pencil that draws on the
  virtual wall, keyboard shortcuts). Minutes, squares and size are saved every minute and at the end; a summary offers
  "It's finished!" (confetti, then share).
- **Stand in the room** (`#room/<id>`, `theme/assets/wt-nd.js`, Components/RoomScene): the project's picture at true size on a wall with
  your measurements, with furniture (sofa, bed, sideboard), a person for scale, daylight, low sun and a lamp at night, five places to
  stand, drag to move it, and the distances to mark on the real wall (half centimetres or eighths of an inch). Also on top of the
  studio, behind "In the room" in the editor, and with labelled examples on the landing page. Uses the app's own three.js r158.
- **Paint list** (`#paint/<id>`, `wt-paint.js`, sums in `wt-plan.js`, tested by `tools/testing/test_plan.mjs`): colours, area, amount and
  cans per colour. Assumes 2 coats, 8 m² per litre and 10% spare until you change it; amounts are rounded up. Printed sheet and numbered
  map belong to lifetime access (page check).
- **Shared links** (`#see/<token>`, `server_code/Sharing.py`): one project, read-only, without the owner's name or notes; turn it off
  any time. 2 at a time, 25 with lifetime access (server check). Every shared link and Showcase wall has a Report button; Admin, Reports
  takes it down (a blocked link stays blocked). Demo Showcase walls are labelled Example.
- **Marks and a second painter** (`#hold/<id>`, `wt-wall.js`, `wt-hold.js`, `server_code/Crew.py`): save where 3 to 6 marks sit on the
  wall; next day touch them again and the picture goes back, with the error in mm and a word about a mark that was moved or swapped.
  Headset, practice room, projector and wall photo. A link lets one other member paint the same wall (`#join/<token>`); every tick
  is kept with who made it, and you can end it. 1 painter at a time, 10 with lifetime access (server check).
- **One colour at a time**: headset, practice room, projector, print and paint list show only the colour you paint now; tick it off and go on.
- **Ladder zones** (`#ladder/<id>`): the wall split by what you reach, with few ladder moves. Planning help only.
- **Bent walls** (editor, "Shape of the wall"): corner, slope or column. The headset and the practice room fold the picture, print draws the fold line.
- **Client previews** (`#client/<id>`, `#preview/<token>`, `server_code/Previews.py`): the design on a photo of the wall, before and after,
  on a private link where the client approves or asks for a change without an account. A preview, not a contract. The two pictures
  are stored on the server. 2 open at a time, 40 with lifetime access (server check).
- **Break reminder** in the headset and on the projector page; never on a ladder.
- **Headset or projector** (`#cost`): your own numbers, example prices with their source and date.
- **Time-lapse** (`wt-lapse.js`, in the editor once 2 grid squares are ticked): the squares appear in the order you ticked them, with your
  own photos in between (kept in this browser), as a wide or upright video. A web page can't film inside the headset; the headset's own recorder can.
- **No headset? Other ways onto the wall** (`theme/assets/wt-flat.js`, linked from the editor and the trace intro):
  **Projector or tablet** (`#project/<id>`, full screen: the picture with a 4-corner keystone pin for any projector or TV,
  hide (H), lock (L), full screen (F), screen kept awake, **Lightbox** = dark lines on white for paper over a tablet; corners
  saved per project in this browser); **See it on my wall** (`#mockup/<id>`: a photo of your wall, kept in this browser unless you send a client preview,
  with the picture pinned by its corners, "place at real size" from the wall's width, tracing lines or finished picture,
  opacity, Download picture; also the doodle-grid helper); **Print at real size** (`#print/<id>`: A4 / Letter tiles with
  overlap, page names, corner ticks and a 5 cm check bar, a map page first; plus a one-page **grid sheet** with each square's
  real size and where every chalk line goes).
- **Showcase** (`#showcase`): photos of finished walls (newest / most loved), likes, big view; members share their own
  (photo, title, caption, linked project's time and size), approved by an admin first; "Yours" tab with statuses.
- **Guide** (`#guide`): what you need, headset setup (Space Setup, boundary, hand tracking), the steps, an illustrated controller
  map, hands-free gestures, tips, troubleshooting.
- Sign-up with email and password or Google, a feedback form, and the Privacy & Terms page (footer link, `#legal`).

**For admins** (`#admin`; your admin email (App Secret `admin_emails`) becomes an admin on first sign-in):
- **Overview:** people, feedback, walls to approve, projects, minutes traced, finished walls, stencils.
- **Showcase:** approve / reject / delete shared walls (with the poster's email).
- **Stencils:** add your own (PNG/JPEG/WebP), edit title/category/level/size/credit, hide/show, reorder, delete (built-ins can only be hidden).
- **Feedback inbox:** New / Read / Done, private notes.
- **Users:** search, make admin, disable an account.
- **Demo data:** four demo painters and seven illustrated Showcase walls so the app never looks empty; remove or reload it.

## Setting it up in Anvil (once)

1. In the Anvil editor: **Create app → Clone from GitHub**, and paste `https://github.com/arkulinskis/walltracer`.
2. **Users** service: email + password and "Continue with Google", sign-up allowed (already set in `anvil.yaml`; check it).
3. Open the app in the editor. If it shows a **Schema Mismatch** alert, choose **"The schema of the source code is correct"** so Anvil creates the tables.
4. **Run** it and sign up with **your admin email** (App Secret `admin_emails`) straight away (that account becomes the admin).
5. **Publish** (Publish → public URL, or your own domain).

<!-- libraries:start -->
## Libraries and outside services

What this project uses besides its own code. Generated by `APP_MAKER/tools/libraries.py`; to change it, edit `APP_MAKER/libraries/catalog.py` and re-run the script.

| Name | How it gets in | Used here for |
|---|---|---|
| [three.js](https://threejs.org) r158 | Copied into the app | Draws 3D scenes in the browser: shapes, lights, cameras, textures and VR. |
| [ImageTracer (imagetracer.js)](https://github.com/jankovicsandras/imagetracerjs) | Copied into the app | the Shapes look, smooth Lines and Silhouette edges, and Download SVG (wt-vector.js) |
| [Arkvital music library (ArkMusic)](https://arkvital-media.addanapp.workers.dev) | Outside web service | Background music: the user's licensed Audiio tracks, streamed from our own Cloudflare R2 bucket by a small shared player. |
| [YouTube embeds](https://developers.google.com/youtube/player_parameters) | Outside web service | Plays a YouTube video inside the page (the privacy-friendlier youtube-nocookie address). |
| [Google Fonts](https://fonts.google.com) | Loaded from a CDN | Fraunces, Inter |

**Built into the browser:** Canvas 2D, WebGL, WebXR, Web Audio API, Screen Wake Lock, localStorage, File downloads (Blob), Fullscreen, IndexedDB.

**Anvil platform:** Anvil, Anvil Data Tables, Anvil JS bridge (anvil.js), Anvil Secrets, Anvil Users, Anvil Email, Anvil Google service, Anvil HTTP, Anvil timezones (anvil.tz).

**Build and test tools (not shipped):** axe-core, Node.js, Headless Chrome (DevTools Protocol), PyYAML.

<!-- libraries:end -->

## Working on it

See `.claude/skills/walltracer/SKILL.md`. In short:

```
python -I tools/check.py --ui                    # syntax, server tests, headless UI tests → ALL CHECKS PASSED
python -I tools/preview/devserver.py 8765        # the app on in-memory data: http://localhost:8765/  (?as=ana#studio, ?as=admin#admin)
python tools/deploy.py                           # dry run (needs PyYAML, so no -I)
python tools/deploy.py --push "Message"          # deploy: commit + push to GitHub, Anvil pulls it
```

## Project layout

```
web/            the interface: core.js/core.css (shared engine + design tokens), app.js (header, footer), pages/*.html
client_code/    Main.py (the only Anvil form: bridge to the server, sign-in), legal.py
server_code/    common.py, Accounts.py, Feedback.py, Admin.py, DemoData.py, legal_server.py, Projects.py, Stencils.py, StencilArt.py, Showcase.py
assets/         icon.svg + generated PNG icons, three.min.js (r158, loaded on the trace page), served at _/theme/<name>
tools/          sync_to_anvil.py (settings + table schema), deploy.py, check.py, preview/ (dev server, UI tests, screenshots), testing/
```

# Changelog

Newest first. Each entry is dated and marked with the `package.json` version it
lands AFTER (`>0.26.1` = unreleased on top of 0.26.1); the director bumps the
version at release time. See CLAUDE.md for the rule.

Entries from before the stable pilot (0.26.1) have been removed.

- **2026.12.18** (>0.26.21):
  Tests: the camera tests' stand-in `window` gains `getSelection`, which a
  canvas press now calls to drop a dragged-in text selection — five orbit /
  pivot tests had been failing on it since that fix.
  Tree rows (Hierarchy, file trees, overlay outline): a selected row is now
  filled with the same blue as the partial-selection bar at the left edge
  (blue-700, both of them; was a dark navy that barely stood out), with its
  icons and text near-white so they stay readable on it — in both themes. File trees (Asset
  Store) dim their size / count notes to near-white on a selected row too.
  A selected HIDDEN row keeps its label dimmer (half-strength italic) so it
  still reads as hidden on the blue.
  Labels: the offset of a dragged or exploded label is now a world-space
  [x, y, z] in metres instead of screen pixels, so the label stays put on the
  model as the view orbits and zooms (it no longer slides across the screen).
  A drag moves it on the camera-facing plane. Breaking for saved data and the
  postMessage API: `labels.set`/`labels.add`/`labels.get` carry
  `offset: [x, y, z]`; an old two-number offset (from a labels file,
  viewpoint, animation or host) is accepted but puts the label back on its
  anchor — move it again.
  Labels: Opacity now fades the label background, border and leader line
  but no longer the text, which stays fully opaque — in the viewport and in
  screenshots/video frames. Captured labels now draw their border in the
  leader-line colour, as on screen (was a fixed grey).
  Viewport: navigation no longer breaks after a drag that starts in the
  Hierarchy and ends over the viewport. That drag left a text selection
  covering the canvas, and every later press in the viewport started a
  browser drag of that selection instead of orbiting or panning, until
  another drag replaced it. A press on the canvas now clears any text
  selection, and the canvas never starts a browser drag.

- **2026.12.17** (>0.26.20):
  Home → Screenshot: ALT+click takes the screenshot without the Top/Bottom
  balls of the axis-ball gizmo (Settings → Gizmo → axis balls), so a plan or
  elevation shot shows only the X/Y balls, each with its axis line (the
  normal gizmo draws lines to the positive balls only; the negative balls
  get a solid gray backing so the line does not show through). The live
  gizmo is unchanged; the cube gizmo has no balls, so ALT+click there is a
  normal screenshot.
  `RibbonButton`'s `onClick` now receives the click event (`e.altKey` …).

  Export → State snapshot: Save snapshot now opens a save dialog by default,
  so you pick the folder, and the file is named like the other saves,
  `{Filename}_YYYY_MM_DD_HHMM.tdsnap` (default `State_Snapshot`), from a new
  Filename field. Its Save as toggle turns the dialog off to download to the
  browser's download folder as before; where the page has no save dialog
  (Firefox, some embedding pages) it always downloads. Files used to be
  named `state-YYYYMMDD-HHMM.tdsnap`. After a load, "Loaded: …" above Load
  snapshot… shows which file was applied (this session).
  **TODO before the prod build:** retake the `a01-export-snapshot` guide
  screenshot (the section has the Filename row now).

  Changing a label's leader colour now changes only that label for labels set
  by a host (`labels.set` / `labels.add` without `leaderColor`), loaded from a
  labels file saved before 0.26.20, or restored from a viewpoint. They used to
  follow the panel's colour, so recolouring one selected label, or changing
  "Leader line" with nothing selected, recoloured all of them. Label style
  changes are now undo steps even with nothing selected, and undo also puts
  back the panel's style; a colour-picker drag counts as one step.

- **2026.12.16** (>0.26.19):
  New setting "Avoid indirect draws" (Settings → Rendering → Culling, off by
  default, hotkey ALT 994, `avoidIndirect` for hosts), to try on a PC where
  the GPU hangs or the device is lost; Intel Iris Xe / UHD drivers are reported
  to hang on indirect draws. It draws with counts read back from the last
  frame and splits a heavy view over several submits. The price: newly visible
  parts appear one frame later while moving, the frame rate can be lower, "Two
  frames in flight" is ignored, and selection / hover outlines fall back to the
  selection tint. Not yet confirmed to cure a hang.

- **2026.12.15** (>0.26.19):
  Settings → Camera: the field of view can now be edited (default still 55°
  vertical), either as a vertical angle or as a horizontal one, which keeps
  its angle when the viewport is resized and matches how lens datasheets give
  it. Two placement buttons, "Eye at selection center" and "Eye at last
  click", move the camera eye to that point keeping the view direction, so
  you can look from a camera / lens object and check what it covers. Both
  have hotkeys, and hosts can set `fovAxis` / `fovDeg` through
  `settings.navigation.set`.

- **2026.12.14** (>0.26.19):
  Labels placed by hand or by tag import now keep the leader colour they were
  created with. They used to follow the panel's colour, so changing "Leader
  line" with nothing selected recoloured the line and border of every existing
  label instead of only the next ones.

- **2026.12.11** (>0.26.18):
  Right-button pan dragged off the viewport no longer pops a context menu on
  release — neither the browser's nor the menu of the panel it ends over
  (hierarchy, tables, timeline, dock tabs). Windows fires `contextmenu` at the
  element under the cursor, not at the canvas holding the pointer capture, so
  the canvas's own suppression missed it; the release now swallows that one
  event in the window's capture phase, before any panel handler.
- **2026.12.10** (>0.26.17):
  Mouse-wheel navigation, rebuilt (`cameraWheel.ts`). A notch moves 10 % of
  the distance to where the wheel heads, but never less than **Wheel min
  step** (0.2 m), so the wheel no longer crawls to a stop near the pivot: it
  passes through it, pushing the pivot ahead. Right after WASD flying (pivot
  at the eye) the wheel used to do nothing forward and crawl backward; it now
  moves at the min step forward, and backing off grows the step again.
  Travel goes into a queue drained at most at **Wheel max speed in / out**
  (150 / 100 m/s) and holding at most 0.4 s of travel; the other direction
  clears it. A spun free-wheel used to multiply the distance by up to 1.9 every
  frame, with no ceiling, and kept going after the wheel stopped. A notch now
  counts the same in every browser (Firefox's line mode was 3× Chrome's
  pixel mode).
  Settings › Navigation › Mouse (new): **Dolly to cursor** (off) — zooming
  in, the wheel heads for the surface under the cursor, which stays under the
  cursor (a `'dolly'` depth pick; until it lands, and over empty space, the
  point on the cursor's sight line level with the pivot). Zooming out backs
  straight off the pivot and leaves it where it is, so backing out never
  swings the view sideways. A surface it zoomed to becomes the pivot of the
  next orbit drag (until a pan, move or jump, or a zoom in on the centre).
  **Only while Shift is held** (off), one under each cursor option
  (`dollyNeedsShift`, `orbitNeedsShift`) — that option then acts only with
  Shift, so Shift can gate the dolly, the orbit or both (Shift+wheel's
  sideways scroll on Windows / Linux is read as the wheel). **Orbit around cursor** (off)
  — an orbit drag turns rigidly around the surface under the cursor where it
  starts (an `'orbit'` pick); not in fly / walk look-around. **Show pivot
  marker** (off) — a dot at the point the view orbits or dollies around,
  fading out 0.5 s after the move; never while the SpaceMouse moves the view,
  and a pan, movement key, touch pad or SpaceMouse input clears it at once. Hotkey toggles ALT 1783–1787 and
  steppers ALT 824–829, no default keys. **Shift + middle-drag** now orbits
  (Navisworks / Revit style) and, like the wheel, leaves fly / walk; plain
  middle-drag still pans. The navigation picks never take the single pick slot
  from a click / probe / measure pick, and never answer one.
  User guide › Settings › Navigation describes the new settings.
  **TODO before the prod build:** retake the Navigation settings screenshot
  and its reference table (`npm run docs:shots -- --only settings`, shot
  `settings-navigation`),
  then commit `docs/guide/img/` and `docs/guide/data/`.
  postMessage API: `settings.navigation.set` (SDK `settingsNavigationSet`,
  type `NavigationSettings`) sets Settings › Navigation — any subset of
  the nav store's keys (mode, speeds, sensitivities, the mouse wheel and
  cursor options above, SpaceMouse tuning), with the same strict rules,
  `reset` and read-back as the other `settings.<tab>.set` commands.
  `settings.get` now also returns these under `navigation`, so a host can
  read the current values and build presets / project defaults from them.
  The settings validator became generic over the store (`validateNavPatch`
  next to `validateViewerPatch`); a compile-time check pins the SDK type to
  the store's keys.
  SpaceMouse **Invert forward/back** is on by default (pull the cap toward you
  to move forward). Only users who never changed the setting get the new
  default; a saved choice is kept.

- **2026.12.08** (>0.26.16):
  Set Color: each rule header has a select button (left of insert-before)
  that selects what ONLY that rule matches — also when the rule is Off, so a
  filter can be tried before it is switched on. Nothing is coloured, like the
  panel's Select. The header buttons moved to their own component
  (`RuleHeaderActions`). User guide › Set Color describes it; the panel's
  reference table picks it up at the next
  `npm run docs:shots -- --only setColor` (see the f04 TODO below).
  Dev server HTTPS is opt-in: `npm run dev` serves plain HTTP, and
  `DEV_HTTPS=1 npm run dev` serves HTTPS (self-signed) — only needed to embed
  the dev instance in the deployed HTTPS viewer as an External-app dialog.
  Selection Color ribbon › Reset › **Show Sel / Hide Sel** toggle (also a
  hotkey, ALT 1782, no default key). On — the default, as before — resets show the
  selection color on the selected items. Off — after Clear All (ALT+R), a
  color or opacity reset, any unhide, or color undo / redo, the selected items
  show their own color instead, until the next selection. A color apply still
  hides the tint only on the items it colored. The transient render flag
  `suppressTintOnOverride` became `tintSuppress` ('none' | 'colored' | 'all').
  User guide › Selection Color: the new toggle is item 5 of Misc, Reset and
  History (Undo / Redo are now 6 / 7), in the page and the screenshot scene.
  **TODO before the prod build:** retake the Selection Color screenshots — at
  least `f04-misc` still lacks the new button and its numbers. A ribbon
  shot, so headless Chrome is enough:
  `npm run docs:shots -- --only f04`, then commit `docs/guide/img/` and
  `docs/guide/data/`.
  U / P (select parent / child) follow a ctrl+click: the node it adds becomes
  the one U / P walk from, and only that node moves — the rest of the
  multi-selection stays, also when walking up through a parent and back down.
  A ctrl+click that deselects stops U / P until the next click; a plain click
  or pick still makes U / P replace the selection as before.

- **2026.12.05** (>0.26.16):
  Navisworks import runs on several workers at once (Import Manager › Workers,
  1–8, never more than the cores the machine can spare; default 4, fewer on a
  machine with fewer spare cores or under 8 GB of memory — past 4 workers an
  import gains little). Each worker reads
  the file by range and cooks its own share of the models, so a large import
  is about twice as fast and no single worker holds the whole model. A root
  over 4 M triangles is cut into spatially compact pieces along the file's own
  spatial index (BVH), named `<root> (1)`, `(2)`…, and an element is never
  split between pieces. Files the converter cannot cut still convert in one
  worker; the other workers notice early, after about 100 MB, and close at
  once instead of waiting for the first one. Deciding that a file must be
  converted whole no longer parses its whole placement stream (it took about
  500 MB on a large federated file). If a multi-worker run fails, the import
  retries once with one worker.
  The Navisworks CLI gets the same as `--split-tris N` and `--shard K/N`.
  Converter CLIs: every thread option follows one rule — no value means the
  CLI's default, and asking for more threads than the machine has logical
  cores prints a warning and uses the cores there are. The IFC and Navisworks
  CLIs get `--threads`. The Navisworks CLI now reads a composite model by range
  instead of loading the whole file, and `--workers N` runs N shards side by
  side in one process (the same files as one worker, about twice as fast with
  4), so it can serve as a backend converter without the whole model in
  memory.
  Licence check: `npm test` now fails when a shipped third-party package
  (`src/generated/third-party-notices.json`) carries a licence we may not
  ship (GPL, AGPL, LGPL-only, SSPL, BUSL, non-commercial, or unknown), or has
  no licence text. MPL-2.0 is allowed only for the reviewed packages (ifc-lite,
  mediabunny), used unmodified. The vendored tessellator's manifest now states
  its real licence (SGI Free Software License B 2.0, not MIT), so the five wasm
  modules that use it are rebuilt.
  Fixed: a Navisworks file whose element names are long (PDMS exports name
  elements by their full ownership path) lost most of its selection tree. The
  tree reader stopped at the first name over 200 bytes; it now reads names of
  up to 4096 bytes.

- **2026.12.05** (>0.26.15):
  SQL Assets → Export Selected copies the databases into a folder you pick
  instead of downloading them: each is streamed while its shared lock is
  held, so a query writing to it can no longer break the copy halfway (that
  database is skipped and listed), and the copy shows progress in %. Import
  Database now hashes and copies each file in one streamed read, with
  progress in %. The progress text is shared with Model Assets → Export.
  A Container Branch image workflow: build a test image of any work branch
  before merging it into dev — `tredespace-branch:BRANCHBUILD-<run number>`,
  newest 5 kept. It stops at once when run from dev, main or a tag. Every
  container build now also shows the branch and commit it was built from
  after the version (About, Console banner, `/build.version`):
  `BRANCHBUILD-12 (ui/improvments_des4#1a2b3c4)`. The shared workflow's
  `dev-build` input became `build-tag` (DEVBUILD / BRANCHBUILD).
  Model Assets → Export failed with "An operation that depends on state
  cached in an interface object was made but the state had changed since it
  was read from disk": it opened every file before copying the first, and
  the browser refuses to read a file that changed after it was opened. Each
  file is now opened right before its own copy (the progress takes the sizes
  from the library), a failed read is retried once with the file opened
  again, and a file that still fails is skipped and listed at the end instead
  of stopping the export; a failed copy leaves no empty file behind. Import
  TDPP likewise opens each scan right before importing it.
  Plan for importing `.tdpp` laser scans over the host API
  (`plans/api_import_tdpp.md`): a `tdpp` import format for `assets.import` /
  the chunked upload, then streaming `assets.importUrl` downloads into
  browser storage so a GB scan never sits in memory. Not scheduled.
  Plan for streaming the `.tdp` import (`plans/improve_tdp_read.md`): stream
  the copy, hash and header check now and leave only the coarse-variant
  rebuild reading the file whole; optionally carry the coarse file through
  Export / Import so nothing is read whole. Not scheduled.
  Import Manager: a new Import TDPP section imports `.tdpp` laser scans —
  picked files, a folder or a whole folder tree (such as a Model Assets
  export) — into the store chosen there, streamed; Import TDP stays `.tdp`
  only, and Import LGSX / E57 no longer takes `.tdpp` (one place per type).
  Hotkeys ALT 697 / 698 / 699. Model Assets → Export shows its progress in
  %: the file's percentage and size copied, and the whole export's percentage
  on the bar.
  Model Assets → Export always writes each model under a folder named after
  its store, then its library folders. Before, two stores' models with the
  same folder and name (`aa/HA-STRU.RVM/_HA-STRU.tdp` and
  `bb/HA-STRU.RVM/_HA-STRU.tdp`) went to one path and the second silently
  overwrote the first; a name still taken in one folder now gets " (2)", and
  a name that already ends in .tdp no longer gets a second `.tdp`. Laser
  scans are exported too (`.tdpp`), and every file is now streamed — copied
  a piece at a time with a per-file progress bar — instead of read whole
  into memory, so a GB scan is fine. It
  stays a plain copy of the stored files (no model needs to be loaded); the
  row's tooltips say "shown in the list" instead of "VISIBLE", which read as
  visible in 3D.
  SQL Assets: an Export Selected button (ALT 684) beside Import Database
  downloads the selected databases as SQLite files, one file each; Delete
  Selected moved to its own row. A database a running query is writing to is
  skipped (read under a shared lock); same-named files from two stores get
  the store name in front.
  SQL Report: Save… and Load… at the bottom of the panel for the selected
  store (ALT 682 / ALT 683), with the usual Filename field. Load accepts a
  saved file or a store's own SQL_Reports.json; it warns and asks
  Continue / Cancel when the file was saved from another store or a report's
  main database is not in this store, and asks Append / Replace / Cancel when
  the store already has reports (an appended report whose id is taken gets a
  new one). For this the confirm dialog can take a third answer
  (`ConfirmDialogCore` `altLabel` + `onAlt`, the app's `dialogs.ask`).
  Dock library: a panel can opt out of the bulk actions with
  `bulkActions: false` on its definition. Collapse all / Expand all skip its
  group, Close all skips the panel, and the right-click menu's group and
  column rows count it out; its own ×, chevron and Close / Collapse rows
  still work. An app using the library marks its main view once instead of
  passing it to every call. The 3D view is marked so here, and ALT 637 now
  just calls `collapseAll()`.
  The panel right-click menu gained a Collapse all row (the same as ALT 637),
  and every row now has a tooltip saying what it does. A host app can show
  its hotkey on a row with the dock's new `menuRows` option; here Collapse
  all and Expand all show ALT 637 / ALT 639.
  Viewpoint editor: the Get buttons show how many items the viewpoint holds
  — "Get color set (2)" counts its Set Color rules, "Get labels (5)" its
  labels, "Get measurements (0)" its measurements, (0) when it has none.
  A Return button is disabled while the viewpoint has nothing of that kind
  to return (its hotkey then only logs that).

- **2026.12.04** (>0.26.15):
  A column whose groups are all collapsed turns into one thin rail with
  every panel's label stacked on it. Groups that sat side by side inside it
  (Set Color beside the Console, above the Label panel) were laid out side by
  side in the narrow rail too, so one of them got squeezed out of sight, and
  the rail still reserved their side-by-side width, clipping their labels and
  ▸ buttons.
  Panel groups get a right-click menu on their tabs and headers: close the
  tab, the others, the group or every panel stacked in its column; float it;
  collapse the group, the others in its column or the whole column; expand
  all. A middle click closes a tab, and ALT 637 / ALT 639 collapse every
  group except the 3D view / expand them all. A collapsed group whose tabs
  had wrapped onto two rows now keeps both rows instead of cutting the
  second off. For @tredespace/ui: `closeAll`, `collapseAll`, `expandAll`,
  `columnOf`, `panelsIn`, `groupsIn`, `canClose`, `canCollapse`, and typed
  events — `manager.on(type, fn)` / `onAny` / `useDockEvent` report open,
  close (real or a layout swap), activate, collapse, float and dock from
  every route.
- **2026.12.04** (>0.26.14):
  Clipping planes follow the plane tool all the time: moving one plane's cut
  (arrow, Position, Center) takes the other planes' helper squares along to
  the new corner. A plane switched on while another is on now starts at the
  tool's point instead of the last click; Center still moves it to a click.
  Clipping planes share one plane tool instead of a gizmo each. It sits where
  the enabled planes meet (the corner of the cut with all three on): a dotted
  arrow per plane, in its colour, moves that plane's cut, and solid grey
  arrows along the directions no plane crosses slide the tool (and the helper
  squares and rotation point) without moving any cut. Rotate is one plane at
  a time — turning it on for one turns it off for the others, a second click
  turns it off — and the plane turns about the tool's point. The Z plane now
  starts flipped, keeping what is below it, so a level cut reads as a plan
  seen from above. Hovering an arrow or square of any editing gizmo now shows
  the dashed line it moves along, not only while dragging, and Settings →
  Gizmo → Edit handles → Guide line sets that line's colour.
  Transform objects get their own axes. An item that is not lined up with the
  model (a nozzle at an angle) could only be scaled and tipped along the
  model's X/Y/Z, and its pivot had a position but no direction. The pivot now
  has optional **axes** (`pivot.axes` in the file; absent = the model's, so
  existing objects and files are unchanged): the scale runs along them and the
  gizmo follows them. Set them while placing the pivot — new rings next to the
  arrows, or **Align** (ALT 123: click a face to line the nearest axis up with
  its normal, then an edge to twist the other two) — or type them as
  **Pivot axes** in the Transform Objects list. Reset drops them with the
  offset.
  New **Local** toggle in the Transform ribbon's On/Off group (ALT 113, on by
  default, remembered): the move / rotate / scale handles, the arrow steps and
  the 90° turns follow the object's own axes, so a turned box can be tipped
  about its own edge. Off = the model's axes, as before.
  Gizmo handles now react to the pointer: hovering (or dragging) a ring, arrow
  or square dims the others — for the selection, clip box / shape and plane
  gizmos alike.
  The Transform Objects list has a new axes button per row: it shows that
  object's axes in the view at its pivot, following every typed number.
  Fixed on the way: a scale drag along an axis that is not one of the model's
  added a small false turn (the turn of the drag matrix was read from its
  columns; now a polar decomposition).
  New Object (ribbon or ALT 131) opens the Transform Objects panel when it is
  closed, and finishing a measurement opens the Measurement List when it is
  closed, so the new row is seen. An open panel is not brought to the front,
  and nothing opens in kiosk mode (`ensurePanelOpen`, panelToggle.ts).
  Animation objects get own axes too (Key panel › Object › **Axes**; `axes`
  on the object in the file — older builds ignore it). Animation is rigid, so
  they move nothing: a key's Rotate (and the next key's) is then shown and
  typed about the object's own axes — Rotate Z alone opens a valve on a
  slanted stem — and the gizmo follows them with Local on (it used to stay
  on the model's axes while animating). The Transform ribbon's pivot rings
  and Align now work while authoring and set them on Lock; To animation
  carries a transform object's pivot axes along, and the AI brief lists them.
  The Transform Objects list's Rotate is likewise about the object's pivot
  axes when it has some (the caption says so). Only the fields change: files
  keep rotations in model axes.
  Editing gizmos keep one size on screen: the transform gizmo's handles grew
  and shrank with camera distance (0.7–1.5×), the clip box / shape arrows and
  rings and the clip plane handles were sized in metres, so they all changed
  with zoom. Now every arrow, ring and square is 80 px long on screen at any
  zoom (face and cylinder handles still sit on the shape they resize). New
  Settings → Gizmo → **Edit handles** → Size (`editGizmoSize`, 50–300 %,
  default 100) scales them; its section reset is ALT 1266.

- **2026.12.03** (>0.26.13):
  Noted a suspected GPU-hang path in `plans/outline_potential_issue.md`: the
  hidden part of the selection outline draws every in-view meshlet of the
  selection in one pass, without the per-frame meshlet cap. Not confirmed and
  nothing changed yet; the note lists how to test it and possible fixes.
  Two opt-in culling settings for large models, both off by default
  (Settings → Rendering → Culling). With one frame on the GPU at a time the
  frame rate drops in vsync steps: a 1028-model scene with 1.9 ms CPU and
  14.5 ms GPU ran at 27 fps instead of 60. *Two frames in flight* lets the GPU
  start the next frame before the last one finished — smoother when the GPU is
  the limit, at one frame more latency and more GPU load. *Skip models outside
  view and clipping* tests each model's box on the CPU first and leaves
  off-screen and clipped-away models out of both GPU cull passes, which
  checked every meshlet of every model each frame (7.7 ms of that frame).
  The clip test uses the model's box itself, not a sphere around it, and
  combines the shapes: a model that is only partly inside a slice box, with
  that part cut away by a clip plane, is skipped too, and so is a model
  outside every box of a multi-box clip. The VRAM budget can use the same
  test through *Exact clip test* (Settings → VRAM budget, off by default,
  ALT 993): models wholly clipped away then count as unseen and lose detail
  even when the sphere around them touches the clip box.
  Models with moved or animated items, and all models during a gizmo drag, are
  always culled. Stats gains a *models skipped* row; both settings have hotkeys
  (ALT 991, ALT 992), save with the settings file and are in the SDK's
  `RenderingSettings`.
- **2026.12.03** (>0.26.12):
  Saved files get a name the user chooses. Settings, Set Color, Measurements,
  Transform Objects, Labels, Viewpoints, Clipping Shapes and the Animation
  ribbon have a Filename field, with defaults Tredespace_Settings, Set_Color,
  Measurements, Transform_Objects, Labels, Viewpoints, Clipping_Shapes and
  Animations. A save adds the date and time, for example
  `Labels_2026_12_03_1412.json`; animations keep `.tdanim.json`. Typed names
  are remembered across reloads. A folder toggle beside the field (Save as,
  off by default, remembered per panel) makes Save open the browser's save
  dialog so the user picks the folder; it is greyed out where the browser has
  no such dialog (or inside a cross-origin embedding page). After a load, a
  "Loaded: <file name>" line above the field shows which file the content came
  from (its name without the extension). Save, Load and Delete all moved into
  a footer at the bottom of each panel, which stays put while the content
  scrolls; in Measurements and Clipping Shapes only the list scrolls, so
  Config / Common stay in view, and both list headers have Collapse all /
  Expand all buttons for their rows. Measurements lost its "Load & save"
  section and Transform Objects its "Objects & files" section (New Object and
  collapse / expand stay on top). The Animation ribbon has a new Load/Save
  section with the field and New, Open, Save under it. Animation Save no
  longer names the file after the animation or the file last opened, and a
  cancelled save dialog leaves the animation marked unsaved.

- **2026.12.03** (>0.26.11):
  Measurement snapping now respects clipping (planes, the clip box and clip
  shapes). The snap ray-cast used to hit geometry that was clipped away, so it
  found edges and corners on parts the user could not see; now the sight line
  passes through clipped parts to the first visible surface, and corners,
  edge points and seams on the clipped side of a visible triangle are never
  offered.
  The X clipping plane now starts square to its axis (°el 0) instead of tilted
  5°, both at startup and after Reset all; the reset now reuses the startup
  defaults so the two cannot drift apart again.
  Clipping box: switching clipping off and on again with Z keeps the box where
  and how big the user left it. Before, every Enable after any click on the
  model reset it to a 5 m cube around that click; now only the first Enable
  places the box (around the last click, else covering the scene).
  Clipping planes: the Position Step can now be typed down to 0.001 m (it was
  clamped to 0.1 m and rounded to 2 decimals); its − / + still move it by
  0.1 m. The Position field shows and keeps 3 decimals, so a 1 mm step really
  moves the plane instead of being rounded away.
- **2026.11.30** (>0.26.10):
  U / P tree navigation now walks past the model root into its import
  folders: U keeps going up folder by folder (each step selects that folder,
  scoped to the model's plant like a folder-row click) until the top folder
  under the plant band; P walks back down through the same folders to the
  originally-picked node. An imported file usually sits in its own folder,
  so U now reaches "the whole file" and beyond.

  NWD import: objects made of several materials (Revit families such as
  chairs) are whole again when selected or isolated. A cooked item holds one
  colour, so only one material's parts belonged to the object's tree entry;
  the rest could not be selected, isolated or hidden with it. Such an object
  is now a group with one child per material.

  NWD import: see-through materials stay see-through in files whose model
  tree carries no opacity (seen in SVF-loader files, where e.g. access-zone
  boxes rendered as solid magenta). The placement stream's material record
  holds the transparency after the colours; it was never read. Revit NWCs,
  which carry it on the tree as well, convert exactly as before.

  NWD import: georeferenced models (site coordinates far from the origin)
  keep their detail. Every placed position was computed in 32-bit floats at
  the site coordinates, which step by about 0.125 m that far out: thin
  railings flattened or widened, curved furniture turned into slabs. The
  converter now shifts such a model to its own origin first (by the median
  placement, recorded in the status file's notes). Models near their origin
  convert exactly as before.

  NWD import: large meshes in SVF-loader files no longer show stray triangles
  spanning the whole object (seen on façades). The long-stream `f0 HI LO`
  token decoded in the paragraph below names a vertex (or normal-table entry)
  directly; it was read as a copy of an earlier output position, which only
  agrees until an id repeats. Output for other files is unchanged.

  NWD import no longer hangs on SVF-loader files (models brought in from the
  cloud viewer format). Their large meshes use two things the geometry decoder
  did not know: an absolute index reference (`f0 HI LO`) for streams longer
  than 4096 ids, and polygon tables with more than 10 000 polygons. Those
  meshes failed to decode, and the shape-reconstruction fallback then ran for
  minutes on each 20 k-vertex record, so the import showed nothing. Both are
  now decoded, and the fallback is skipped for records above 2 048 vertices
  so a mesh that still fails can no longer stall an import. Output for
  previously supported files is unchanged.

- **2026.11.27** (>0.26.9):
  SQL Table filters: each column filter has an operator, shown as a bare
  symbol that becomes a button on hover. Text columns now default to
  **contains**; a value with `*` / `%` still matches the whole value, so
  `PIPE*` keeps meaning begins with. Number columns default to equals. The
  other operators are equals, not equal, does not contain, begins / ends
  with, in list / not in list, blank / not blank, and for number columns >,
  ≥, <, ≤ and between (`100..250`, one end may be left open). A column counts as a number column
  when every value SQLite returned is a number. Its header shows `123`
  (otherwise `abc`), its values are right-aligned, and `80` matches 80.0.
  Typing `>=`, `<=`, `>`, `<`, `!=` or `<>` first switches the operator.
  Pasting several spreadsheet cells into a filter makes it an in-list
  filter, edited one value per line in a resizable list editor. In-list
  matching uses hash sets, so long lists stay fast at the 450k-row cap.
  `Alt`+`↓` in a filter opens its operator menu. Filters still reset when a
  new result arrives. Operator ids follow the `@simple-html/grid` v6 names.
  @treDeSpaceUI: `Menu` gains `focusId` and arrow-key navigation, and hands
  focus back after Escape or a pick when it was opened from a key. Escape
  now closes a `Menu` in the app: it listened in the bubble phase, where the
  app's Escape hotkey (Clear selection) had already claimed the key, so only
  a click outside closed it.
  `usePopoverAnchor` and `PickerPopover` are now exported, for popovers of
  your own (README and a new gallery tab).

- **2026.11.27** (>0.26.8):
  NWD import: federated models (sub-models appended from other files) now
  convert with the right shapes and a full tree. A placement frame's record
  number counts the file's on-disk records, where meshes and parametric
  discs / tubes are interleaved; it was read as a mesh number, which gave
  almost every part another part's shape, or none, as soon as a sub-model
  held parametric primitives (on a 548k-frame review model 95 % of frames now
  check out exactly, against 24 before). Discs and tubes are tessellated and
  placed as on the plain RVM-loader path. The strict tree parser now reads
  File (sub-model) nodes, their trailers and the general material framing,
  so such a model gets its real tree (11 roots, 251k nodes) instead of one
  unnamed `model`. `nwd2tdp` wasm rebuilt. Large federated models can still
  run out of browser memory; the streaming / size-budget plan is in
  `rust_src/crates/nwd-core/docs/what_we_know_v1.md` › Open problems.
  Plan for the SQL Table filters (`plans/table_improvements.md`, with a
  clickable mock next to it): an operator button per column (not equal,
  does not contain, in list, number comparisons, blank), number columns
  detected from the values, pasting a spreadsheet column as an in-list
  filter with a list editor, and an optional WHERE expression bar. Not
  implemented yet.

- **2026.11.25** (>0.26.7):
  Ribbon: stretching the columns to a wider section title is opt-in again
  (`RibbonSection fill`), used only by Home › Selection — the change above
  had stretched every section.
  **TODO before the prod build:** the Home guide screenshots (`f01-*`, the
  only ones regenerated while every section stretched, e.g. Canvas) must be
  taken again, UI and GPU shots, from a Chrome with a real GPU (start it as
  in the header of `scripts/doc-shots.mjs`):
  `npm run docs:shots -- --only f01 --browser-url http://127.0.0.1:9222`
  This also covers the f01 GPU-shot TODO below.
  Home ribbon: Draw Mode is two sections, Sketch (On + Gray / Fill / Color,
  formerly Wire / Colour Fill / Colour Wire) and Selection (Tint / Outline /
  Both). `RibbonSection` columns now share a title that is wider than the
  buttons, so the buttons span the whole section instead of leaving a gap.
  User guide › Home: the section, the sketch task and the screenshot scene
  use the new names; the Home ribbon and Hierarchy screenshots are
  regenerated (the two GPU shots still show the old labels).
  **TODO before the prod build:** refresh those two GPU shots (`f01-layout`,
  `f01-task-sketch-viewport`) from a Chrome with a real GPU:
  `npm run docs:shots -- --only f01 --browser-url http://127.0.0.1:9222`
  (start that Chrome as in the header of `scripts/doc-shots.mjs`).
  Transform objects stay in the model file they were made in. Items are
  named by fullname, so the same file loaded twice (another store, or under
  another name) or another file with the same names was pulled in — Select
  lit up every copy, a move moved them all, and the shortest-group search
  and the parent check counted them too. An object now records its files
  (`models`: store, folder and file name; saved in the JSON, older files
  without it still look everywhere) and every lookup stays in them; Select
  replaces the selection with just those items.

- **2026.11.19** (>0.26.6):
  `tsconfig.tsbuildinfo` is no longer kept in git and `*.tsbuildinfo` is
  ignored. It is the TypeScript compiler's local build cache: committed once
  by accident, never kept current, and every type check marked it modified.

  SpaceMouse (3Dconnexion) support through WebHID (Chrome/Edge). Settings ›
  Navigation › SpaceMouse pairs the device once; later visits re-open it
  without asking. The SpaceMouse flies the camera: push to move along the
  view, lift/press to rise/sink, twist/tilt to look around. Pushing it switches
  orbit to fly (walk is kept). Speed follows the fly/walk speed (Shift =
  sprint), and look sensitivity, deadzone, dominant axis and invert
  forward/back, pitch and yaw are tunable. Both buttons act on the screen
  centre, so you aim by flying and never reach for the mouse: left = select
  it, right = fly to it (the Space+click move). A small centre crosshair
  shows while the SpaceMouse is in use and fades out once it has been still
  for 2.5 s (on by default; toggle and delay in the same settings section).
  A canvas click that arrives while a SpaceMouse button is held, or within
  0.6 s of one changing, is ignored. 3DxWare can emulate a mouse click per
  button, and that echo re-selected (or cleared) whatever sat under the mouse
  pointer right after the button had selected the centre.
  Input is ignored while the tab is not focused and under the animation kiosk lock.
  No new dependency: the WebHID types used are declared in
  `src/lib/spacemouse/webhid.ts`.

  Settings › Navigation › "Invert mouse up/down": flips the vertical of the
  left-button mouse drag (look/orbit), as many games and CAD tools offer.
  Touch and the navigation gizmo are unchanged.

  Fix: ArrowLeft/ArrowRight panned the wrong way. ArrowUp moved the view up
  while ArrowRight moved it left, because the camera's `right` vector points
  screen-left (native convention). The arrows now pan the way they point.

- **2026.11.19** (>0.26.5):
  GPU memory: a meshlet now costs only the GPU lists its draw path uses.
  On the default vertex-pull path that is 100 bytes per meshlet instead of
  a fixed 164, and indices take half the space.
  - **Indices are u8 on the vertex-pull paths:** meshlet-local indices
    never exceed 63, so the pack emits bytes and the vertex-pull shaders
    and measure snap read them directly. Only MDI keeps a u16 hardware
    index buffer. A compute pass converts each model's indices on the GPU
    when the draw path crosses MDI, so no CPU copy is kept.
  - **Lists follow the path:** vertex pull writes 4-byte list entries
    (8 for the sorted transparent list), MDI keeps its 20-byte draw
    records (160 bytes per meshlet in all). Every model keeps its sorted
    and outline lists from upload, as before: allocating them on first use
    would stall a frame in most sessions for a few bytes per meshlet. The
    static full list exists only on the no-cull path.
  - **The budget uses the same numbers:** `src/lib/render/drawLayout.ts`
    is the single source of these per-path sizes. The renderer allocates
    from it, and the mixed repack's per-item estimate receives the
    renderer's current sizing, so more full detail fits under the same
    VRAM budget (when the budget is on, that also means more geometry
    drawn).
  Fix: in orthographic view, cone culling could drop surfaces that face
  the camera. The cone test measured direction from the orbit eye point,
  but the orthographic depth range spans the whole scene, so geometry
  between the viewer and that point was tested from behind. That side
  was culled and the far side drawn instead. Orthographic now uses
  meshoptimizer's own test for that projection (`dot(forward, axis) >=
  cutoff`).
  Generic GLB cook: each draw range is reordered for the vertex cache
  before meshlets are built (as the Rust cook already does), and meshlets
  are built with cone weight 0.25 (meshoptimizer's default when cone
  culling is used) instead of 0.
  Fix: with MDI on (Chrome flags) and vertex pull off, most of every model
  disappeared. Each MDI draw record carries its meshlet in `firstInstance`,
  and WebGPU skips an indirect draw with a non-zero `firstInstance` unless
  the device has the `indirect-first-instance` feature, which was never
  requested. The renderer now requests it with MDI and offers MDI only
  when the adapter has both features.
  README › Supported files now says that an NWD / NWC import brings in
  geometry and the object tree, but not the per-object properties stored
  in the file. `plans/attributes.md` plans how imported files' properties
  (and separate attribute files, such as RVM's) could reach the viewer.
- **2026.11.19** (>0.26.4):
  Viewpoint Editor: the list is virtualized, so a long set stays quick.
  - **What changed:** only the rows in view are mounted, plus the open row.
    Before, every viewpoint was a mounted row with its buttons, so a set
    of thousands made the whole app slow. Checked headless with 3,000
    viewpoints (open, move, activate, insert, rename): 27-59 rows mounted,
    the whole run about 15 s. A similar 3,000-viewpoint run with the old
    editor in the layout took over three minutes.
  - **Buttons stay on top:** Add viewpoint, Save, Load and Delete all no
    longer scroll away with the list.
  - **One-line row headers:** a long name is cut with an ellipsis (closed
    rows must be one height); the Name field shows it whole.
  - **The editor follows the selection:** when a viewpoint becomes the
    selected one (activated from the Viewpoint Viewer, Add viewpoint,
    Insert before, Move up / down), the list scrolls to its row.
  - **Shared with the Viewpoint Viewer:** both lists use one hook
    (`useOpenRowVirtualList`: fixed rows, one measured taller row). The
    viewer's list now scrolls only when the active viewpoint changes, so
    resizing the panel no longer jumps it back to the active one.
  - **Tests / guide:** `tests/openRowLayout.test.ts` covers the row and
    scroll arithmetic; the F11 guide describes the list.
  Fix: NWD files written by Navisworks' Inventor reader imported as a
  single `model` element at 100× their size.
  - **Hierarchy:** some nodes store an empty class slot (a plain `0`).
    The tree parser is strict, so it dropped the whole tree on the first
    one. Now an empty class slot is accepted, and these files keep their
    full Navisworks tree. Every placement still links to its part, as on
    the Revit files.
  - **Units:** the automatic unit now comes from the unit code each NWD
    stores next to its loader name: 0 metres, 1 centimetres, 3 feet, and
    so on through Navisworks' unit list. Inventor files are in centimetres
    and now come out in metres. RVM and Revit files resolve to the same
    factor as before, so their output does not change. If a file has no
    unit code, or its codes disagree, the old rule still applies (Revit →
    feet, anything else as stored). The status note now names the unit,
    e.g. "Stored in centimetres: geometry scaled to metres (× 0.01)".
  - **Tests:** synthetic unit tests for the empty class slot and the unit
    code. The sample tests now also check the stored unit of every
    committed RVM and Revit file.
  - **Docs:** `what_we_know_v1.md` moves the unit code from candidate to
    decoded, records the empty class slot and adds Inventor-reader
    coverage.
  Viewpoint Viewer: easier to step through, and built for many viewpoints.
  - **Top row (fixed):** previous / next arrows around an "x / y" position
    (`ALT 1292` / `ALT 1293`, new `viewpoints.prev` / `viewpoints.next`).
    Stepping goes through the normal activate, so unsaved edits are still
    asked about; it stops at the first / last, and with nothing active Next
    starts at the first and Previous at the last.
  - **One at a time** (`ALT 1294`): shows only the active viewpoint — full
    name and description — instead of the list. Remembered in localStorage
    (`tds:viewpointViewer`, cleared with the viewpoints reset).
  - **Bottom row (fixed):** Load, Mute labels and Mute measures moved under
    the list, like the Settings panel's buttons, so they stay put while the
    list scrolls.
  - **Virtual scrolling:** only the rows in view are mounted
    (`useVirtualRows`); checked with 3,000 viewpoints, about 30-40 rows
    mounted. Rows are a fixed height, so a long name is cut with an ellipsis
    in the list (One at a time shows it whole); the active viewpoint's
    description still hangs under its row, and the list scrolls to the
    viewpoint stepped to.
  - **User guide:** F11 text, scene and pictures updated (new
    `f11-viewer-one`).
  Fix: a saved report's **Detail** button showed the same first row for
  every click unless its SQL read `TREE_VIEW_ARGS` itself.
  - **Cause:** only the SQL Editor's As Detail wrapped such a query to the
    clicked item (`select * from (…) where fullname in (select fullname from
    TREE_VIEW_ARGS) limit 1`). The report's Detail button and the report
    editor's As Detail bound the SQL as written.
  - **Fix:** all three now go through one action
    (`sqlReportsActions.asDetail`), so the wrap is the same everywhere. SQL
    that reads `TREE_VIEW_ARGS` is still bound as written; the saved report
    is not changed. The host API's `sql.detail` is unchanged — it binds the
    SQL it is given.
  SQL Reports: a COLORING report now has the SQL Editor's five buttons —
  **As White / As Transparent / As Hidden / Use Set Color / As Selection** —
  in place of the **Coloring** button and its "apply as" box.
  - **Why:** Coloring ran the query once and the box kept that result, so
    after a filter was changed its buttons still painted the old rows, and
    the box stayed up with the old row count. Each button now runs the
    report with the filter values shown at that moment; nothing is kept
    between clicks.
  - The editor, the report row and the report editor's test buttons share
    one run-and-apply action (`sqlReportsActions.runAndColor`); As Selection
    logs how many names were found from all three.
  - **User guide:** F12 text, scene and pictures updated (`npm run
    docs:shots -- --only f12`, headless; the three viewport pictures keep
    their GPU captures).
- **2026.11.18** (>0.26.3):
  Fix: the dev build stopped at start with "Invalid hotkey bindings:
  settings.reset.shortcuts and settings.storagePersist share the same keys
  ALT 1264".
  - **Cause:** the per-section Settings reset shortcuts are numbered by
    position (`ALT 1241` + n). Adding the Navigation gizmo section in the
    middle moved every later section's default by one, and the last landed
    on `ALT 1264`.
  - **Fix:** the new section now sits last with a fixed `ALT 1265`, and
    every other section has its old key back.
  - **Not affected:** production builds only logged it, and keys a user
    changed themselves were never affected: they are applied without that
    check, and a clash only shows as a conflict in Settings → Shortcuts.
  - **Tests:** `tests/hotkeyBindings.test.ts` runs the boot check over the
    whole table in `npm test` (same keys, bad keys, reset keys staying put),
    plus a user binding that lands on a new default. `vitest.config.ts`
    gains the `@treDeSpaceUI` alias for it.

  User guide:
  - F1 Home has a new *The navigation gizmo* section: the two styles,
    switching them, the snap dots, Shift+click and moving the gizmo.
  - The Hierarchy toolbar list now has *Temporary isolate*.
  - Settings → Gizmo describes the new Navigation gizmo settings.
  - The screenshot and clip-plane steps no longer assume the cube.

  DESIGN.md and the gizmo plan list the settings as built. The guide's
  screenshots (`npm run docs:shots`) still show the old Settings → Gizmo tab
  and need a re-shoot.

  New `plans/future_events.md`: a backlog of host API commands and events
  to add later, each with sample code (SDK method, handler, EVENTS.md
  entry, host use). It starts with the temporary isolate command and event,
  plain hide / isolate commands, a `settings.changed` event (to see when a
  user switches the gizmo style) and the model's true north on
  `model.loaded`.

  Hierarchy toolbar: a **temporary isolate** button after Model order, also
  on hotkey `ALT 805`. Switched on, it hides everything that is not
  selected, like Isolate. Switched off, it shows again exactly what it hid,
  and selected parts that were hidden before go back to hidden. Colours you
  set and parts you hide while isolated stay as they are. Each switch is
  one undo step.

  Navigation gizmo: a second style, **axis balls**, is now the default
  beside the cube. A right-click or a press-and-hold on the gizmo switches
  between them, and Settings → Gizmo → Navigation gizmo offers the choice
  too.
  - **Balls.** The balls show the first letters of the face names, as the
    ribbons' letter buttons do. Small 45° snap dots between them give the
    cube's angled and iso views. They appear only while the pointer is over
    the gizmo, and only on the side facing you; on touch, a tap shows them
    for 3 s. Clicking a ball views from that side (a setting can make it
    look toward it instead). Clicking it again, or Shift+click anywhere on
    either style, gives the opposite view. Dragging the balls orbits.
  - **True north.** A north angle (degrees clockwise from the model's +Y,
    the back side) can be set, and the cube can mark true north with a
    round N chip and a small triangle pointing at it. Both are drawn in the
    cube's own colours (face, line and text, or sketch mode's). The marker
    is off by default, so the cube looks as before until a project or user
    turns it on. The balls never show north.
  - **Ball background.** A faint, see-through sphere sits behind the balls:
    white at 15 % by default. Its colour and opacity are settings
    (`gizmoBallsBgColor`, `gizmoBallsBgOpacity`), and 0 % hides it.
  - **Moving the gizmo.** Its drag handle sits clear of the balls (and of
    the north marker), shows the app's own tooltip, and Shift+click on the
    handle puts the gizmo back in its corner.
  - **Top and bottom views** can keep the heading (as before), turn +Y up,
    or turn true north up.
  - **Host API.** `settings.gizmo.set` sets all of this (`gizmoStyle`,
    `gizmoBallClick`, `gizmoSnapDots`, `topViewHeading`, `northAngle`,
    `gizmoNorthMarker`), and an empty payload or `settings.get` reads back
    whether a user switched style. RVM models keep their axes, so their
    plant north is +Y, the cube's back side.

  New `plans/navigation_gizmo.md`: the gizmo design behind this. It covers
  the cube with a true-north marker beside axis balls with hover-only 45°
  snap dots, as plant-design tools often use. It also covers models whose
  +Y is not north, and records that a compass ring was tried and dropped.
  A throw-away browser prototype is in `plans/gizmo/prototype.html`.

- **2026.11.18** (>0.26.2):
  Screenshot (Home button and `view.screenshot`): the navigation cube is in
  the picture again, and the picture really is rendered at the higher
  resolution. When the view had already settled, the capture took the very
  next frame — still at screen size, because the switch to the capture size
  waited for the live-resize pause — while the cube was already placed for
  the larger size, so it fell outside the frame. The capture size now
  applies at once, and a frame at a stale size is never captured (this also
  covers video export frames).

  Hierarchy search: Ctrl+click (⌘ on a Mac) on a match adds it to the
  selection, or takes it out again, the same as Ctrl+click on a tree row;
  the tree still opens at the match. A new **One row per name** toggle
  right of `* / =` lists a name found several times only once, with a
  `×N` count. Clicking it selects every item with that name, across all
  loaded models, and opens the tree at the first (shallowest) one;
  Ctrl+click adds them all. Duplicates are merged before the ten-row
  limit, so they no longer push other matches off the list. The user
  guide describes both.

- **2026.11.17** (>0.26.2):
  Version gate (CI, no app change): moved from `ci.yml` into its own
  `version-gate.yml` on `pull_request_target`, so main's copy always runs
  and a PR cannot loosen the gate it is checked by; it never runs PR code.
  Tightened: only this repository's own `dev` may target `main` (a fork's
  `dev` is refused), it re-runs when the PR title is edited, a `MAJOR` bump
  must reset `RELEASE` to 1 (`0.26.3` → `1.26.1`, so a mistyped `MAJOR`
  fails), a file moved out of `src/` counts as an app change, and the
  version must be a word of its own in the title (`v0.26.30` no longer
  passes for `v0.26.3`). CONTRIBUTING.md and `plans/action.md` describe the
  new rules, the fork workflow (fork `main` / `dev` only synced, work
  branches PR into this repository's `dev`) and the branch-protection
  setup order.

  New `plans/action.md`: suggested CI improvements (run on every branch,
  boot test, CHANGELOG check, Rust format/clippy cleanup), postponed until
  after the pilot. No CI change yet.

  Pages workflow (manual, for trying a branch on a test fork): it now
  builds the branch picked under "Run workflow" and force-pushes the site
  to the root of `gh-pages` as a single commit, so that branch holds only
  the latest deploy instead of growing a history. The build's version reads
  `<branch>#<short sha>`, so About and `/build.version` show which branch
  and commit are live. Pages must be set to deploy from the `gh-pages`
  branch.

  More ribbon buttons get a shortcut, so a keyboard user or a host driving
  the viewer through `hotkeys.run` can reach them too:
  Clipping Box face resize (ALT 3300–3305 grow, ALT 3310–3315 shrink) and
  move (ALT 344–349), Clipping Plane Center (ALT 3001–3003 for X/Y/Z, only
  while that plane is on), and the Transform pivot Lock / Cancel (ALT 127 /
  ALT 128, only while placing a pivot). The Selection Color ribbon's Panel
  button is now linked to the Color Panel's existing show/hide shortcut
  (ALT 671), and a click toggles the panel the same way instead of only
  opening it. The user guide lists the new keys.
- **2026.11.17** (>0.26.1):
  Selection Color › Opacity Override: the Set Sel button now shows its
  shortcut (T) in the tooltip — the binding existed but the button was not
  linked to it.

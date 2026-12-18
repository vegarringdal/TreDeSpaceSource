# EVENTS.md — postMessage API (v1, implemented)

The app can be hosted in an iframe (or opened by a parent window) that drives
it with `postMessage` and reads results back. This document is the protocol
reference; the implementation is a thin validated adapter
(`src/lib/messageApi/` + wiring in `useAppStartup.ts`). A demo host page lives at
`/demo/` in dev (`demo/index.html` + `demo/main.tsx`) — it embeds the app in an
iframe and drives every command through the SDK with a request/response log.
`/demo/?dialog=1` is the same page for hosting INSIDE the viewer (add it as an
External app panel): no iframe, just the controls + console, and the SDK
targets `window.parent`; `app.ready` was announced before such a panel
existed, so the app answers the client's hello with it and `ready()` resolves.

**Host SDK:** hosts don't have to hand-write envelopes —
[`api/tredespace-client.ts`](api/tredespace-client.ts) is a dependency-free,
fully typed client class they COPY into their own codebase (correlation ids,
ready-handshake, timeouts and transferables handled; one typed method per
command below). It is not part of the app build; keep it in sync with this
document when the protocol evolves.

```ts
import { TredespaceClient } from './tredespace-client';

const client = new TredespaceClient(iframe, { targetOrigin: 'https://viewer.example.com' });
await client.ready();
await client.colorRulesSet(
  [{ filters: [{ op: 'append', mode: 'contains', value: 'PIPE' }], color: '#ff8800' }],
  { run: true },
);
const res = await client.selectionGet(); // Result: { data?, error? } — never throws
if (res.data) {
  console.log(res.data.fullnames);
}
```

`targetOrigin` may be a full URL — only its origin is kept, so a viewer proxied
under a path (`https://portal.example.com/tredespace`) works as written.

## Principles

- **Request/response, always.** Every inbound command gets exactly one
  response message with the same `id` — success or error — so the host can
  chain work ("when done, do X"). No fire-and-forget.
- **Versioned envelope.** Both directions carry `tredespace: 1` (protocol
  version) so hosts and app can evolve.
- **Origin allowlist.** The app ignores messages unless the sender origin is
  allowed. Checked live per message, in order: master switch
  (Settings → External → API security, "Enable postMessage API" — off means
  ALL API messages are dropped, same-origin included) → same-origin →
  origins configured in that settings section → origins of configured
  External-app panels (embedded iframes post to `window.parent` and are
  allowed automatically) → the embed-time URL parameter
  (`?apiOrigins=https://portal.example.com,https://other.example.com`),
  honored only while "Allow ?apiOrigins= URL parameter" is on (default on;
  turn it off for a strict settings-only allowlist). The parameter is a
  request, not a credential — whoever builds the URL writes it. **Inside an
  iframe** it is granted without a question only while the viewer holds no
  models, scans or SQL databases: then there is nothing to read, and the grant
  lasts for that page load only (it is never saved). Once the viewer holds
  data the user is asked to Allow/Deny the named origins, exactly as **in a
  window another page opened** (`window.open`); Allow saves them to the
  settings list (removable there) and then sends `app.ready` to the host. So
  a host that keeps models in an embedded viewer sees that question once, on
  the first visit after its first import. The reason: browsers partition a
  frame's storage per *site*, not per origin, so a page on the viewer's own
  registrable domain (`wiki.example.com` framing `viewer.example.com`) frames
  the viewer with the user's real data. To skip the question, serve the
  viewer same-origin, or list the host under Settings → External → API
  security. A top-level window nobody opened ignores the parameter. `*` is
  never accepted from the URL, in a frame or a window; only the settings list
  can hold it. Responses are posted back with the sender's
  origin as `targetOrigin`. The one exception is a sandboxed sender whose
  origin is the literal `null` (an `<iframe sandbox>` without
  `allow-same-origin`): `*` is the only way to reach it, and only its own
  replies and events go that way.
- **postMessage is the ONLY channel.** Cross-origin frames can never touch
  the app's DOM, globals, or storage — the browser isolates them. The attack
  surface is exactly the validated command list below; there is no eval, no
  HTML injection path, and payload strings are only ever used as data.
- **Payloads are JSON** except file bytes, which ride as `ArrayBuffer`
  transferables (zero-copy).
- **No trust in payloads.** Every payload is validated; malformed input →
  error response, never a crash.

## Envelope

Host → app:

```js
iframe.contentWindow.postMessage({
  tredespace: 1,
  id: 'req-42',            // host-chosen correlation id (string)
  type: 'selection.set',   // command name, see catalog
  payload: { ... },
}, 'https://viewer.example.com');
```

App → host (exactly one per request):

```js
// success
{ tredespace: 1, id: 'req-42', type: 'selection.set:result', ok: true,
  payload: { matched: 12, missed: ['/SITE/UNKNOWN'] } }
// failure
{ tredespace: 1, id: 'req-42', type: 'selection.set:result', ok: false,
  error: { code: 'bad-payload', message: 'fullnames must be a string[]' } }
```

Error codes: `bad-payload`, `not-ready`, `busy` (the import lock is held, so
the command never ran — a retry is sensible), `not-found`, `download` (a URL
the command was told to fetch failed), `sql` (SQLite rejected the statement —
bad SQL, no such table), `internal` (an unexpected viewer-side failure) and
`unknown-command` (no such command in this viewer — `app.info` lists the ones
it has; the SDK's `supports()` answers from it), and `cancelled` (the caller
gave up — see Ordering and cancellation).

## Ordering and cancellation

**Commands from ONE client run in the order they arrived.** Fire
`selection.set` and then `view.screenshot` without awaiting the first, and the
screenshot still shows the selection. Different clients stay concurrent — the
queue is per sending window.

A long command therefore holds up that client's later ones. Pass
`parallel: true` in the payload to skip the queue for a single command — the
escape hatch for a read you want answered *while* an import or a query runs:

```js
{ tredespace: 1, id: 'ping-1', type: 'app.info', payload: { parallel: true } }
```

`ui.loading.show` and `ui.loading.hide` never queue — with or without
`parallel`. A host drives the overlay from the progress callback of the very
command that would be holding the queue, so queueing them would put the
"working…" message on screen only once the work had finished.

**Cancellation.** An id-less note tells the viewer to stop a command that is
still running. It gets no reply of its own; the command it names answers
`cancelled` instead of a result:

```js
// host → app, id: null — `id` in the payload is the COMMAND's id
{ tredespace: 1, id: null, type: 'command.cancel', payload: { id: 'req-42' } }
```

Only the window that issued the command can cancel it, and a client that says
`client.bye` (or unloads) cancels everything it started. What actually stops
depends on the command: the URL imports (`assets.importUrl`, `sql.importUrl`)
abort their downloads and start no more files, `viewpoints.setUrl` aborts its
fetch, and anything already inside a synchronous wasm call or the SQLite
worker runs to completion but answers `cancelled` — the point being that the
caller is no longer waiting on it.

The SDK does this for you: pass a `signal` to `assetsImportUrl`,
`sqlImportUrl` or `sqlExecute`, and note that **a timeout now cancels too** —
it used to drop the pending entry locally while the viewer kept downloading.

## Handshake

The app announces readiness as soon as the API is up at startup — it does not
wait for the renderer (which boots in parallel, see `gpu` below) or for the
asset index (read on the first `assets.*` / `stores.*` command):

```js
// app → host, unsolicited, id: null
{ tredespace: 1, id: null, type: 'app.ready', ok: true,
  payload: { version: '0.26.1', api: 1,
             commands: ['app.info', 'assets.import', /* … every command */],
             events: ['app.ready', 'tree.select', /* … every event */],
             gpu: 'booting' } }
```

`commands` and `events` are what THIS viewer has, so a host can feature-detect
across viewer versions (SDK: `client.supports('sql.execute')`); an unknown
command answers `unknown-command`. `gpu` is the viewport's state as far as
the API knows — the renderer boots in parallel with the API, so `app.ready`
usually says `booting`; `app.info` returns the same payload on demand with
the current value, and `app.error` reports a failure (see Events).

Hosts should queue commands until `app.ready` (commands before it get
`{ code: 'not-ready' }`). The SDK does this itself: a command sent early
waits for `app.ready` (up to its own timeout; `waitForReady: false` posts at
once). `ready()` takes `{ timeoutMs }` and REJECTS — a `TredespaceClientError`
with code `timeout` — when no `app.ready` arrives in time, which is what a
missing viewer or an origin that is not on the allowlist looks like from the
host (the viewer never reports a rejected origin). It also rejects (code
`transport`) when the client is disposed or its target window closes first.

The app also says goodbye. On `pagehide` — a reload, a navigation, its tab
closing, or the page going into the back-forward cache — it posts `app.bye`
to every connected window (parent, opener, panels, opened tabs), and when it
comes back out of the back-forward cache it announces `app.ready` again (a
reload announces it through the normal boot). Opt-in on the SDK side
(`onAppBye`): before the handler runs, in-flight requests are settled with a
`transport` error and `ready()` is armed again, so `await client.ready()`
waits for the next `app.ready`. It is not `client.closed` — a reloaded
iframe comes back on the same client. Every `app.ready` is also raised to
`on('app.ready')` / `onAppReady`, the place to re-subscribe to the custom
bus (client ids are per viewer lifetime), re-set instance data and re-register
host apps.

```js
// app → host, unsolicited, id: null
{ tredespace: 1, id: null, type: 'app.bye', ok: true, payload: { reason: 'unload' } }
```

**Client notes.** The SDK also posts two `id: null` messages of its own:
`client.hello` on construction (and again when a page returns from the
back-forward cache) and `client.bye` on `dispose()` and on `pagehide`. The
app answers hello with `app.ready` once it is ready — so a page that arrives
AFTER boot (an External-app panel or dialog, a tab the viewer opened) resolves
`ready()` without pinging a command. On bye it cancels that client's
in-flight commands and forgets the client. A relaying opener
("Windows you open") answers hello the same way and tracks bye.

## Command catalog (v1)

> Each `### command` heading below MUST carry a fenced ` ```js ` block with a
> `payload:` / `response:` example — the `/docs/` reference is generated from
> these (and the SDK's JSDoc), and `vite build` fails if a command is missing
> one. A heading may list sibling commands (`a.set / a.add`); they share the
> example. See CLAUDE.md → "postMessage API".

### app.info
The `app.ready` payload on demand: the viewer version, the protocol number,
every command and event this viewer has, and the CURRENT GPU state
(`booting` / `ok` / `failed` — `app.ready` itself usually says `booting`).
For a page that connects late, or wants to know whether the viewport boot
went through. SDK: `appInfo()`; `supports(name)` answers from the lists
without a round trip.

```js
payload:  {}
response: { version: '0.26.1', api: 1,
            commands: ['app.info', 'assets.import', '…'],
            events: ['app.ready', 'tree.select', '…'],
            gpu: 'ok' }
```

### events.subscribe
Which unsolicited events the viewer should post THIS client (see "Events").
Adds to the client's subscription: the first call turns "everything" into
"exactly these" (`[]` keeps only the `app.*` lifecycle events, which always
arrive); later calls add, never replace, so a relayed window's list unions
into its relaying client's. Unknown names come back in `unknown`, not as an
error. The SDK calls this itself — on every `app.ready` with every type it
has an `on()` handler for, and again the first time a new type is
subscribed — so hosts using the SDK never need it; a hand-rolled host that
never calls it keeps receiving everything, as before.

```js
payload:  { events: ['tree.select', 'sql.execute:progress', 'nope'] }
response: { events: ['sql.execute:progress', 'tree.select'], unknown: ['nope'] }
```

### selection.set
Replace the selection by fullnames (reveals the first hit in the tree —
same as the internal `selectByFullnames`). `append: true` ADDS to the current
selection instead of replacing it, so a host can build a selection up over
several calls (each call still reveals its own first hit).

A fullname resolves in EVERY loaded model that carries it, so the same
structure loaded from two stores selects both copies — the same rule the colour
commands and label anchors follow. `matched` therefore counts the ENTRIES
selected and can exceed the number of names sent; `missed` lists only the names
that resolved nowhere. Name a deeper, unique path when you want one copy.

```js
payload:  { fullnames: ['/TP400-PIPE-01', '/TP400-PIPE-02'], append: false }
response: { matched: 2, missed: [] }
// the same two names with that structure loaded twice:
response: { matched: 4, missed: [] }
```

### selection.setList
Select a LARGE fullname list. The list rides in the message's `bytes`
side-channel as UTF-8 text — one `fullname` per line — and is packed straight
into the model DB: no JSON array, no string per row on either side, and the
buffer is transferred rather than cloned. Build it with the SDK's
`encodeNameList()`. `append` behaves as in `selection.set`, and so does
multi-model resolution: `matched` counts entries (a name carried by two loaded
models contributes two) while `missed` counts names that resolved nowhere, so
`matched + missed` need not equal `names`. Use this over `selection.set` from a
few thousand names up.

```js
payload:  { append: false }        // + bytes: ArrayBuffer of "/PIPE-01\n/PIPE-02\n…"
response: { names: 240000, matched: 239812, missed: 188 }
```

### selection.clear
```js
payload:  {}
response: {}
```

### selection.get
`count` is the number of selected items (children included); `fullnames` are
the selection ROOTS — what was clicked or set, each standing for its subtree.
Roots are empty after an invert, a viewport rectangle select or a SQL
selection (nothing was "clicked"), so pass `items: true` to get every selected
**node** instead: each hierarchy entry whose items are all selected — the
leaves with geometry AND the grouping entries above them (assembly, frame
and template rows that own no mesh of their own), i.e. every row the tree
highlights. Why nodes and not just leaves: the *real* tag is often carried by
a parent or folder row (an assembly, an equipment group), and which level that
is varies per model — so a host resolving "what is selected" needs every
level and decides itself. `skip` drops names that START WITH any given prefix
(case-insensitive, trailing `*` accepted) so structure-only rows (frames,
brackets, templates) can be left out. Capped at `maxItems` (default 10 000); `itemCount` is the true total
after skipping and `truncated` says the cap hit.

`parents: true` adds every **ancestor** of the selection: the rows above each
selected node up to the model root, partially and fully selected alike, and
then the model's import folders as the tree shows them — one cumulative path
per folder level in the `folder` form (`'plant'`, `'plant/area-1'`; no
leading slash, unlike entry fullnames) — each once (collected in a set — a
hundred selected pipes under one line yield that line once, models in the
same folder yield it once). It is independent of `items` and works for
root-less selections too; a fully selected assembly is both an item and a
parent of its children, so the two lists may overlap. `skip` applies; there
is no cap.

```js
payload:  {}
response: { count: 3, fullnames: ['/TP400-BEAM-01'] }            // selection roots

payload:  { items: true, skip: ['FRAME', 'BRACKET*', 'TEMPLATE'], maxItems: 50000 }
response: { count: 3, fullnames: ['/TP400-BEAM-01'],
            items: ['/TP400-BEAM-01', '/TP400-PLATE-01', '/TP400-PLATE-02'],
            itemCount: 3 }                                          // truncated: true when capped

payload:  { parents: true }
response: { count: 3, fullnames: ['/SITE/AREA-1/LINE-01/PIPE-01'],
            parents: ['/SITE/AREA-1/LINE-01', '/SITE/AREA-1', '/SITE',   // each once, root-less selections too
                      'plant', 'plant/area-1'] }                          // the model's import folders, cumulative
```

### labels.set / labels.add
Replace / append scene labels. Two anchor forms: a world-space point, or a
`fullname` (anchored to the item's bounds center — the tag-import path).
Leaving `text` out labels the item by its own fullname, exactly as the panel's
tag import does; `stripSlash` then drops the model's leading `/` from what is
SHOWN (the label still links to the full name, so selection and colouring
match) and defaults to the panel's "Label text without leading /" toggle. A
`text` you send is used verbatim. With
`snap: true` a `fullname` whose subtree center falls in empty air (a bent pipe
run, an L-shaped assembly) anchors on the nearest child item's center instead;
omitted, it follows the Labels panel's "Snap to item" toggle.

Every style field is per label and falls back to the panel's current style
when omitted: `bg` and `textColor` (`'#rrggbb'` or a CSS colour name),
`opacity` (0-1), and `leaderColor` for the label's leader line and border.
`offset` is the world-space displacement of the label box from its anchor, in
metres `[x, y, z]` — the same value dragging a label produces, so the label
stays put on the model whatever the view; non-zero is what draws the leader
line. An older screen-px `[dx, dy]` (two numbers) is accepted but puts the
label on its anchor (`[0, 0, 0]`) — move it again.

`sphere` draws a sphere IN the scene at the anchor — depth tested against the
model, so the point reads at its true depth: `{ size, color, solid, opacity }`
(radius in m, `#rrggbb`; `solid: true` fills it, shaded, at `opacity` 0..1
where 1 is opaque — default a wireframe), `true` for the Labels panel's
current marker, or omitted for the panel style (usually none).

```js
payload: { labels: [
  { text: 'Check **this** flange', fullname: '/TP400-PIPE-01', snap: true,
    bg: '#fff3c4', textColor: '#14161a', opacity: 0.9,
    offset: [0.8, 0, 0.6], leaderColor: '#c026d3' },   // 0.8 m along x, 0.6 m along z: leader line drawn
  { text: 'Hand note', anchor: [12.5, 3.2, 8.0], sphere: { size: 0.2, color: '#ff8800', solid: true, opacity: 0.6 } },
] }
response: { added: 2, missed: [] }   // missed = unresolvable fullnames
```

### labels.get
Every scene label as the Labels panel holds it: the `labels.set` fields plus
`id`, the style, the offset the user dragged it to (world `[x, y, z]` in
metres; a leader line is drawn when non-zero), the sphere marker and the per-label mute — so a host
can store labels and later restore (`labels.set`) or diff them. `leaderColor`
is null while the label follows the panel's leader colour; when the user changes
the panel's leader colour, such labels keep the old one as their own (only the
selected labels and new ones take the new colour), so it is then reported.

```js
payload:  {}
response: { labels: [
  { id: 3, text: 'Hand note', fullname: null, anchor: [12.5, 3.2, 8.0], offset: [0, 0, 0],
    bg: '#ffffff', opacity: 1, textColor: '#14161a', leaderColor: null,
    sphere: { size: 0.2, color: '#ff8800', solid: true, opacity: 0.6 }, muted: false } ] }
```

### labels.clear
```js
payload:  {}
response: {}
```

### measurements.set / measurements.add
Replace / append measurements (world-space points; same shapes as the
measurements JSON export). `label` is the name drawn above the value — it may
hold newlines and `**bold**` spans. `sphere` draws a depth-tested sphere at
every point of the measurement (`{ size, color, solid, opacity }` — radius in
m, `#rrggbb`, `solid: true` for a shaded fill at `opacity` 0..1 instead of a
wireframe — or `true` for the Measurements panel's Config default), so the
points read at their true depth.

```js
payload: { measurements: [
  { kind: 'line', points: [{ pos: [0,0,0] }, { pos: [0,0,2.5] }],
    label: '**Riser**\nfield check', sphere: { size: 0.1, color: '#ff8800' } },
] }
response: { added: 1 }
```

### measurements.clear
```js
payload:  {}
response: {}
```

### colorRules.add / colorRules.set
Append to / replace the Set Color editor's rules (same shape as the rules
JSON file). `colorRules.set` takes `replaceRules` (default `true`): `false`
appends instead, exactly like `colorRules.add`. An append onto the panel's
untouched starter rule drops that blank placeholder. `run: true` also runs
them immediately. The top-level `mode` is `reset` (clear existing overrides
first), `append` (layer on top), `hide` (hide everything — the rules unhide
and colour only what they match) or `keep` (leave the run mode the panel
already has; a fresh panel's is `reset`). `colorRules.set` defaults to
`reset`, `colorRules.add` to `keep` — so `{ replaceRules: false, mode:
'keep' }` adds rules without disturbing a user's own set-up.
A filter's `op` is `append` (add its matches to the rule's result), `remove`
(subtract them from the rows above) or `keep` (keep only what the rows above
in the same rule found that this row matches too — an `append` on a folder
name followed by a `keep` `contains` HVAC colours just the HVAC under that
folder). The running set is per rule: a `keep` never looks at other rules.
Filter `mode` is one of
`contains`, `single` (equals; `*` wildcard at start/end), `starts`, `ends`,
`wildcard` (equals with `*` wildcards anywhere, e.g. `/85*pump*01`) or
`multi` (one name per line, each matched exactly) — all case-insensitive.
A filter's optional `level` (1-9) applies the filter to the NAMES at that
hierarchy level (tree-panel counting, import folders included) — each match
includes its whole subtree. Level 1 tests the import-folder name, so a hit
takes everything under the folder; the models' root entries sit at
folderDepth+1. Omitted/0 = match at any level, the import-folder names
included (a folder hit takes everything under it).
A rule's optional `store` scopes it to the models loaded from that store
(a known store name, see `assets.stores`; omitted/'' = every store) — keeps a
rule set safe when two stores hold same-named models. An unknown name is
rejected with `not-found` rather than silently matching nothing.
A rule's `color` is `'#rrggbb'` or one of the CSS colour names
`colors.names` lists (a name is stored as its hex, so the panel's picker shows
it); `null` or `'default'` = the original colour, and anything else is
rejected with `bad-payload`.
A `multi` line may carry its own colour after a TAB/space/comma —
`name<TAB>#ff0000:50` (colour[:opacity 0-100], `default` = original colour) —
which is how a per-row colour list is fed in.

An `opacity` of **0 hides** rather than writing a 0 % override: it sets the
same hidden flag the tree's hide does, and leaves whatever opacity override
the items already carry untouched. That is true wherever an opacity can be
set — a rule, a `color:opacity` suffix, a `sql.color` base coat, the viewer's
own Set Opacity — so `0` means the one thing everywhere.

Because a rule run REPLACES the previous one, the reverse holds here and in
`sql.color`: a rule matching an item at any opacity **but** 0 also unhides it,
so moving a rule off 0 brings its items back on the next run. (A fully opaque
rule sends no `opacity` at all, and that unhides too.) Two things follow. A
base coat over the whole model — `default-white`, `default-transparent`, or
`custom-color` with `base: 'white'`/`'transparent'` — matches everything at a
non-zero opacity, so such a run clears hand-made hides along with the rest of
the previous state; `default-hidden` is unaffected, since it hides first and
unhides only its hits. And under `mode: 'hide'`, which unhides what the rules
match, a rule asking for opacity 0 still hides its own matches: the explicit 0
wins.

```js
payload: { mode: 'append', run: true, replaceRules: true, // false = add to the rules already there
  rules: [
  { comment: 'inspection', enabled: true, color: '#ff8800', opacity: 1, store: 'main',
    filters: [{ op: 'append', mode: 'contains', value: 'PIPE', comment: '', level: 3 }] },
  { comment: 'per-row colours', color: null,
    filters: [{ op: 'append', mode: 'multi', value: '/TP400-PIPE-01\tred\n/TP400-PIPE-02\t#00ff00:50' }] },
] }
response: { rules: 3, ran: true, matches: [192308, 2] }
```

### colorRules.apply
Run a rule set DIRECTLY — same payload shape as `colorRules.set` (rules,
`mode` defaulting to `reset`, `store`/`level`/`multi` all honoured), but the
Set Color panel's own rules and mode are NOT touched: nothing appears in the
GUI and nothing needs cleaning up afterwards. This is the form external
tooling should use to drive colours — the user's own rule set in the panel
stays exactly as they left it (`colorRules.set` is for hosts that want the
rules visible and editable in the panel). Disabled rules are skipped;
`matches` are the per-enabled-rule item counts. The paint itself is the same
one step on the undo stack a panel Run makes.

```js
payload: { mode: 'reset', rules: [
  { color: '#ff8800', filters: [{ op: 'append', mode: 'contains', value: 'PIPE' }] },
] }
response: { ran: true, matches: [192308] }
```

### colorRules.applyList
Colour a fullname list the HOST computed, without it becoming JSON. Same
`bytes` transport as `selection.setList`, and the same line grammar the Set
Color panel's Multi paste accepts: `fullname`, or
`fullname<TAB>color[:opacity]` (`yellow`, `#ff0000:50`, `default` = restore the
mesh colour). Names without a colour get yellow.

`mode` is the same tagged object `sql.color` takes (see its table) — the
`default-*` base coats, `custom-color` with your own highlight colour and base
(`base: 'none'` paints over the model as it is), or `custom-set` with a Set
Color config you keep host-side. Names carrying no colour of their own get the
mode's colour, yellow by default.

```js
payload:  { mode: { type: 'custom-color', color: 'orange', base: 'transparent', baseOpacity: 0.1 } }
          // + bytes: ArrayBuffer of "/PIPE-01\tyellow\n/PIPE-02\t#ff0000:50\n…"
response: { mode: 'custom-color', names: 240000 }
```

### colors.names
Every colour NAME the viewer accepts wherever a colour token is read — a
query's `fullname_color`, a rule's `color`, a Multi rule row, a `mode`'s
`color` — as
`{ name: '#rrggbb' }` (the CSS/SVG set, ~147 entries). Hex codes always work
too; this is the list for validating names or offering them in a host UI.

```js
payload:  {}
response: { names: { aliceblue: '#f0f8ff', antiquewhite: '#faebd7', /* … */ yellowgreen: '#9acd32' } }
```

### colorRules.run / colorRules.clear
```js
payload:  {}
response: { matches: [12, 90] }   // run; clear responds {}
```

### settings.get
Read-only snapshot of the viewer settings (the persisted `viewerState`
shape) and Settings → Navigation (`NavigationSettings`, the shape
`settings.navigation.set` takes), plus app info.

```js
payload:  {}
response: { version: '0.0.10', viewer: { sketch: false, geoEdges: true, ... },
            navigation: { mode: 'fly', flySpeed: 6, ..., dollyToCursor: false, ... } }
```

### settings.rendering.set
Set Settings → Rendering — any subset of its keys (antialiasing, culling,
picking, the VRAM budget, background & selection, outline, transparency,
dark colours, debug; the full list is `RenderingSettings` in the SDK). The
rules are shared by every `settings.<tab>.set`:

- **Strict.** An unknown key, a wrong type, an enum value outside its list or
  a colour that is not `#rrggbb` / a CSS colour name is a `bad-payload`
  error and nothing is applied — a typo in a company default must not
  silently no-op. Numbers are not range-clamped (the same trust the settings
  file loader extends).
- **Persisted** exactly like an edit in the Settings panel (localStorage +
  cross-tab sync). Roll out company defaults once, after `app.ready`, not on
  every load — re-sending overwrites the user's own tweaks each time.
- `reset: true` returns the whole tab to defaults BEFORE the rest of the
  payload applies, so `{ reset: true }` alone is the tab's reset button.
- An empty payload changes nothing and reads. The response is always the
  tab's values after the change.

```js
payload:  { fastAA: true, aaSamples: 16, vramBudgetOn: true, maxVramMb: 2048, bgColor: '#202020' }
response: { fastAA: true, aaSamples: 16, msaa4x: true, pixelRatio: 1, ..., vramBudgetOn: true, maxVramMb: 2048, ..., bgColor: '#202020', ..., debugBuf: 0 }
```

### settings.lighting.set
Settings → Lighting: the shaded scene's ambient + headlight and sketch mode's
own pair (`LightingSettings`). Same rules as `settings.rendering.set`.

```js
payload:  { ambientIntensity: 0.4, headlightColor: '#fff4e0', reset: true }
response: { ambientColor: '#ffffff', ambientIntensity: 0.4, headlightColor: '#fff4e0', headlightIntensity: 0.65, sketchAmbientColor: '#ffffff', ... }
```

### settings.edges.set
Settings → Edges: the common switches, the flat-shaded and authored-normal
tuning, and sketch mode's edges + cube colours (`EdgesSettings`). Same
rules as `settings.rendering.set`.

```js
payload:  { geoEdges: true, itemEdges: false, edgeColor: 'black', sketchColorMode: 'fill' }
response: { geoEdges: true, itemEdges: false, edgeColor: '#000000', whiteOnDark: true, darkThr: 0.07, ..., sketchColorMode: 'fill', ..., sketchCubeHoverColor: '#9e9e9e' }
```

### settings.ao.set
Settings → Ambient Occlusion (`AoSettings`; `aoMode` 0 off, 1 while moving
too, 2 at rest only). Same rules as `settings.rendering.set`.

```js
payload:  { aoMode: 2, aoStrength: 0.25 }
response: { aoMode: 2, aoRadius: 0.8, aoStrength: 0.25, aoSlices: 6, aoSamples: 6 }
```

### settings.navigation.set
Settings → Navigation (`NavigationSettings`): the camera mode, fly / walk
speeds (m/s, with the faster speeds used while Shift is held), the mouse and
arrow-key sensitivities, the mouse options (`dollyToCursor`,
`orbitAroundCursor`, each with its own Shift-only switch `dollyNeedsShift` /
`orbitNeedsShift`, `pivotMarker`, and the wheel's
`wheelMinStep` in metres and `wheelMaxIn` / `wheelMaxOut` in m/s) and the
SpaceMouse tuning, plus Settings → Camera's field of view: `fovDeg` in
degrees on `fovAxis`, `'vertical'` (default, 55°) or `'horizontal'` — a
horizontal FOV keeps that angle whatever the viewport's shape, which is how
lens datasheets give it; the app clamps `fovDeg` to 1..170. `mode` is
`'orbit'`, `'fly'` (default) or `'walk'`; the user can switch it at any time (TAB, the movement keys, the wheel), so it is
where they start, not a lock. Same rules as `settings.rendering.set`, and
`settings.get` returns the same values under `navigation`.

```js
payload:  { flySpeed: 3, flyShift: 10, dollyToCursor: true, orbitAroundCursor: true, orbitNeedsShift: true }
response: { mode: 'fly', flySpeed: 3, flyShift: 10, walkSpeed: 4, ..., dollyToCursor: true, orbitAroundCursor: true,
            dollyNeedsShift: false, orbitNeedsShift: true, pivotMarker: false, wheelMinStep: 0.2, wheelMaxIn: 150, wheelMaxOut: 100, ... }
```

### settings.gizmo.set
Settings → Gizmo: the navigation gizmo, the view cube's colours and/or the
face names.

- **The gizmo.** `gizmoStyle` is `'balls'` (default) or `'cube'`. The user
  can switch with a right-click or long-press on the gizmo, so read it back
  (an empty payload, or `settings.get` → `viewer.gizmoStyle`) to see whether
  they changed the default.
- **`gizmoBallClick`** is `'viewFrom'` (default, as the cube) or
  `'lookToward'`.
- **`gizmoSnapDots`** is `'iso'` (12 dots, default) or `'all'` (20).
- **`topViewHeading`** is `'keep'` (default), `'model'` (+Y up) or `'north'`
  (true north up).
- **`northAngle`** is true north in degrees clockwise from the model's +Y
  (its back side) seen from above, wrapped to −180..180. The default 0 is
  plant north: RVM models keep their axes, so their north is +Y, the back
  side. A host can set it per project.
- **`gizmoNorthMarker`** shows true north on the cube: a round N chip with
  a small triangle pointing at north, in the cube's own colours. The
  default is `false`, so turn it on per project where north means
  something. The axis balls never show north.
- **`gizmoBallsBgColor` / `gizmoBallsBgOpacity`** set the see-through sphere
  behind the axis balls: a `'#rrggbb'` colour (default `'#ffffff'`) and an
  opacity in percent, 0–100 (default 15; 0 hides it).
- **`editGizmoSize`** sizes the editing handles (the transform gizmo, the clip
  box and shapes, the clip planes' tool) in percent, 50–300 (default 100);
  they keep that size on screen at every zoom.
- **`editGizmoGuideColor`** is the `'#rrggbb'` colour (default `'#9ca3af'`)
  of the dashed guide line an editing arrow or square shows while hovered or
  dragged — the line it moves along.
- **Face names.** `labels` takes any subset of the six faces (`front back
  left right top bottom`); an empty name restores that face's default, and
  names are cut to 5 characters. The axis balls show their first letters.
- **`reset: true`** resets the gizmo, colours AND names.

Same rules otherwise.

```js
payload:  { gizmoStyle: 'cube', northAngle: 30, gizmoNorthMarker: true, labels: { front: 'S', back: 'N', top: 'UP' } }
response: { gizmoStyle: 'cube', gizmoBallClick: 'viewFrom', gizmoSnapDots: 'iso', topViewHeading: 'keep',
            northAngle: 30, gizmoNorthMarker: true, gizmoBallsBgColor: '#ffffff', gizmoBallsBgOpacity: 15,
            cubeFaceColor: '#2f3641', cubeLineColor: '#4d5665', cubeTextColor: '#c9cfd8', cubeHoverColor: '#4a6d9c',
            editGizmoSize: 100, editGizmoGuideColor: '#9ca3af',
            labels: { front: 'S', back: 'N', left: 'LEFT', right: 'RIGHT', top: 'UP', bottom: 'BOT' } }
```

### gpu.info.get
What the viewer is rendering on, for tracking and for choosing performance
settings. WebGPU cannot list GPUs: the app asks the browser for a
high-performance, a low-power and a software-fallback adapter and reports
what each resolves to — `hasMultipleGpus` is true when the first two differ
(a laptop with an integrated + a discrete GPU). `active` is the adapter the
device was created on. Chrome fills in `device`/`description` only with
"WebGPU Developer Features" on; vendor + architecture are always there and
tell GPUs apart. On Linux, Chrome usually exposes only the GPU its GPU
process runs on, so both hints resolve to the same adapter even on dual-GPU
machines. `deviceMemoryGb` is system RAM as the browser reports it (capped
at 8), not VRAM — WebGPU has no VRAM size, so the viewer offers no budget
suggestion; the Max VRAM ceiling is the user's call (Settings → Rendering).
`not-ready` before the renderer has a device.

```js
payload:  {}
response: { active: { vendor: 'nvidia', architecture: 'ampere', device: '0x2484', description: 'NVIDIA GeForce RTX 3070', isFallback: false },
            adapters: { 'high-performance': { vendor: 'nvidia', ... }, 'low-power': { vendor: 'intel', architecture: 'gen-12lp', ... }, fallback: { vendor: 'google', description: 'SwiftShader', isFallback: true, ... } },
            hasMultipleGpus: true,
            features: { multiDrawIndirect: true, timestampQuery: true }, cullMode: 'mdi',
            limits: { maxBufferSize: 4294967296, maxStorageBufferBindingSize: 4294967292 },
            deviceMemoryGb: 8, isMobile: false }
```

### view.sketch
Toggle sketch mode (white background + edge lines — the Home ribbon toggle),
or set it explicitly with `on`. Omit `on` to flip the current state.

```js
payload:  {}            // toggle   — or { on: true } / { on: false } to set
response: { sketch: true }
```

### view.screenshot
Capture the viewport as a PNG — the converged frame (edges, AA, AO, view cube)
plus the label and measurement overlays, exactly as shown. The viewer waits for
TAA/AO to finish accumulating before grabbing the pixels, so a busy scene may
take a moment.

By default the PNG comes back as raw `bytes` — an `ArrayBuffer` **transferred**
to the host, so nothing is copied and nothing is base64-encoded (which inflated
a 4K shot by a third and built a multi-megabyte string on both sides). Wrap it
yourself for display: `URL.createObjectURL(new Blob([bytes], { type: mime }))`.
Pass `dataUrl: true` to get the old `data:image/png;base64,…` string instead,
for a host that wants to drop it straight into an `<img>` src.

```js
payload:  {}
response: { bytes: ArrayBuffer, mime: 'image/png', width: 1920, height: 1080 }

payload:  { dataUrl: true }
response: { dataUrl: 'data:image/png;base64,iVBORw0KGgoAAA…', mime: 'image/png',
            width: 1920, height: 1080 }
```

### assets.list
What is in the asset manager. `store` (optional, must be a known name) lists
just that store; omit it to list every store's assets. Each asset carries its
`store`.

```js
payload:  { store: 'main' }   // or {} for all stores
response: { assets: [
  { id: 'mdl8f2-k3j9x', store: 'main', name: '/TP400', folder: 'Model1.rvm/TP400',
    fileName: '_TP400-PIPE.glb', md5: '9e107d9d372bb6826bd81d3542a419d6',
    size: 812345, kind: 'merged', hasNormals: false, edges: true, loaded: true },
] }
```

`md5` is the MD5 of the bytes the viewer cooked or stored: a GLB's own bytes,
or the `.tdp` itself — for a `.tdp` import and for every converter import
(RVM / IFC / STEP / NWD cook straight to `.tdp`). A host can compare it against
its own to decide whether a re-import is needed.

`kind: 'points'` marks a laser scan (a point cloud imported in the app's
Import Manager). `assets.load`, `assets.unload`, `assets.setLoaded` and
`assets.remove` take its id like a model's and `loaded` says whether it is in
the scene; it has no items or SQL data, and there is no import command for
scans yet.

### assets.import
Send a file to be converted/cooked into the asset manager. Bytes ride as a
transferable; `format` picks the pipeline; `store` (optional, default 'main',
must be a known name) is the destination store. `replace: true` deletes any
PRIOR asset sharing the new one's store + folder + name — done AFTER the
import succeeds, so a failed import never removes anything. Responds when the
import (which may be long — RVM/IFC conversion) finishes. Only one import runs
at a time (`busy` error otherwise, same as the UI's import lock).

`meta` (any JSON object) is stored with every asset the import produces and
comes back verbatim from `assets.list` — the viewer never interprets it. Use it
for host bookkeeping the viewer has no concept of, e.g. the md5 of the
COMPRESSED artifact you actually serve. A converter that yields several assets
from one file tags them all. It works the same on `assets.importUrl` (per
file), `sql.import` and `sql.importUrl` (per file).

`format: 'tdp'` is an already-cooked TreDeSpace file (a viewer export, or a
server-hosted model): it is stored as-is — no conversion — and the viewer
rebuilds its coarse (VRAM-budget) variant from the same bytes during the
import. The recorded `md5` is the hash of the `.tdp` bytes themselves, so a
host syncing hosted `.tdp` files can compare manifest hashes directly against
`assets.list`.

`bytes` is the file's `ArrayBuffer` (transferred, so unusable in the host after)
or a `Blob`/`File` (passed by reference); the SDK lists it as a transferable and
chunk-streams Blobs ≥ 500 MB for you.

```js
payload:  { fileName: 'pump.glb', folder: 'external', store: 'project-x',
            replace: true,                // drop a prior same store/folder/name asset
            format: 'glb-standard',        // 'glb-merged' | 'glb-standard' | 'rvm' | 'ifc' | 'step' | 'tdp'
            bytes,                         // ArrayBuffer | Blob (rides as a transferable)
            options: { normals: true, edges: true },   // per-format options
            meta: { zipMd5: 'a1b2…', rev: 42 } }       // yours, returned by assets.list
response: { entries: [{ id: '...', store: 'project-x', name: 'pump', md5: '…',
                        size: 40213, kind: 'standard', hasNormals: true }],
            replaced: 1 }                  // # of prior assets removed by replace
```

### assets.importUrl
Batch-import files the **viewer downloads by URL** — nothing rides postMessage,
so a host can queue many/large models without shipping their bytes across the
frame. Each file names its own `format` (required — a `.glb` URL is ambiguous
between merged and standard, so nothing is inferred on the wire). `store`
(default 'main', must be known) and `replace` apply to every file.

The whole batch takes the app's import lock ONCE. `concurrent` (default 3,
clamped 1..8 and never above the viewer's worker cap — one fewer than the
client's logical cores, at most 10) files are then processed at a time
**end-to-end**: for
`glb-merged` / `glb-standard` / `tdp` each slot downloads AND cooks on a
cooker-pool worker, so downloads and conversions overlap and a slow download
never stalls a cook that is ready to run. The `rvm` / `ifc` / `step`
converters are multi-phase and stage through shared temp dirs, so they run one
after another inside the same batch.

`progress: true` (the SDK sets it whenever you pass `onProgress`) puts the
viewer in QUIET mode: it drives **no import dialogs at all**, leaving the
progress UI entirely to the host. Without it the viewer shows its usual import
overlay.

URLs are fetched under the **viewer** origin's CORS, not the host's. One
`results` entry per input file, in order; a download or convert failure is
recorded on that entry and never aborts the batch (`imported` + `failed` =
files).

While it runs the viewer posts unsolicited `assets.importUrl:progress` events —
`{ batchId, completed, total, index, url, phase, loaded?, totalBytes? }`.
`index` is the file's position in the `files` array (files run in parallel, so
ticks for several indexes interleave — key your UI on `index`, not on arrival
order). `phase` is one of `download` (repeats as bytes arrive, carrying
`loaded` and — when the server sent a content-length — `totalBytes`),
`convert` (the cook started), `done` or `error`. `batchId` is echoed so a host
can correlate them (the SDK's `onProgress` does this for you).

```js
payload:  { files: [
              { url: 'https://cdn.example.com/pump.rvm', format: 'rvm', folder: 'plant' },
              { url: 'https://cdn.example.com/frame.ifc', format: 'ifc' },
              { url: 'https://cdn.example.com/valve.glb', format: 'glb-standard',
                options: { normals: true, edges: true } },
              { url: 'https://cdn.example.com/site.tdp', format: 'tdp' } ],  // pre-cooked, stored as-is
            concurrent: 3, store: 'project-x', replace: true, progress: true }
response: { imported: 3, failed: 1, results: [
              { url: 'https://cdn.example.com/pump.rvm', ok: true, replaced: 0,
                entries: [{ id: '...', store: 'project-x', name: 'pump', kind: 'merged' }] },
              { url: 'https://cdn.example.com/frame.ifc', ok: true, replaced: 1,
                entries: [{ id: '...', store: 'project-x', name: 'frame', kind: 'merged' }] },
              { url: 'https://cdn.example.com/valve.glb', ok: false,
                error: 'download failed: HTTP 404 Not Found' },
              { url: 'https://cdn.example.com/site.tdp', ok: true, replaced: 0,
                entries: [{ id: '...', store: 'project-x', name: 'site', kind: 'merged' }] } ] }

// progress events while it runs
{ tredespace: 1, id: null, type: 'assets.importUrl:progress',
  payload: { batchId: 'ts-x1-batch-1', completed: 1, total: 4, index: 2,
             url: 'https://cdn.example.com/valve.glb', phase: 'download',
             loaded: 8388608, totalBytes: 41943040 } }
```

### assets.uploadBegin / assets.uploadChunk / assets.uploadAbort / assets.uploadFinish
The chunked-upload wire protocol behind large `assets.import` calls. Hosts
normally never send these directly — the SDK's `assetsImport` switches to them
automatically for a `Blob`/`File` ≥ 500 MB (streamed in 64 MB chunks so a
multi-GB file imports without one huge buffer) — but they are ordinary
commands, documented here so a non-SDK host can implement the same flow.
`uploadBegin` acquires the cross-tab import lock (held for the whole
begin..finish window — `busy` error if another import runs), stages an OPFS
temp file and returns the `uploadId`; each `uploadChunk` appends its bytes
(the transferable) sequentially — its optional `offset` must equal the bytes
staged so far, or the chunk is rejected with `bad-payload` (a lost or
reordered chunk surfaces here, not as a corrupt cook); `uploadFinish` takes the same fields as
`assets.import` (minus `bytes`) and responds like `assets.import` when the
cook completes. `uploadAbort` discards a partial upload and releases the lock
(best-effort cleanup).

A session belongs to the window that began it: `uploadChunk`, `uploadFinish`
and `uploadAbort` from any other window answer `not-found`, the same as a
guessed id. The viewer also abandons a session on its own — the lock is
released, the staging file deleted and every later call answers `not-found` —
when the owning window says `client.bye` or is found closed, or after
**2 minutes without a chunk**, so a host that dies mid-upload never leaves
the import lock (and with it every other tab's imports) stuck. A host feeding
chunks from a slow source must keep them coming within that window; the SDK
reads them from a local Blob and never comes close.

```js
payload:  { fileName: 'plant.rvm', size: 2147483648 }      // assets.uploadBegin
response: { uploadId: '9f4e…' }
payload:  { uploadId: '9f4e…', offset: 0, bytes }          // assets.uploadChunk (per 64 MB slice)
response: { received: 67108864 }                           // total bytes staged so far
payload:  { uploadId: '9f4e…', fileName: 'plant.rvm',      // assets.uploadFinish — assets.import
            format: 'rvm', store: 'project-x' }            //   fields, minus bytes
response: { entries: [{ id: '...', store: 'project-x', name: 'plant', kind: 'merged' }], replaced: 0 }
payload:  { uploadId: '9f4e…' }                            // assets.uploadAbort
response: {}
```

### stores.list
List the asset stores (projects). "main" always exists. Call this FIRST — the
`store` field on the asset commands below rejects an unknown name, so a host
must know the valid names before targeting one.

A store holds BOTH kinds of asset, so it is counted both ways: `modelCount`
(3D models) and `sqlCount` (SQL databases), with `count` their total. The SQL
index is re-scanned on every call — the filesystem is that index — so a
database imported by another tab shows up here.

```js
payload:  {}
response: { stores: [{ name: 'main', description: '', count: 14, modelCount: 12, sqlCount: 2 },
                     { name: 'project-x', description: 'Client X', count: 3, modelCount: 3, sqlCount: 0 }] }
```

### stores.create
Create a store (project) with an optional description; the store is shared by
model assets AND SQL databases. The `name` is sanitised (slashes → `-`,
trimmed, capped at 60 chars). Idempotent — an existing name (or the built-in
'main') is NOT an error: `created` is false and the current store is returned,
so a host can call this to ensure a store exists before importing into it.

```js
payload:  { name: 'project-x', description: 'Client X' }
response: { created: true, store: { name: 'project-x', description: 'Client X',
                                   count: 0, modelCount: 0, sqlCount: 0 } }
```

### assets.load / assets.unload
Load into / unload from the viewer by asset id. `store` (optional, must be a
known name) restricts loading to ids that belong to that store.

Unloading forgets a model's per-item state — colors, opacity, hidden items,
item-edge flags, transforms — so loading it again starts clean. Keep a look on
purpose with a state snapshot (Export panel).

The camera follows one of three rules: `fit: true` (default) frames what was
loaded, `fit: false` leaves the camera untouched, and a `camera` object (same
fields as `camera.set`) places it explicitly — replacing the fit, so the view
never frames the models and then jumps somewhere else. With a `camera` the
move happens BEFORE the models load by default (`cameraFirst: true` — the
camera is awaited, so it has ARRIVED before the first model appears);
`cameraFirst: false` moves after the load instead, e.g. to animate onto
something that just arrived. Either way the command responds after the camera
has settled.

Models load in PARALLEL (`concurrent`, default the viewer's load-pool setting,
clamped to 16 and never above the viewer's worker cap — one fewer than the
client's logical cores, at most 10) with VRAM-budget residency swaps paused for
the batch. While it
runs the viewer posts unsolicited `assets.load:progress` events —
`{ batchId, completed, total, index, id, phase }`, `phase` one of `done` /
`error` per model, `index` the model's slot in the `ids` you sent. Ticks
interleave, so key your UI on `index`. `progress: true` (the SDK sets it when
you pass `onProgress`) keeps the viewer's own loading overlay down; without it
the viewer shows the same overlay as a panel load.

```js
payload:  { ids: ['mdl8f2-k3j9x'], fit: true, store: 'project-x' }  // fit = frame the batch
response: { loaded: 1 }

payload:  { ids: ['mdl8f2-k3j9x'], camera: { position: [30, -15, 18], target: [12, 3, 1] } }
response: { loaded: 1 }                        // placed (camera first), not fitted

payload:  { ids: ['mdl8f2-k3j9x'], camera: { target: [12, 3, 1] }, cameraFirst: false }
response: { loaded: 1 }                        // load, THEN move

payload:  { ids: ['mdl8f2-k3j9x'], fit: false }   // load without moving the camera
response: { loaded: 1 }

// progress events while a batch loads (with progress: true, no viewer overlay)
{ tredespace: 1, id: null, type: 'assets.load:progress',
  payload: { batchId: 'ts-x1-load-2', completed: 2, total: 5, index: 1,
             id: 'mdl3aa-p0q2z', phase: 'done' } }
```

### assets.setLoaded
Declarative load state: after this call the loaded set is EXACTLY `ids` —
anything loaded but not listed is unloaded, anything listed but not yet loaded
is loaded, anything already right is untouched. Idempotent, so a sync can call
it every cycle with its desired set (typically the ids picked from
`assets.list`). An empty `ids` unloads everything. `store` (optional, must be
known) scopes BOTH directions — assets in other stores are never touched.
Unloads run before loads so VRAM frees first, and an unloaded model's
per-item state is forgotten (see `assets.unload`). `fit` is opt-in here (default
false — a background sync should not move the camera); when true it frames the
union of the whole desired set, not just what this call loaded. A `camera`
object (same fields as `camera.set`) places the view explicitly instead and
needs no opt-in — passing one IS the instruction to move; `cameraFirst`
(default true) orders it before the loads, as on `assets.load`. `concurrent`
and `progress` behave as on `assets.load`, and the `assets.load:progress` events
cover the models this call actually had to load. `missing`
lists requested ids that are not in the asset manager — import those first.

```js
payload:  { ids: ['mdl8f2-k3j9x', 'mdl3aa-p0q2z'], store: 'project-x', fit: false }
response: { loaded: 1, unloaded: 2, missing: [] }
```

### assets.remove
Delete persisted assets from local storage (OPFS) by id. A copy already loaded
into the viewer stays on screen — import → load → remove leaves a session-only
model with nothing on disk. `store` (optional, must be a known name).

```js
payload:  { ids: ['mdl8f2-k3j9x'], store: 'project-x' }
response: { removed: 1 }
```

### viewpoints.get
The whole viewpoint set as ONE opaque JSON blob — the exact shape the panel's
Save button writes to its file (`Viewpoints_YYYY_MM_DD_HHMM.json` by default:
{ version, viewpoints }). Persist it
host-side (per user, per project…) and restore it later with `viewpoints.set`.
Viewpoints carry model-relative content (fullnames, positions, color rules),
so a blob belongs with the models it was made against.

```js
payload:  { }
response: { config: { version: 1, viewpoints: [ /* full viewpoint records */ ] } }
```

### viewpoints.set
REPLACE the current viewpoint set from a config blob — from `viewpoints.get`,
a `viewpoints.bookmark` event, or a saved viewpoints JSON file (same shape,
same tolerant parsing: missing fields get defaults, ids are regenerated). Each
viewpoint's labels and measurements are validated like a file load: a colour
that is not a hex code or CSS name, or a non-numeric offset, falls back to its
default, and a label without a finite anchor or a measurement with an unknown
kind or a non-finite point is dropped. An active viewpoint's scene mute is
undone first, exactly like the panel's Load.
`showViewer: true` then docks the Viewpoint Viewer panel on the RIGHT (the
side column is recreated if pruned) and makes it active — load-and-present in
one call.

A load leaves the first viewpoint SELECTED but not running. `activateFirst:
true` runs it as well — camera, clipping, labels, measurements, Set Color
rules and selection, exactly as clicking it in the panel does — so a host can
restore a whole session in one command. `activated` reports whether one ran;
it is false when the flag is off or the set came back empty.

It is built for page load, so it waits for the viewport to finish booting
before it runs: the viewport boots in parallel with the API and `app.ready`
normally reports `gpu: 'booting'`, so activating the moment the API answers
would apply the whole viewpoint EXCEPT its camera. A viewport that fails to
boot stops the wait rather than running it out — the viewpoint still applies,
there is just no camera to move. The response then resolves once the viewpoint
has been APPLIED — its rules have run and its selection is set — while the
camera is still gliding into place, the same half-second move a click in the
panel makes. Viewpoints carry model-relative content, so load the models first
or the selection finds nothing to match.

```js
payload:  { config: { version: 1, viewpoints: [ … ] }, showViewer: true, activateFirst: true }
response: { loaded: 3, activated: true }
```

### viewpoints.setUrl
Same as `viewpoints.set`, but the VIEWER downloads the config from a URL —
a hosted `viewpoints.json` (fetched under the viewer origin's CORS, like the
other *Url commands). `showViewer` and `activateFirst` work identically. Fails
with a download error when the fetch fails, `bad-payload` when the file isn't
a viewpoints config.

```js
payload:  { url: 'https://cdn.example.com/plant-7/viewpoints.json', showViewer: true, activateFirst: true }
response: { loaded: 3, activated: true }
```

### viewpoints.addFromLabels
One viewpoint per label with a linked fullname — the Labels panel's "Selected
to viewpoints" button as a command: the label's first line becomes the name,
the fullname the viewpoint's selection, the label is copied in, and the camera
is pivoted on the label's anchor at the distance that frames the item (never
closer than 2 m, current view direction kept). Pick labels by `ids` (as
returned by `labels.get`) and/or `fullnames`; with neither, the SELECTED
labels are used. Labels without a fullname count as `ignored`; a fullname +
name pair some viewpoint already carries is `skipped`, so a second call only
adds what is new. Nothing is activated. `showViewer: true` docks the
Viewpoint Viewer panel on the RIGHT afterwards.

```js
payload:  { fullnames: ['/PLANT/AREA-1/PUMP-101'], showViewer: true }
response: { added: 1, skipped: 0, ignored: 0 }

payload:  { }                      // the selected labels
response: { added: 3, skipped: 1, ignored: 0 }
```

### viewpoints.setBookmarkButton
Show (or remove, with `button: null`) a SESSION-ONLY bookmark button in the
Viewpoints panel, between Add viewpoint and Save. When the user clicks it the
viewer fires the unsolicited `viewpoints.bookmark` event (see Events) with the
CURRENT config attached — the host persists it wherever bookmarks live, no
follow-up `viewpoints.get` needed. Like host-set external apps, the button is
never persisted: a reload drops it until the host sets it again after
`app.ready`.

```js
payload:  { button: { label: 'Bookmark', tooltip: 'Save this view to the project' } }
response: { shown: true }

payload:  { button: null }        // remove the button
response: { shown: false }
```

### externalApps.set
Declaratively set the SESSION-ONLY host-managed external apps: replaces any
prior host-set entries with `apps` — user-configured Settings entries are
untouched, and `apps: []` clears the host set. Entries take the same fields as
Settings → External (`name` + `url` required; `section`, `size`, `tooltip`,
`multiple`, `newWindow`, `modal`, `openOnStart`, `config` optional — `config`
may be an object, stringified onto the page's `?config=` param).

An optional `id` (1–64 of letters, digits, `_ . : -`, unique in the call)
makes an entry STABLE across calls: a later `externalApps.set` with the same
id is the SAME app — its ribbon button, tooltip and config update while any
open panel or dialog of it keeps running, so a host can re-set the apps for a
newly selected project without the user losing an open dialog. Without an
`id` the entry gets a fresh id every call. An open dialog whose app is left
out of the new set stays open (a project selector may be about to close
itself). Every panel and dialog page also gets a `?tdsDialogId=` — see
"Dialog identity and state" under External app hosting. For a
`modal` app the config's `width` / `height` also set the dialog's initial
size (`"600px"`, `"60%"` of the viewport, or a bare number = px; both default
to `"70%"`, capped at 96vw × 96vh and still user-movable/resizable). They appear
in the External ribbon and their origins get postMessage API access for this
session. **Nothing is persisted**: a reload drops them until the host calls
this again after `app.ready`, so a viewer opened without its host simply has
none — this is how a hosting page configures an out-of-the-box viewer for its
context without touching the user's settings. `openOnStart: true` opens that
entry immediately (panels/modals only; new-window entries are never
auto-opened — window.open without a user gesture is popup-blocked). A
`multiple` entry opens a NEW panel or dialog instance on every call, each with
its own `dialogId` / `tdsDialogId` — a report list opening one detail per
report; a single-instance entry re-focuses the one already open.

Two OPTIONAL lists widen the page's iframe policy (see "Iframe policy" under
External app hosting); omit both and the app gets exactly the base policy
every app has always had. `sandbox` takes `'popups'`, `'modals'`,
`'pointer-lock'`, `'storage-access'`; `allow` takes `'camera'`, `'microphone'`,
`'geolocation'`, `'fullscreen'`, `'clipboard-read'`, `'clipboard-write'`,
`'autoplay'`, `'display-capture'`, `'publickey-credentials-get'`,
`'identity-credentials-get'`, `'web-share'`, `'picture-in-picture'`,
`'payment'`. Unknown values are a `bad-payload` error. An entry on the
VIEWER's own origin comes back with a `warning`: no sandbox isolates a
same-origin page from the viewer window.

```js
payload:  { apps: [
              { id: 'projects', name: 'Projects', url: 'https://portal.example.com/picker',
                modal: true, openOnStart: true,
                // width/height size the dialog (default 70% × 70%)
                config: { width: '480px', height: '320px', project: 'plant-7' } },
              { name: 'Docs', url: 'https://portal.example.com/docs', section: 'Portal',
                // optional iframe policy — omit both for the base policy
                sandbox: ['popups', 'storage-access'],
                allow: ['clipboard-write', 'fullscreen'] },
              // home: the button sits on the HOME ribbon, not External;
              // homeAt picks which end of it ('start' default, or 'end')
              { name: 'Project', url: 'https://portal.example.com/projects',
                home: true, homeAt: 'start', section: 'Portal', modal: true } ] }
response: { apps: [ { id: 'projects', name: 'Projects', url: 'https://…/picker',
                      dialogId: 'projects:0',        // opened by this call (a panel: its 'ext:…' id)
                      tdsDialogId: '7f0c…-…' },      // the ?tdsDialogId= its page sees
                    { id: 'm3k9x-c3d4', name: 'Docs', url: 'https://…/docs' } ],
            opened: 1 }
// an entry on the viewer's own origin additionally carries
//   warning: 'Same origin as the viewer: the page can read and change everything in this viewer window — …'
```

### externalApps.list
Every configured external app — user-configured (Settings → External) and
host-set session entries alike, told apart by `hostManaged`.

```js
payload:  { }
response: { apps: [
  { id: 'k2j4…', name: 'Reports', url: 'https://…', section: '', size: 'medium',
    multiple: false, newWindow: false, modal: false, openOnStart: false,
    home: false, homeAt: 'start', sandbox: [], allow: ['clipboard-write'],
    hostManaged: false },
  { id: 'm3k9x-a1b2', name: 'Projects', url: 'https://…/picker', section: '',
    size: 'medium', multiple: false, newWindow: false, modal: true,
    openOnStart: true, home: true, homeAt: 'end', sandbox: [], allow: [],
    hostManaged: true } ] }
```

### sql.list
List the SQLite databases in OPFS (`sql_assets/<store>/<file>`). Stores are the
SAME registry as model assets (call `stores.list` first). `store` (optional,
must be a known name) lists just that store. Each db's `path` is what you pass
as `mainDb` to `sql.query`, and what an `ATTACH DATABASE '…'` literal refers to.
`md5` is the hash of the source bytes AS DELIVERED at import time (recorded
before WAL normalization, never updated by later in-app edits) — hash your
hosted file and compare to decide whether to re-import. It is absent for
databases imported before md5 recording existed or created in-app.

```js
payload:  { store: 'main' }   // or {} for all stores
response: { dbs: [
  { store: 'main', fileName: 'meta.db', path: 'sql_assets/main/meta.db',
    size: 61440, modified: 1721600000000, md5: '9e107d9d372bb6826bd81d3542a419d6',
    meta: { zipMd5: 'c3d4…' } },
] }
```

### sql.import
Write a `.db`/`.sqlite` file into a store. Bytes ride as a transferable (or a
Blob by reference). `store` (optional, default 'main', known name). `replace:
true` overwrites an existing same-name db; `false` (default) skips it. WAL
databases are normalised to rollback journalling on the way in — the OPFS VFS
is shm-less, so a WAL file could otherwise only be read in exclusive mode. A
same-name skip is a normal result, NOT an error. The md5 of the bytes as
delivered (hashed BEFORE the WAL normalization) is recorded and returned by
`sql.list`, as is any `meta` object you attach.

`progress: true` (the SDK sets it when you pass `onProgress`) emits
`sql.importUrl:progress` events and keeps the viewer's own dialogs down.

```js
iframe.contentWindow.postMessage({
  tredespace: 1, id: 'req-9', type: 'sql.import',
  payload: { fileName: 'meta.db', store: 'main', replace: true },
  bytes,                                    // ArrayBuffer, listed as transferable
}, origin, [bytes]);

response: { imported: ['sql_assets/main/meta.db'], skipped: [], replaced: 1 }
```

### sql.importUrl
Batch-import `.db`/`.sqlite` files the **viewer downloads by URL** — nothing
rides postMessage, and each download is STREAMED straight into OPFS (constant
memory), so multi-GB databases import without ever being held in RAM. URLs are
fetched under the **viewer** origin's CORS, not the host's. `fileName`
defaults to the URL's last path segment; `store` (default 'main', must be
known) and `replace` apply to every file — `replace: false` (default) skips an
existing name WITHOUT downloading it. Files run serially; a download or write
failure lands in `failed` and never aborts the rest. Each imported file's md5
(of the downloaded bytes, hashed before WAL normalization) is recorded and
returned by `sql.list`, along with any per-file `meta` you attach — hash your
hosted file and compare first to skip unchanged imports entirely.

With `progress: true` (the SDK sets it when you pass `onProgress`) the viewer
posts unsolicited `sql.importUrl:progress` events and drives no dialogs of its
own. Files import ONE AT A TIME, so the ticks give you both counters a UI
needs: `completed`/`total` for "fetching file X of Y", and `loaded`/`totalBytes`
for the download percentage of the file in flight (`totalBytes` is present when
the server sent a content-length). `phase` is `download` (repeats as bytes
arrive), `import` (writing into OPFS + WAL normalization), then `done` or
`error`. `batchId` is echoed so a host can correlate them.

```js
payload:  { files: [
              { url: 'https://cdn.example.com/meta.db' },
              { url: 'https://cdn.example.com/big.sqlite', fileName: 'tags.db',
                meta: { zipMd5: 'c3d4…' } } ],       // yours, returned by sql.list
            store: 'project-x', replace: true, progress: true }
response: { imported: ['sql_assets/project-x/meta.db'],
            skipped: ['tags.db'],          // locked by another tab (or existed, when replace is false)
            replaced: 1,
            failed: [] }                    // [{ url, error }] for download failures

// progress events while it runs
{ tredespace: 1, id: null, type: 'sql.importUrl:progress',
  payload: { batchId: 'ts-x1-sql-3', completed: 1, total: 2, index: 1,
             fileName: 'tags.db', url: 'https://…/big.sqlite',
             phase: 'download', loaded: 8388608, totalBytes: 41943040 } }
```

### sql.delete
Delete databases by their OPFS `path` (from `sql.list`). A path in use by a
running query or another tab is skipped, never waited on. Unknown paths are
ignored.

```js
payload:  { paths: ['sql_assets/main/meta.db'] }
response: { deleted: ['sql_assets/main/meta.db'], skipped: [] }
```

### sql.check
Pre-flight a SQL script WITHOUT running it: report every database it
references — the optional `mainDb` plus each `ATTACH DATABASE '…'` string
literal (an exact scan, comment- and literal-aware; same parser `sql.query`
locks with), in appearance order, deduped. Each entry says whether the file
exists; present entries carry `size`, `modified` and the import-time `md5`
(hash of the bytes as delivered — see `sql.list`), so a host can compare
against its manifest and `sql.importUrl` only the missing or outdated files
before calling `sql.query`.

`statements` breaks the same script into what it would actually RUN: comments
are stripped and it is split on top-level `;` (string literals respected), so
a script that is only comments answers with an empty list. Each entry carries
its `sql`, the lower-cased leading `kind` keyword, `returnsRows` (the
`select` / `with` / `values` / `pragma` / `explain` forms, plus anything with
a `RETURNING` clause) and, for an ATTACH, the `attach` path. Enough to count
the queries, refuse a script that writes, or tell "empty" from "only
comments" without running anything.

```js
payload:  { sql: "-- daily\nATTACH DATABASE 'sql_assets/main/tags.db' AS tags; SELECT * FROM tags.t",
            mainDb: 'sql_assets/main/meta.db' }
response: { dbs: [
  { path: 'sql_assets/main/meta.db', exists: true,
    size: 61440, modified: 1721600000000, md5: '9e107d9d372bb6826bd81d3542a419d6' },
  { path: 'sql_assets/main/tags.db', exists: false } ],
  statements: [
    { sql: "ATTACH DATABASE 'sql_assets/main/tags.db' AS tags", kind: 'attach',
      returnsRows: false, attach: 'sql_assets/main/tags.db' },
    { sql: 'SELECT * FROM tags.t', kind: 'select', returnsRows: true } ] }
```

### sql.color
Colour the model FROM a query — the SQL editor's **Color White / Color Hidden /
Color Set** buttons, over the API — and the reason to prefer this over
`sql.query` + a colour rule: the result NEVER crosses the boundary. The
viewer's SQL worker packs the query's fullnames into flat buffers (~45 B/row,
duplicates dropped by `SELECT DISTINCT`) and transfers them straight to the
model-DB worker, so a million-row colouring costs one message with a row count
in it. Round-tripping the same result through a host page means materialising
every row twice as JSON.

The query must return a `fullname` column; `fullname_color` is optional
(`'#ff0000'`, `'yellow'`, `'default'` = restore the mesh colour, with an
optional `:opacity` suffix) and rows without it are yellow. A cheap column
probe runs first, so only the columns that exist are projected — never
`SELECT *`.

`mode` is a tagged object (default `{ type: 'default-white' }`) — a base coat
over the whole model, then the matched names on top. Opacities are 0-1, and a
colour is `'#rrggbb'` or one of the ~147 names `colors.names` lists:

| mode | base coat | hits |
| --- | --- | --- |
| `{ type: 'default-white' }` | white, opaque | their own colour, else yellow |
| `{ type: 'default-hidden' }` | everything hidden (an isolate) | their own colour, else yellow |
| `{ type: 'default-transparent', opacity? }` | white at `opacity` (default 0.1) | their own colour, else yellow |
| `{ type: 'default-set' }` | the viewer's LIVE Set Color rules | their own colour, else yellow |
| `{ type: 'custom-color', color, opacity?, base?, baseOpacity? }` | `base`: `white` (default) / `transparent` / `hidden` / `none` | `color` |
| `{ type: 'custom-set', color?, opacity?, setConfig }` | YOUR rules — `setConfig` is `{ rules, mode? }`, the `colorRules.set` shape | `color`, else yellow |

`custom-set` is for a Set Color configuration the host stores itself: the rules
run first, then the query's hits are layered on top. The viewer's own Set Color
panel is neither read nor written by it. `base: 'none'` paints the hits over
the model exactly as it is (nothing is cleared first).

`filters` fills FILTER_ARGS before the query runs — `value` is one row,
`values` one row per entry — so one saved query can be parameterised per call.
`attach` locks extra databases (ATTACH literals are found anyway), and
TREE_VIEW_ARGS is seeded from the last selection exactly as in the app.
`progress: true` keeps the viewer's dialogs down and streams
`sql.color:progress` row ticks instead.

```js
payload:  { mainDb: 'sql_assets/main/meta.db',
            sql: "select fullname, fullname_color from paint_plan where system = (select v from FILTER_ARGS where k='sys')",
            filters: [{ key: 'sys', value: 'HVAC' }],
            mode: { type: 'default-transparent', opacity: 0.1 } }
response: { mode: 'default-transparent', rows: 412339, ms: 1840 }
```

### sql.select
Select what a query returns — the SQL editor's **Color Selection** button, over
the API — through the same packed path as `sql.color`: the query's `fullname`
column resolved inside the viewer, nothing shipped back.
`append` adds to the current selection. Same `filters` / `attach` / `progress`
options.

```js
payload:  { mainDb: 'sql_assets/main/meta.db',
            sql: 'select fullname from defects where severity > 2',
            append: false }
response: { rows: 1204, matched: 1198, missed: 6, ms: 210 }
```

### sql.table
Run a query and show it in the viewer's **SQL Table** panel. The rows land in
the panel, not in the response — you get the columns and how many rows landed.
`loadAll: true` lifts the 50-row preview cap to 450k, `name` titles the panel,
`show: false` fills it without opening it.

```js
payload:  { mainDb: 'sql_assets/main/meta.db', sql: 'select * from defects',
            name: 'Open defects', loadAll: false }
response: { columns: ['id', 'fullname', 'severity'], rows: 50 }
```

### sql.editor
Put SQL into the **SQL Editor** panel — for when the USER should see, tweak
and run a query, rather than the host running it headless. Nothing is
executed.

`replace` (default true) swaps the whole script. `replace: false` appends the
SQL below what is already there as a titled block, so a host can stack several
queries the user runs one by one:

```sql
-------------------------------------------------
-- daily defects
-------------------------------------------------

select …
```

`name` titles that block (default `sql`); passing a name titles a replacing
script too. Any text selection is cleared — the panel's action buttons run the
selected text when there is one, and a stale selection would slice the OLD
script.

`store` + `fileName` point the editor's Main db at a database without the host
building OPFS paths; `mainDb` takes a path directly (`''` selects "None —
attach only"), and omitting all three leaves the current pick alone.
`show: false` fills the panel without opening it; otherwise the editor opens
docked to the RIGHT of the viewport (an already-open editor is focused where
it is).

`title`, `description`, `types` (`TABLE` / `COLORING` / `DETAIL`) and
`filters` fill the editor's report fields — the same shape `sql.editor.get`
returns, so a draft a host stored comes back whole. They apply whenever
present, with or without `replace`; a filter needs a `key` (`kind` defaults to
`INPUT`), and an unknown type or kind is `bad-payload`.

```js
payload:  { sql: "select * from defects where severity > (select v from FILTER_ARGS where k='minSeverity')",
            store: 'project-x', fileName: 'meta.db',
            title: 'Daily defects', types: ['TABLE'],
            filters: [{ key: 'minSeverity', label: 'Min severity', value: '2' }] }
response: { replaced: true, mainDb: 'sql_assets/project-x/meta.db', chars: 91 }
```

### sql.editor.get
Read the **SQL Editor**'s draft — the report fields the user filled in: `title`
(the report name), `description`, `mainDb`, `types`, `sql` and `filters` (the
saved-report shape: `kind`, `key`, `label`, then `value` for an INPUT or
`dropdownSql` / `searchValue` / `selected` / `single` for a DROPDOWN —
`single: true` lets its user pick one option instead of several, the value
staying a list of at most one id) — plus `databases`,
the files a run would lock. A `dropdownSql` returns an `id` column (what the
pick binds into FILTER_ARGS) and a `label` column (what the user reads) —
taken by NAME, in any order; a query naming neither is read positionally,
first column the id. It runs with FILTER_ARGS (the report's current filter
values, the dropdown's own key holding the live search term) and
TREE_VIEW_ARGS seeded exactly like a report run, so a dropdown can cascade on
the other filters and read its own term. It is exactly what `sql.editor` takes back, so a
host can store the draft (the editor has no Save of its own) and later restore
it unchanged.

```js
payload:  {}
response: { title: 'Daily defects', description: '', mainDb: 'sql_assets/project-x/meta.db',
            types: ['TABLE'],
            sql: "select * from defects where severity > (select v from FILTER_ARGS where k='minSeverity')",
            filters: [{ kind: 'INPUT', key: 'minSeverity', label: 'Min severity', value: '2' }],
            databases: ['sql_assets/project-x/meta.db'] }
```

### sql.detail
Bind a query to a **SQL Detail** panel: every hierarchy click then runs it
against the clicked node. Write it against TREE_VIEW_ARGS —
`… where fullname in (select FULLNAME from TREE_VIEW_ARGS)`. The panel runs
on every `tree.select` the host would receive (a repeat click on the current
node included) the moment the click resolves, and on selections made through
the API (`selection.set`, `sql.select`) once they land — so a host that
listens to `tree.select` and runs its own query, and a bound detail panel,
answer the same clicks.

The panel shows the FIRST row as a field list, one field per column, with two
conventions on top. A value that is an http(s) URL renders as a link (new
tab) labelled "Open link". A column holding a JSON ARRAY flattens into one
field per element, so several source rows — documents, links, tags — fold
into one attribute: build it with `json_group_array(json_object(…))`, where
`label` is the field name (repeats are fine), `value` the value, and, when the
value is a link, `value_link_label` the link text shown instead of the URL.
A malformed array stays a plain value.

```sql
select p.fullname,
       json_group_array(json_object('label', d.doc_type,
                                    'value', d.url,
                                    'value_link_label', d.title)) as documents
from part p left join documents d on d.part_id = p.id
where p.fullname in (select FULLNAME from TREE_VIEW_ARGS limit 1)
```

`name` is the panel's IDENTITY as well as its tab title. Each distinct name
gets its OWN detail panel, so several queries can follow the selection side by
side; calling again with a name already in use re-binds that panel (and
focuses it) instead of opening another. Omit `name` to use the viewer's
built-in SQL Detail panel. `show: false` binds without opening the panel, and
`panel` in the response is the dock panel id — pass it to `ui.showPanel` /
`ui.hidePanel`.

`autoRemove` (default true) decides what CLOSING a named panel does: true
deletes the panel and its query outright, false keeps it in the viewer's
Panels list so reopening it restores the query. The panel header carries the
same switch — an **Auto-remove** / **Keep** button — so the user can change
their mind about a panel a host created; OMIT the field when re-binding a
query and their choice stands, pass it only to set it. The response reports
the value in effect. A layout change (kiosk, switching a layout slot) is not a
close and never removes anything.

Named panels are SESSION-only, like host-managed external apps: a page reload
drops them (a stale layout slot shows an "Unknown panel" placeholder until the
host creates it again).

```js
payload:  { mainDb: 'sql_assets/main/meta.db',
            sql: 'select * from part where fullname in (select FULLNAME from TREE_VIEW_ARGS)',
            name: 'Part card', autoRemove: true }
response: { bound: true, name: 'Part card', panel: 'sqlDetail:Part card', autoRemove: true }
```

### sql.query
Run SQL against `mainDb` (a path from `sql.list`). Bring in other databases
with `ATTACH DATABASE 'sql_assets/<store>/<file>'` — those literals are scanned
and each file is Web-Locked alongside the main db before any handle opens.
`lockmode` defaults to `'shared'` (read-only, several readers at once); pass
`'exclusive'` to write. Rows per statement are capped at `maxRows` (default
10000); a truncated statement carries `truncated: true` and its full count in
`rowCount`. Results come back one entry per statement, in order; rows are
compact value arrays parallel to `columns`.

```js
payload:  { mainDb: 'sql_assets/main/meta.db',
            sql: "SELECT id, name FROM part LIMIT 2;",
            lockmode: 'shared', maxRows: 10000 }
response: { statements: [
  { columns: ['id', 'name'], rows: [[1, 'Flange'], [2, 'Bolt']], rowCount: 2 },
], ms: 4.1 }
```

### sql.execute
The full statement form — the same contract the viewer's SQL editor and the
original sqllitedebug tool run on. `statements` run against `mainDb` in ONE
transaction (with `lockmode: 'exclusive'`; `'shared'` is read-only), so a load
of several tables commits or rolls back as a unit. Per statement: `sql`,
optional `name` (echoed in the result and in progress), `binding` — one value
array per execution, several rows = the statement is prepared once and stepped
per row (bulk INSERT without a giant SQL string), `null` binds NULL — and
`collect` (keep the rows; default false, so writes return nothing). `attach`
lists extra database paths to Web-Lock alongside `mainDb`; any
`ATTACH DATABASE '…'` literal in a statement is locked automatically as well.
`maxRows` caps rows per collected statement like `sql.query`. A failing
statement rolls the whole batch back and the error carries sqlite's own
message (`no such table: x`, `datatype mismatch`, `UNIQUE constraint failed`),
so a host can act on it.

`progress: true` (the SDK sets it when you pass `onProgress`) emits
`sql.execute:progress` events: a `statement` tick as each statement FINISHES
(`no` = its index, `total` = statement count, `name` when given) and a `row`
tick every `progressSize` rows (default 1000) inside the current statement.

```js
payload:  { mainDb: 'sql_assets/main/meta.db', lockmode: 'exclusive',
            statements: [
              { name: 'schema', sql: 'CREATE TABLE IF NOT EXISTS tag(id INTEGER PRIMARY KEY, name TEXT)' },
              { name: 'load',   sql: 'INSERT INTO tag(id, name) VALUES (?, ?)',
                binding: [[1, 'P-101'], [2, 'V-204'], [3, null]] },   // stepped per row
              { name: 'count',  sql: 'SELECT count(*) AS n FROM tag', collect: true } ],
            progress: true, progressSize: 500 }
response: { statements: [
              { name: 'schema', columns: null, rows: [], rowCount: 0 },
              { name: 'load',   columns: null, rows: [], rowCount: 0 },
              { name: 'count',  columns: ['n'], rows: [[3]], rowCount: 1 } ],
            ms: 6.2 }

// progress events while it runs
{ tredespace: 1, id: null, type: 'sql.execute:progress',
  payload: { batchId: 'ts-x1-sqlexecuteprogress-4', type: 'statement', no: 1, total: 3, name: 'load' } }
{ tredespace: 1, id: null, type: 'sql.execute:progress',
  payload: { batchId: 'ts-x1-sqlexecuteprogress-4', type: 'row', no: 500, total: null } }
```

### ui.kiosk
Kiosk mode: viewport only — panels closed, ribbon collapsed. Made for iframe
hosting. Omit `on` to query the current state without changing it. Also
reachable as `?kiosk=1` at embed time and hotkey `view.kiosk` in the app.

```js
payload:  { on: true }        // or {} to just query
response: { kiosk: true }     // state after the call
```

### ui.theme
Set the viewer's colour theme, or omit `theme` to query the current one without
changing it. Lets an embedded viewer follow the host page's light/dark mode.

```js
payload:  { theme: 'light' }   // 'dark' | 'light'; or {} to just query
response: { theme: 'light' }   // theme after the call
```

### ui.close
Sent BY an embedded external app: close the modal dialog or dock panel that
hosts the sending window (e.g. a project selector closing itself after the
choice is made). Errors with `not-found` when the sender is not hosted in a
closable dialog/panel. `remove: true` forgets the instance for good: a panel's
definition and remembered dock location go once the close completes (a closed
tab of a `multiple` app would otherwise linger, unreachable, in the dock
manager), and its `tdsDialogId` is dropped so a later open under the same
entry starts fresh. A close hold (`ui.dialog.holdClose`) is honoured either
way.

```js
payload:  { remove: true }              // optional — forget the instance for good
response: { closed: true, removed: true }
```

### instance.set / instance.get
One shared in-memory JSON object per viewer window — external dialogs
coordinate through it (a project selector sets it; other dialogs read it or
listen for `instance.changed`). `merge: true` shallow-merges into the current
object instead of replacing it. Not persisted — it lives and dies with the
viewer window.

```js
payload:  { data: { project: 'P-42', role: 'review' }, merge: false }
response: { data: { project: 'P-42', role: 'review' } }   // state after the call
// instance.get: payload {} → same response shape
```

### custom.subscribe
Join the custom-event bus — a message channel between the pages connected
to one viewer (the host page, external-app panels and modals inside it, tabs
it opened), relayed by the viewer so they need not share an origin. The
viewer assigns every connected page an id (`clientId`; per window lifetime —
a reloaded page is a new client) and stamps its origin, so neither can be
spoofed. `name` is a display name other pages see; `tag` is a free-form
label they can pick recipients by (a role, a version, a project); `events`
narrows what reaches this client to exact names — omit it for everything,
pass `[]` for presence only (`custom.clients.changed` without the
traffic). A repeat call replaces all three. Subscriptions end with `custom.unsubscribe`, the SDK's
`client.bye` (dispose / page unload), or the window going away.

**Not for secrets.** Everything on the bus passes through the viewer and
lands in every subscriber it is addressed to, on whatever origin they run:
`from.origin` tells a receiver who sent an event, but nothing stops a
broadcast — or a mistyped `to` — from reaching a page you did not mean.
Keep tokens, credentials and personal data off it. For anything sensitive,
talk to the other window directly with `postMessage`: a panel reaches the
page hosting the viewer through `window.parent.parent`, a tab has the
window that opened it as `window.opener`, and the other side answers on
`event.source` after checking `event.origin`, with a concrete
`targetOrigin`. That gives the browser's end-to-end guarantee of who is on
each side, with no intermediary. The bus is for coordination — "row picked",
"filter changed", "project chosen" — not for payloads that must stay private.
The exception is a viewer you host yourself and whose messaging setup you
have validated (the API origin allowlist, the registered External apps):
then the viewer is your own infrastructure and the bus is exactly as private
as that allowlist.

Relay note: a window driven through a host's `relay()` shares that host's
client identity — the host is the subscriber, and its fan-out forwards the
events on.

```js
payload:  { name: 'report-viewer', tag: 'reports-v2', events: ['row.pick', 'filter.changed'] }
response: { clientId: 'c7' }
```

### custom.unsubscribe
Leave the bus (no-op when not subscribed).

```js
payload:  {}
response: {}
```

### custom.post
Post one event to the other subscribers: all of them when `to` is omitted,
else exactly the ids named (one id or a list). The sender never receives its
own event. `data` is JSON only — round-tripped through JSON on the viewer
(Dates become strings, undefined fields vanish), rejected as `bad-payload`
when it is not serializable or its JSON text exceeds ~1 MB; omitted = null.
Posting does not require being subscribed. Not for secrets — see
`custom.subscribe`. `delivered` counts the
subscribers it went to; `missed` lists addressed ids that did not get it —
unknown, not subscribed, filtered it out with their `events`, or the sender's
own id.

```js
payload:  { event: 'row.pick', data: { tag: 'P-401', row: 12 }, to: ['c3', 'c9'] }
response: { delivered: 1, missed: ['c9'] }
```

### custom.clients
Every page connected to this viewer, the caller included (`self`): its id,
origin, `kind` (`parent` = the page hosting the viewer, `opener` = the page
that opened it, `panel` = an external-app panel / modal inside it with its
`ui.dialogs` id in `dialog`, `window` = a tab the viewer opened), the `name`
and `tag` it chose and whether it is `subscribed`. Unsubscribed pages are listed so a
host can see its panels; only subscribed ones can be posted to. A page is
"connected" from its first message (the SDK's `client.hello`).

```js
payload:  {}
response: { self: 'c1', clients: [
  { id: 'c1', origin: 'https://portal.example.com', kind: 'parent', name: 'portal', subscribed: true },
  { id: 'c7', origin: 'https://reports.example.com', kind: 'panel', dialog: 'ext-reports', name: 'report-viewer', tag: 'reports-v2', subscribed: true },
  { id: 'c8', origin: 'https://reports.example.com', kind: 'panel', dialog: 'ext-detail', subscribed: false },
] }
```

### labels.explode / labels.implode
Spread the scene labels apart (explode) or pull them back onto their anchors
(implode) — the in-app label-layout toggles.

```js
payload:  {}
response: {}
```

### colorRules.resetModel
Reset every model's per-item colour and opacity overrides AND unhide every
item — the same thing the in-app **Alt+R** does (one undo step).

```js
payload:  {}
response: {}
```

### clip.box.get
The default clipping box. `enabled` is what the renderer honours — the global
clip switch AND the box itself on. `min`/`max` are world-space axis-aligned
bounds (exact for an unrotated box, the envelope of its corners otherwise);
`center`/`size`/`rotation` are the exact oriented box. Intersect `min`/`max`
with your own asset bounds to decide which models to load.

```js
payload:  { }
response: { enabled: true, inverted: false,
            min: [-5, -5, -5], max: [5, 5, 5],
            center: [0, 0, 0], size: [10, 10, 10], rotation: [0, 0, 0, 1] }
```

### clip.box.fitSelected
Fit the clipping box to the current selection. `offset` (optional, metres)
adds a margin on every side for THIS call only — it does not change the panel's
stored Fit-Sel offset.

```js
payload:  { offset: 2 }        // or {} for a tight fit
response: { offset: 2 }
```

### clip.shapes.add
Append clip shapes (sphere / cylinder / box). Only `kind` is required; the rest
default (center [0,0,0], radius 5, height 10, box halfExtents [1,1,1], identity
rotation, enabled, not inverted; `inverted: true` cuts a hole).

```js
payload:  { shapes: [ { kind: 'sphere', center: [0,0,0], radius: 5 } ] }
response: { added: 1 }
```

### clip.box.disable
Turn box clipping off (clip shapes stay in place).

```js
payload:  {}
response: {}
```

### clip.reset
Full clip reset — disable the box AND remove every clip shape.

```js
payload:  {}
response: {}
```

### camera.get
The camera's current placement, as orbit parameters AND as an eye `position`
(Z-up world). Round-trips: hand the result back to `camera.set` (or to a load
command's `camera`) to restore the exact view.

```js
payload:  { }
response: { target: [12.4, 3.1, 0.8], position: [30.2, -14.9, 18.6],
            azimuth: 0.61, elevation: 0.5, distance: 42.7, orthographic: false }
```

### camera.set
Move the camera. Give an eye `position` + `target`, or `target` +
`azimuth`/`elevation`/`distance` (radians / world units); anything omitted
keeps its current value, so `{ target: [x,y,z] }` re-pivots without turning.
`orthographic` switches projection, `animate: false` snaps instead of gliding.
Responds with the pose actually applied — and only once the camera has
ARRIVED (the glide is an animation; a chained command sees the final view).
An explicit placement also keeps the viewer's first-model default view from
overriding it.

```js
payload:  { position: [30, -15, 18], target: [12, 3, 1], animate: false }
response: { target: [12, 3, 1], azimuth: 0.61, elevation: 0.5, distance: 42.7 }
```

### nav.flyTo / nav.orbit
Drive the camera to a node by fullname. `flyTo` frames it; `orbit` re-pivots on
it (camera stays put). `select: true` also selects it — otherwise the selection
is left untouched. `wait: true` responds only once the camera has ARRIVED (the
move is an animation the render loop drives), so a chained `view.screenshot`
or `camera.get` sees the final view; without it the response comes back
immediately and the camera is still gliding. `matched` is false when the
fullname isn't found.

A fullname carried by several loaded models resolves to every copy, as in
`selection.set`: `flyTo` frames them ALL (the camera pulls back far enough to
hold both, like fit-selected on a multi-model selection) and `orbit` pivots on
their common centre.

```js
payload:  { fullname: '/SITE/ZONE-1/PIPE-401', select: false, wait: true }
response: { matched: true }
```

### nav.fitVisible
Frame everything currently VISIBLE — every item that is not hidden (a
leftover opacity-0 override counts as hidden too, exactly as the tree's hidden
badge does), moved geometry included — as tightly as the viewport allows (the same framing as
"fly to selection", applied to the visible set), under the clipping in force:
with the default clip box or extra clip shapes on, the frame is the visible
box cut down to the volumes' envelope (inverted shapes are holes and are
ignored; a volume that misses the model is framed on its own), and every
enabled clipping plane trims it further. `bounds: 'bbox'` frames the clip
volumes' envelope itself instead of its overlap with the visible box (no
volumes on → the visible box either way). Hiding or isolating first and then
calling this is the way to zoom onto an arbitrary set. `wait: true` responds
only once the camera has arrived. `fitted` is false when the model is not up
yet or every item with geometry is hidden.

```js
payload:  { wait: true }
response: { fitted: true }

payload:  { bounds: 'bbox' }      // frame the clip box / shapes themselves
response: { fitted: true }
```

### model.reset
Reset the model's overrides. Naming kinds resets ONLY those — `{ hidden: true }`
unhides everything and leaves the colors alone; an EMPTY payload resets all
four. Color, opacity and hidden share one undo step; transforms are their own
undo domain. `transform` puts every item back where the model has it: the
user's transform objects go back to rest (they stay in the user's list) and a
loaded snapshot's placement is cleared. The response echoes what was reset.

```js
payload:  { color: true, opacity: true, hidden: true, transform: false }
response: { color: true, opacity: true, hidden: true, transform: false }
```

### ui.dialogs
List the external apps the viewer is hosting right now: modal dialogs
(`kind: 'dialog'`, external-app entries with "Modal dialog") and dock panels
(`kind: 'panel'`, the iframe tabs). Each `id` is what the `ui.dialog.*`
commands address — a dialog's `<appId>:<n>`, a panel's `ext:<appId>[:<suffix>]`;
an entry opened by `externalApps.set` reports the same value as `dialogId`.
`tdsDialogId` is the identity the page itself sees on its URL (see "Dialog
identity and state") — the `ui.dialog.*` commands accept it as `id` too, so a
page can address itself by the value it already has. `name` is the title as
shown (title bar or tab): the app entry's name until `ui.dialog.rename`
changes it. `hidden` is always false for a panel; `closing` is true while a
held close waits for the page (`ui.dialog.holdClose`). For changes after this
snapshot, listen for the `dialog.changed` event.

```js
payload:  { }
response: { dialogs: [
  { id: 'm3k9x-a1b2:0', kind: 'dialog', tdsDialogId: '7f0c…-…', appId: 'm3k9x-a1b2',
    name: 'Projects', url: 'https://…/picker', hidden: false, closing: false },
  { id: 'ext:q2w8e-r5t6:1', kind: 'panel', tdsDialogId: '3b1d…-…', appId: 'q2w8e-r5t6',
    name: 'Report 42 — details', url: 'https://…/reports', hidden: false, closing: false } ] }
```

### ui.dialog.hide / ui.dialog.show
Hide a dialog WITHOUT closing it, or bring it back. The iframe stays MOUNTED
(`display:none`), so the page inside keeps running and keeps its state — a
half-filled form or a live session survives hide → show, unlike
`ui.dialog.close`, which unmounts it and loses the context. Park a dialog
while a model loads, then either show it again or close it; showing also
raises it above the other dialogs. `id` is the dialog id or the page's own
`tdsDialogId`, and optional for a request coming FROM an embedded app — it
then addresses the dialog hosting the sender. Modal dialogs only: a panel id
is a `bad-payload` error — a dock panel has no hidden state.

```js
payload:  { id: 'm3k9x-a1b2:0' }
response: { id: 'm3k9x-a1b2:0', hidden: true }
```

### ui.dialog.close
Close one external modal dialog or dock panel by id (its page is unmounted,
context lost). `id` is optional from inside an embedded app — same self-close
as `ui.close`, and `remove: true` means the same as there: forget the instance
for good.

```js
payload:  { id: 'ext:q2w8e-r5t6:1', remove: true }     // remove is optional
response: { id: 'ext:q2w8e-r5t6:1', closed: true, removed: true }
```

### ui.dialog.rename
Retitle one external modal dialog or dock panel: the title bar or the tab,
and the `name` that `ui.dialogs` reports; the app entry's own name (the
ribbon button) is untouched. A dialog that lists reports can name itself
after the report the user opened. `id` is the dialog / panel id or the
page's own `tdsDialogId`, and optional from inside an embedded app (it then
renames whatever hosts the sender). Fires `dialog.changed` with
`state: 'renamed'`.

```js
payload:  { id: '7f0c…-…', title: 'Report 42 — details' }     // tdsDialogId works as id
response: { id: 'm3k9x-a1b2:0', title: 'Report 42 — details' }
```

### ui.dialog.holdClose
A page asks to be told before its dialog / panel is unmounted. From then on a
close of it — the ✕, `ui.close`, `ui.dialog.close` — hides the dialog or tab
at once but keeps the iframe mounted, posts `dialog.changed` with
`state: 'closing'`, and waits for `ui.dialog.releaseClose` from the page (or
`timeoutMs`, default 3000, max 10000 ms) before dropping it. The page gets a
moment to save, tell its backend or close dialogs it opened; the user sees an
instant close either way. Layout swaps still unmount at once — a layout change
cannot wait — so a page must persist as it goes regardless. `id` is optional
from inside the page (the usual self-addressing); `hold: false` lifts the
request. The hold dies with the page: a reopened panel starts without one.
SDK: `onDialogClosing(handler)` does all of this.

```js
payload:  { hold: true, timeoutMs: 2000 }
response: { id: 'ext:q2w8e-r5t6:1', hold: true, timeoutMs: 2000 }
```

### ui.dialog.releaseClose
The page is done: let the held close finish now (see `ui.dialog.holdClose`).
`released` is false when no close was waiting.

```js
payload:  { }
response: { id: 'ext:q2w8e-r5t6:1', released: true }
```

### ui.showPanel / ui.hidePanel
Open / close a dock panel by id (e.g. `hierarchy`). Errors `not-found` for an
unknown panel id. Ids are stable and are NOT the tab titles (titles get
renamed): `hierarchy`, `quickColors` (Color Panel), `console`, `settings`,
`measurements` (Measurement List), `clipShapes` (Clip Shape List),
`transformObjects`, `modelAssets`, `sqlAssets`, `sqlEditor`, `sqlReports`,
`sqlTable`, `sqlDetail`, `multiColor` (Set Color), `labels` (Label), `export`,
`importManager`, `scans`, `viewpoints` (Viewpoint Editor), `viewpointViewer`,
`labelsViewpoint`, `measurementsViewpoint`, `multiColorViewpoint`,
`animationTimeline` (Timeline), `overlayPreview`, `overlayEditor`,
`animation` (Key), plus an external app's own panel id.

```js
payload:  { panel: 'hierarchy' }
response: { shown: true }        // hidePanel → { hidden: true }
```

### ui.loading.show / ui.loading.hide
Show / hide the blocking loading overlay. `header` is the bold title line,
`title` the message below it (both optional).

```js
payload:  { header: 'Please wait', title: 'Loading project…' }   // hide: {}
response: {}
```

### ui.confirm
Show a confirm dialog and resolve with the user's choice.

```js
payload:  { question: 'Discard changes?', header: 'Confirm', yes: 'Discard', no: 'Keep' }
response: { confirmed: true }
```

### ui.error
Show an error dialog. `title` is the message, `header` the bold title (optional).

```js
payload:  { title: 'Import failed — see console.', header: 'Error' }
response: {}
```

### console.get
The Console panel's lines: the pinned startup block (welcome, license,
version, GPU checks) and up to the last 1500 messages after it, oldest first.
`levels` keeps only those kinds, `limit` the most recent N of what is left.
`rotated` is how many lines the panel has already dropped.

```js
payload:  { levels: ['warn', 'error'], limit: 100 }
response: { lines: [{ id: 6, level: 'warn', text: 'no chromium-experimental-multi-draw-indirect — using vertex-pull culling' }], rotated: 0 }
```

### console.clear
Drop everything after the startup block — the panel's own Clear; the startup
lines stay.

```js
payload:  {}
response: { cleared: 212 }
```

### console.add
Append a line to the Console. `level` is `info` (default), `warn` or `error`.

```js
payload:  { text: 'Host: sync finished', level: 'info' }
response: { id: 391 }
```

### hotkeys.list
The viewer's keyboard-shortcut table as data — every shortcut's stable `id`,
`category`, `label`, a tooltip-ready `description`, and `keys`: the LIVE combo
in the display grammar (`ALT 101`, `CTRL+Z`, `[F1] 2`) — the user's rebind
when there is one, else `defaultKeys`. It is the same record the viewer's own
tooltip footers and the Settings → Hotkeys panel are built from, in
registration order, so a host can show the same shortcuts in its own UI and
drive them with `hotkeys.run`. `category` (optional) keeps one group only.
Rebinds change `keys`: listen for `hotkeys.changed` and re-read.
`allowInInput` says whether the shortcut also fires while a text field has
focus — true for a pure F-key combo unless the user overrides it; every other
shortcut is muted there (the viewer toasts a muted press instead of ignoring
it).

```js
payload:  { category: 'Transform' }   // or {} for every shortcut
response: { hotkeys: [
  { id: 'transform.undo', category: 'Transform', label: 'Undo transform',
    description: 'Undo the last selection transform', keys: 'ALT 101', defaultKeys: 'ALT 101',
    isCustom: false, allowInInput: false },
  /* … */ ] }
```

### hotkeys.run
Fire a shortcut's action by `id`, exactly as pressing its keys would (the
Console gets the same "⌨ label · combo" line). **Fire-and-forget:** the
response says the action was DISPATCHED, never that it finished or what it
did — most actions carry on asynchronously and report nothing back, so when a
result matters use the dedicated command instead (`selection.*`,
`colorRules.*`, `camera.*`, …). `ran: false` means the shortcut's own guard
blocked it right now (its panel or tool is not active); an unknown id is
`not-found`. Some shortcuts assume UI state — a selection, an open panel — and
silently do nothing without it, just as the key would.

```js
payload:  { id: 'transform.undo' }
response: { ran: true }
```

### animation.load
Load an animation document (`*.tdanim.json`, format `tredespace.animation`,
version 2). Validated strictly, before anything changes — a wrong type, an
unknown format, an older (version 1) or newer version is a `bad-payload`
error and nothing changes (animation mode stays as it was); overlay content
may not carry HTML or CSS, and images must be `data:` URIs. A good document
then replaces the open animation without asking — unsaved changes there are
lost. Animation mode is left first (animated items go back to rest); enter it
again with `animation.setMode`. Overlay designs whose version differs from
the viewer's library keep the library's copy and are listed in
`componentConflicts`.

```js
payload:  { doc: { format: 'tredespace.animation', version: 2, name: 'Pump skid', scenes: [{ name: 'Assembly', objects: [...], steps: [...] }] } }
response: { ok: true, errors: [], componentConflicts: [] }
```

### animation.get
The open animation document, with the overlay designs and themes it uses
embedded (what Save downloads).

```js
payload:  {}
response: { doc: { format: 'tredespace.animation', version: 2, name: 'Pump skid', scenes: [...], ... } }
```

### animation.setMode
Enter animation mode — `playback` (play only) or `author` — optionally on a
scene id, or leave it with `off` (every animated item returns to where it was;
animation mode never changes the scene). While presenting, `off` also brings
back the panels and ribbon the presentation replaced. `not-ready` when the
mode cannot start (no scene, no 3D view); an unknown scene id is
`not-found`.

```js
payload:  { mode: 'playback', scene: 's4f8k2' }
response: { ok: true }
```

### animation.present
Present an animation in one call: load `doc` first when given (exactly as
`animation.load` — a bad doc is `bad-payload`, and a `scene` it does not
have `not-found`, before anything changes), make `scene` the active scene
when given, enter playback and switch to the Present workspace — the 3D view
alone with the floating play bar (step title, previous / next step, play /
pause). `play: true` starts it at once; `ribbon: false` collapses the
ribbon. The workspace is the built-in preset, not the user's CTRL+F2 slot.
Presenting again while presenting keeps what the first one replaced. Leave
with `animation.setMode` `off` — the user's panels and ribbon come back, as
with the play bar's Close. `loaded` is the load report, or null without
`doc`. `not-ready` when the mode cannot start.

```js
payload:  { doc: { format: 'tredespace.animation', version: 2, name: 'Pump skid', scenes: [...] }, play: true }
response: { ok: true, loaded: { ok: true, errors: [], componentConflicts: [] } }

payload:  {}                       // present the open animation, paused
response: { ok: true, loaded: null }
```

### animation.setBookmarkButton
Show (or remove, with `button: null`) a SESSION-ONLY Bookmark button: a big
button in its own **Bookmark** section of the Animation ribbon. When the user
clicks it the viewer fires the unsolicited `animation.bookmark` event (see
Events) with the CURRENT animation attached — the host persists it and later
hands it back to `animation.present` (or `animation.load`). Never persisted:
a reload drops it until the host sets it again after `app.ready`.

```js
payload:  { button: { label: 'Bookmark', tooltip: 'Save this animation to the project' } }
response: { shown: true }

payload:  { button: null }        // remove the button
response: { shown: false }
```

### animation.play
Play the whole scene (no `scope`, or `{ kind: 'all' }`), a range, or one
step (`{ kind: 'step', step }` — it plays once and stops at the step's end,
even when the scene loops). It plays from the time slider when that is
inside the scope (and before its end), else from the scope's start.
`not-ready` while animation mode is off; an unknown step is `not-found`.

```js
payload:  { scope: { kind: 'range', from: 4, to: 12 } }   // or {} for everything
response: { ok: true }
```

### animation.pause / animation.continue
Pause at the current time; continue from a pause or from the end of a step
that pauses there. A camera the user moved goes back to the camera keys' view
on continue — unless the user switched Camera keys off (then it stays theirs
until switched on). `not-ready` while animation mode is off.

```js
payload:  {}
response: { ok: true }
```

### animation.seek
Move the time slider (seconds). Exact: any time shows the scene playing up to
it would. `not-ready` while animation mode is off.

```js
payload:  { time: 31.5 }
response: { ok: true }
```

### animation.listScenes
The scenes of the open animation, in file order, and which one is `active` —
the one the Timeline shows and Play plays. `duration` is in seconds (its last
key, step or callout end, or its pinned end). Works with animation mode off.

```js
payload:  {}
response: { active: 's4f8k2', scenes: [{ id: 's4f8k2', name: 'Assembly', duration: 90, steps: 12, objects: 34 }, { id: 'sm2k9x', name: 'Maintenance', duration: 40, steps: 5, objects: 6 }] }
```

### animation.setScene
Make a scene the active one — the one the Timeline shows and Play plays —
also with animation mode off. With the mode on, playback stops and the time
slider goes back to the scene's start; the scene's objects are captured
again (the other scene's are back where they belong). `animation.stateChanged`
reports the new `scene`. An unknown id is `not-found`.

```js
payload:  { id: 'sm2k9x' }
response: { ok: true, scene: 'sm2k9x' }
```

### animation.listSteps
The steps of the active scene in play order.

```js
payload:  {}
response: { steps: [{ id: 'st7k2m9q', name: 'Pump', text: 'Lower the pump onto the skid.', start: 4, end: 10.5, pauseAtEnd: true }] }
```

### animation.playStep
Play one step and stop at its end (even when the scene loops). `not-ready`
while animation mode is off; an unknown step is `not-found`.

```js
payload:  { id: 'st7k2m9q' }
response: { ok: true }
```

### animation.gotoStep
Jump to a step's start, paused there. `not-ready` while animation mode is
off; an unknown step is `not-found`.

```js
payload:  { id: 'st7k2m9q' }
response: { ok: true }
```

### animation.returnCamera
Blend the camera back to the camera keys' view after the user moved it (it
also switches Camera keys back on). `not-ready` while animation mode is
off.

```js
payload:  {}
response: { ok: true }
```

### animation.getState
The player's status, time slider, step, camera mode and settings.

```js
payload:  {}
response: { status: 'paused', mode: 'playback', scene: 's4f8k2', time: 12.4, duration: 90, step: 'st7k2m9q', camera: 'free', speed: 1, loop: false, pingPong: false }
```

## Transports

The envelope/commands above are TRANSPORT-AGNOSTIC — correlation ids do the
routing regardless of carrier. The app-side dispatcher should be written
against a tiny transport interface (`{ onMessage, send }`) so carriers can be
added without touching command handling. SDK request ids carry a random
per-instance prefix, so multiple clients on one shared carrier never collide.

- **postMessage (v1, this document).** iframe / `window.open`, any origin.
  Addressing is the window reference itself; origin allowlist as described;
  zero-copy `ArrayBuffer` transferables.
- **BroadcastChannel (planned, cheap).** For a viewer in a SEPARATE TAB.
  Same-origin only — host and viewer must be served from one origin (a
  portal on another domain cannot use this). Note this is stricter than
  same-origin alone: a page of the host's embedded INSIDE a cross-domain
  viewer is storage-PARTITIONED away from the host's own top-level page (it
  has a cross-site ancestor), so BroadcastChannel/localStorage/IndexedDB do
  not reach between them either — see "Host frames and storage partitioning"
  below. Pairing: the host mints a
  channel name `tredespace-<uuid>` and opens the viewer with
  `?apiChannel=tredespace-<uuid>`; both sides simply join that channel — the
  unguessable name doubles as the capability token, and no extra instance-id
  handshake is needed. No transferables (bytes are structured-clone copied
  once). `app.ready` is re-broadcast on the channel when the app joins.
  Estimated ~50 lines per side once the transport interface exists.
- **WebSocket (future, real scope — defer until a concrete backend case).**
  The viewer is a static client app: it can only connect OUT, so a host-run
  relay server is required. Config via `?apiWs=wss://…&apiToken=…`. Brings
  its own auth story (tokens at the relay), reconnect/heartbeat handling,
  and a binary framing decision for file bytes (JSON header frame + binary
  frame pair, or length-prefixed) — none of which the in-page transports
  need. Enables genuinely new scenarios (backend-driven review sessions,
  cross-machine control) — design it when one is actually wanted.

## Events (app → host, unsolicited)

Beyond request/response, the app emits unsolicited events: same envelope with
`id: null` (like `app.ready`). Delivery, in order:

- an event whose payload carries a `batchId` is progress for one command —
  it goes to the window that issued that command and nobody else;
- every connected client (any window that has sent a message — the SDK says
  `client.hello` on construction) gets it ONCE, at its exact origin, if its
  `events.subscribe` filter admits the type; `app.*` (ready / bye / error)
  always goes through. A client that never subscribed gets everything;
- the parent, the opener and the windows the viewer opened that have NOT
  sent anything yet get it the old way — once per allowed origin — so a
  host that only listens still hears everything.

So hosts work whether they host the viewer or are hosted by it, and a page
pays only for the events it listens to. SDK: `client.on(type, handler)` or
the typed helpers (`on` is typed by event name); `once(type)` for the next
one; handlers get the payload.

Two more types are raised by the SDK client itself and never cross
postMessage: `client.closed` (`onClosed`) and `relay.changed`
(`onRelayChanged`) — see "Windows you open: relaying the client".

### app.bye
The viewer is going away — see "Handshake". Payload `{ reason: 'unload' }`.
SDK: `onAppBye`; the matching reconnect hook is `onAppReady`.

```js
{ reason: 'unload' }
```

### app.error
The viewport failed while the API keeps working: WebGPU did not initialise
(`gpu-init`), the graphics device was lost (`gpu-lost`), or a recovery
attempt failed (`gpu-recovery`). Commands that need the renderer answer with
their own errors; SQL, assets and the bus are unaffected. After `gpu-lost`
the user is offered **Recover**, which remounts the viewport without a
reload; `app.info` says `gpu: 'failed'` until a remount succeeds (then
`'ok'`). A failed recovery (`gpu-recovery`) leaves a reload as the way back.
`app.ready` still fires and `ready()` still resolves — the API IS up — so a
page that connects late checks `app.info` rather than waiting for this.
SDK: `onAppError`.

```js
{ code: 'gpu-init', message: 'WebGPU is not available in this browser' }
```

### tree.select
The user selected a node — a row in the tree view (Hierarchy panel or its
search results) or an item picked by clicking the model in the viewport
(including ctrl+click toggles and digit+click level selects), or the
selection walked up / down the hierarchy with the U / P keys. The payload
carries the fullname plus every parent up to the root —
import folders first (`type: 'folder'`, each with its cumulative `path`), then
model hierarchy ancestors (`type: 'node'`) — enough for a host to mirror the
selection, look up its own metadata, or navigate.

```js
// item row
{ tredespace: 1, id: null, type: 'tree.select', ok: true, payload: {
    fullname: '/SITE/ZONE-1/PIPE-401',
    name: '/SITE/ZONE-1/PIPE-401',
    folder: false,                      // true when the node has children
    group: 'plant/area52',              // the import folder it lives in
    parents: [
      { name: 'plant',  type: 'folder', path: 'plant' },
      { name: 'area52', type: 'folder', path: 'plant/area52' },
      { name: '/SITE',        type: 'node' },
      { name: '/SITE/ZONE-1', type: 'node' },
    ],
} }
// folder row: fullname is the folder path, folder: true, parents = ancestor folders
```

SDK: `client.onTreeSelect((e) => …)` — returns an unsubscribe function.

### instance.changed
Fired after any host calls `instance.set` — every connected host (including
the setter) receives the full new object, so dialogs can adapt their behavior
to e.g. the selected project.

```js
{ tredespace: 1, id: null, type: 'instance.changed', ok: true,
  payload: { data: { project: 'P-42' } } }
```

SDK: `client.onInstanceChanged((e) => …)`.

### theme.changed
The viewer's theme switched — from ANY route: the Settings tab, the theme
hotkey, a `ui.theme` command, or another tab/window syncing its settings over.
Hosts and embedded apps use it to restyle in step with the viewer. SDK:
`onThemeChanged(handler)`.

```js
{ tredespace: 1, id: null, type: 'theme.changed',
  payload: { theme: 'dark' } }              // 'dark' | 'light'
```

### viewpoints.bookmark
The user clicked the host-configured bookmark button in the Viewpoints panel
(`viewpoints.setBookmarkButton`). The payload carries the button's `label`
and the CURRENT viewpoints config blob — persist it host-side; hand it back
via `viewpoints.set` to restore. SDK: `onViewpointsBookmark(handler)`.

```js
{ tredespace: 1, id: null, type: 'viewpoints.bookmark',
  payload: { label: 'Bookmark',
             config: { version: 1, viewpoints: [ … ] } } }
```

### dialog.changed
An external modal dialog or dock panel opened, was hidden or shown
(`ui.dialog.hide` / `.show`, modal dialogs only — the page stays mounted), was
renamed (`ui.dialog.rename`) or closed — by the ✕ on its title bar or tab,
`ui.close`, `ui.dialog.close`, a host replacing the app set, or a layout swap
that drops a panel — one event for every route. The payload is the dialog or
panel as `ui.dialogs` lists it (`kind` tells them apart) plus `state`, so a
host keeps its own list of open dialogs current without polling: `ui.dialogs`
for the snapshot, then this. The page inside receives it too (events reach
every embedded frame) and recognises itself by the `tdsDialogId` on its URL —
to pause work while hidden, say. Not its own `closed`, though: the page is
unmounted in the same task, before the message could be delivered. A page
that needs a last word asks for it with `ui.dialog.holdClose` (SDK
`onDialogClosing`): a close then posts `state: 'closing'` first and waits for
the page's `ui.dialog.releaseClose` (or a timeout) before unmounting it, while
the dialog or tab is already hidden. Persist as you go regardless — layout
swaps cannot wait. SDK: `onDialogChanged(handler)`, or
`onDialogChanged(handler, { self: true })` from inside a dialog to hear about
that dialog only.

```js
{ tredespace: 1, id: null, type: 'dialog.changed', ok: true,
  payload: { state: 'closed',        // 'opened' | 'hidden' | 'shown' | 'renamed' | 'closing' | 'closed'
             kind: 'dialog',         // or 'panel' — an external-app dock panel
             id: 'm3k9x-a1b2:0', tdsDialogId: '7f0c…-…', appId: 'm3k9x-a1b2',
             name: 'Report 42 — details', url: 'https://…/reports', hidden: false } }
```

### hotkeys.changed
The user rebound, reset or otherwise changed one or more shortcuts — the
Settings → Hotkeys panel, a keymap import, Reset all — and the payload lists
the affected ids. A host that shows the viewer's shortcuts in its own UI
re-reads them with `hotkeys.list` (the whole table, or just those ids) so its
tooltips keep matching the keys that actually work. SDK:
`onHotkeysChanged(handler)`.

```js
{ tredespace: 1, id: null, type: 'hotkeys.changed', ok: true,
  payload: { ids: ['transform.undo', 'transform.redo'] } }
```

### animation.stateChanged
The animation player changed status (`off`, `stopped`, `playing`, `paused`,
`waiting` — stopped at the end of a step that pauses there), its camera
(`follow` / `free`), the active `scene` (the user picked another, or
`animation.setScene`), or its time slider. Time updates are throttled to
about four per second, and the last one of a burst is always sent; a status,
camera or scene change is sent at once — pause, stop, leaving the mode
(`off`), the user taking the camera. `camera` turns `free` the moment the
user takes the camera (the player never takes it back on its own). SDK:
`onAnimationState(handler)`.

```js
{ tredespace: 1, id: null, type: 'animation.stateChanged', ok: true,
  payload: { status: 'playing', time: 12.4, step: 'st7k2m9q', camera: 'follow', scene: 's4f8k2' } }
```

### animation.stepStarted / animation.stepEnded
The step under the time slider changed — also when seeking. `index` is the
0-based position in the scene's step order (`animation.listSteps`).
SDK: `onAnimationStep(handler)` (one handler, `phase: 'started' | 'ended'`).

```js
{ tredespace: 1, id: null, type: 'animation.stepStarted', ok: true,
  payload: { id: 'st7k2m9q', name: 'Pump', index: 1 } }
```

### animation.ended
Playback reached the end of the scene (playing the whole scene — a step or a
range played to its end is not the end of the scene; `stateChanged` says
`stopped` then). SDK: `onAnimationEnded(handler)`.

```js
{ tredespace: 1, id: null, type: 'animation.ended', ok: true, payload: { scene: 's4f8k2' } }
```

### animation.bookmark
The user clicked the host-configured Bookmark button in the Animation ribbon
(`animation.setBookmarkButton`). The payload carries the button's `label`
and the CURRENT animation document as Save writes it (overlay designs and
themes embedded) — persist it host-side; `animation.present` with that `doc`
plays it back. SDK: `onAnimationBookmark(handler)`.

```js
{ tredespace: 1, id: null, type: 'animation.bookmark', ok: true,
  payload: { label: 'Bookmark',
             doc: { format: 'tredespace.animation', version: 2, name: 'Pump skid', scenes: [ … ], … } } }
```

## External app hosting (Settings → External)

Each configured app has: section/size/tooltip for its ribbon button, **Show in
Home** (the button sits on the HOME ribbon instead of External — for a tool the
user should see right away, like a project selector; it appears in one place,
not both) with a placement picker for which END of the Home ribbon its group
sits at (before the viewer's own groups, or after them), **Multiple instances**, **New window** (browser tab instead of a
panel — the tab keeps the viewer as `window.opener` and can drive it
directly, see "Windows you open"),
**Modal dialog** (centered overlay, movable by its title bar and resizable
from the bottom-right handle; the viewer's own loading/error/confirm dialogs
always layer above it), **Open on start** (e.g. a project selector), and a
**config JSON** field passed to the page as a stringified `?config=` URL
parameter. Multi-instance panels left open in the layout are restored on
reload as long as their app entry still exists.

A hosting page can additionally supply SESSION-ONLY entries through
`externalApps.set` — same fields, shown in the ribbon alongside the user's,
but never persisted and not editable in Settings (the tab notes how many are
host-set). The intended flow: embed the viewer → wait for `app.ready` → set
the apps for the current context.

**Trust.** Adding an app — in Settings or through `externalApps.set` — puts
its origin on the postMessage allowlist with the same rights as the hosting
page: the full command table (`sql.*`, `settings.*.set`, `externalApps.set`,
`assets.remove`, all of it) and every event. There is no per-app scoping; the
grant is the configuration step, so add an app the way you would install an
extension. The allowlist is per ORIGIN, not per URL — every page served from
that origin shares the grant, so avoid hosting a tool on an origin you share
with pages you do not control.

The config JSON doubles as the modal's initial-size source — `width` and
`height` accept px or % of the viewport (`{"width": "600px", "height": "60%"}`;
a bare number means px), defaulting to 70% × 70%. The rest of the object is
still delivered verbatim to the page.

### custom.event
A custom event another connected page posted with `custom.post`. Unlike the
viewer's own events it is NOT broadcast to every window: it goes only to the
subscribers it is for (see `custom.post`), each with its own origin as
`targetOrigin`. `from` is stamped by the viewer — filter on `from.origin` or
`from.kind` when only some senders should be trusted. `to` is the list the
sender addressed, or null for a broadcast. SDK: the handler given to
`customSubscribe`.

```js
{ event: 'row.pick', data: { tag: 'P-401', row: 12 },
  from: { id: 'c1', origin: 'https://portal.example.com', kind: 'parent', name: 'portal', subscribed: true },
  to: null }
```

### custom.clients.changed
Presence on the bus, sent to subscribers only: a client subscribed,
unsubscribed, renamed, or disconnected (bye, closed tab, removed panel). The
payload is the full list, as `custom.clients` returns it. SDK:
`onClientsChanged`; subscribe with `events: []` to receive only this.

```js
{ clients: [ { id: 'c1', origin: 'https://portal.example.com', kind: 'parent', subscribed: true }, … ] }
```

### Dialog identity and state (`tdsDialogId`)

Closing a panel or dialog unmounts its iframe; the next open is a fresh page
at the same URL, and the viewer tells it nothing about earlier opens. So every
panel and dialog page gets a `?tdsDialogId=<uuid>` on its URL: for a
single-instance app it is the SAME value every time that app opens in this
tab (close from the ✕ or `ui.dialog.close`, reopen from the ribbon — same id;
a viewer reload in the same tab keeps it too), for a `multiple` app it is fresh
per instance. Key your state by it and you know whether you are a reopen:

- **Your own storage** — the base sandbox includes `allow-same-origin`, so
  `sessionStorage` / `localStorage` work inside the page. They are partitioned
  under the viewer's site (the host's top page cannot see them), but every
  reopen in the same tab lands in the same partition: read
  `sessionStorage[tdsDialogId]` on load — present means reopened. Measured
  in Chrome 151 with a cross-site iframe under the viewer's exact `sandbox`
  attribute: remove the iframe and create it again in the same tab and the
  page finds its earlier `sessionStorage` value; a new tab starts empty
  (`localStorage` is visible in both).
- **The viewer's instance blob** — `instance.set` with `merge: true` under
  a key of your own on every change (not on close: `ui.close` unmounts you
  at once), `instance.get` on load. Visible to the host and to every embedded
  frame, gone with the viewer window.
- **Hide instead of close** — `ui.dialog.hide` / `.show` keep the iframe
  mounted; nothing to save at all.
- **A last word before unmount** — `ui.dialog.holdClose` (SDK
  `onDialogClosing(handler)`): a close then hides you at once but waits for
  your `ui.dialog.releaseClose` (or a timeout) before dropping the iframe, so
  a final save, or a `ui.dialog.close` of dialogs you opened, can run. Layout
  swaps do not wait, so this complements persisting as you go; it does not
  replace it.

The host reads the same value from `ui.dialogs` and from the
`externalApps.set` response of a dialog it opened, and every `dialog.changed`
event carries both identities — so a host that tracks open report dialogs
drops its entry the moment the user closes one, and a dialog page can
`ui.dialog.rename` itself by the id on its own URL.

### Iframe policy (Sandbox / Permissions)

Every panel and modal iframe carries the base policy
`sandbox="allow-scripts allow-same-origin allow-forms allow-downloads"` and
no `allow` attribute: the page runs on its own origin (its own site's cookies
and storage, and a real origin for the postMessage allowlist), submits forms
and downloads files, and gets no browser permission at all. Two per-app rows
of checkboxes — both empty by default, so an entry saved before they existed
behaves exactly as it always did — widen that:

- **Sandbox**: *Popups* (window.open / target=_blank open a normal tab —
  `allow-popups allow-popups-to-escape-sandbox`, since a popup that inherits
  the sandbox is useless for sign-in flows), *Modals* (alert / confirm /
  prompt / print), *Pointer lock*, and *Storage access*
  (`allow-storage-access-by-user-activation`: the page may ask the browser
  for its OWN unpartitioned cookies and storage through the Storage Access
  API, a browser prompt — see the partitioning section below). Top
  navigation is never offered: it would let a tool redirect the whole viewer
  to a page of its choosing.
- **Permissions** (the iframe `allow` attribute): camera, microphone,
  geolocation, fullscreen, clipboard read / write, autoplay, screen capture,
  passkeys (`publickey-credentials-get`), federated sign-in
  (`identity-credentials-get`), Web Share, picture-in-picture, payment. Two
  things to know before ticking one: the browser's permission prompt names
  the VIEWER's origin, not the page's, so a grant is a trust decision per
  app; and delegation chains — a viewer that is itself embedded can only
  pass on what its own host granted it in ITS `allow`.

What none of this changes: cross-frame DOM and storage access is governed by
the browser's same-origin policy, not by the sandbox. A page on another
origin can never read the viewer's document, localStorage or cookies whatever
is ticked — it reaches the viewer only through the postMessage API. The one
exception is a page on the **viewer's own origin** (a tool served under the
same host as a path-proxied viewer, say): with scripts and same-origin both
allowed it can read everything in the viewer window, and no sandbox option
changes that. The editor shows a warning on such an entry and
`externalApps.set` returns one; only add tools you fully trust there (the
bundled demo is exempt — it is the viewer's own code).

## Host frames and storage partitioning

A host page often ends up embedding the viewer, with the viewer embedding a
page of the HOST's back as an External-app panel or modal dialog. Those two
host pages are same-origin, but the browser puts them in **different storage
partitions**: the nested one has a cross-site ancestor (the viewer), so
`BroadcastChannel`, `localStorage` and IndexedDB do not reach between them.

Measured in Chrome 151 (A = the host's site, B = the viewer's site):

| chain | BroadcastChannel |
| --- | --- |
| A → A (no viewer in between) | works |
| A → viewer(B) → A | nothing arrives |
| A → viewer(B) → A, with the viewer's iframe `sandbox` attribute | nothing arrives |
| two A pages side by side inside viewer(B) | works |
| A → viewer(B) → A, Chrome `--disable-features=ThirdPartyStoragePartitioning` | works |

The sandbox attribute is not the cause (the viewer's external iframes carry
`allow-same-origin`, and adding or removing it changes nothing), and the
partitioning is not a permission the viewer can grant. The flag in the last
row is a browser-wide privacy setting — evidence of the cause, not a
deployment option.

What to do instead:

- **Between two of the host's pages inside the viewer** (two dialogs, or a
  dialog and a panel): they share one partition, so `BroadcastChannel` works
  between them directly.
- **Let the nested page ask the browser itself**: tick the app's *Storage
  access* sandbox option (or pass `sandbox: ['storage-access']` through
  `externalApps.set`) and the page may call `document.requestStorageAccess()`
  for its unpartitioned cookies and storage — a browser prompt, on a user
  gesture. It is the browser's mechanism, not the viewer's; test your SSO
  flow on it.
- **Nested page ↔ the host's top page**: `postMessage` is unaffected by
  partitioning — the nested page's `window.parent.parent` is the top page
  (validate `event.origin` on both ends). Or relay through the viewer with
  `instance.set` / the `instance.changed` event, which is one shared JSON blob
  per viewer window delivered to every embedded frame.
- **Serve the viewer from the host's own site** (a path, or a subdomain — a
  subdomain is same-*site*): no cross-site ancestor, so every same-origin
  mechanism works normally.
- **A tab or popup the host (or a nested page) opened**: it has no handle on
  the viewer at all — let its opener relay the API for it, next section.

## Windows you open: relaying the client

A host page — or a page of the host's running inside the viewer as a panel or
dialog — often opens a new tab or popup (`window.open`) that wants the viewer
too: a report in its own tab, a tool window next to the model. That window
holds no reference to the viewer, and it sits in a different storage partition
from a nested page anyway. The SDK's **relay** closes the gap: the new window
drives its *opener* with an unchanged client, and the opener forwards
everything to the viewer.

```js
// in the new window — same client, targeting the opener
const client = new TredespaceClient(window.opener, { targetOrigin: openerOrigin });
await client.ready();                          // answered by the relay
const r = await client.selectionSet(['/SITE/ZONE-1/PIPE-401']);
client.onTreeSelect((e) => …);                 // events arrive as well

// in the opener — the host's top page, or its panel inside the viewer
const win = window.open('https://portal.example.com/report.html');
const off = client.relay(win, { origin: 'https://portal.example.com' });
```

What passes through: every command with its result (the id the window chose
is kept, so several windows never collide — ids carry a random per-client
prefix), progress ticks, unsolicited events and `app.ready`. ArrayBuffer bytes
are re-transferred, so a large import is still zero-copy; everything else is
structured-cloned once more per hop. Measured on 8-column rows, that extra
copy is about 4 ms per 10 000 `sqlExecute` rows and 0.6 s per million —
`sqlSelect` / `sqlColor` move no rows and cost nothing extra. The relay works
the same from a page inside the viewer (its client targets `window.parent`;
give that External app the `popups` sandbox option, which lets the window
escape the sandbox), and a relayed window's client can relay again to windows
*it* opens.

**Trust.** The relayed window gets exactly the opener's API rights — the
viewer sees the opener's origin, not the window's — so `origin` is mandatory
and must be the window's concrete origin, never `'*'`: it filters what the
relay accepts from that window and is the targetOrigin of everything posted
back. Relay only to pages you would let use your own client.

**Lifecycle.** Both sides learn when a link ends instead of waiting on
timeouts:

- `relay.changed` (`onRelayChanged`, opener side, per relayed window):
  `connected` when the window's page constructed its client — again after
  every navigation, so an SSO round trip inside the window reconnects on its
  own; `disconnected` when that client disposed or its page is unloading
  (navigating or closing — the relay stays); `closed` when the window is gone,
  which drops the relay by itself.
- `client.closed` (`onClosed`, any client): its link ended — `disposed`
  (`dispose()` or the constructor signal), `relay` (the opener ended the relay
  with the returned function or `{ signal }`, disposed its client, or its page
  unloaded), `target` (the target window was found closed). Pending requests
  settle with a `transport` error first; nothing fires after it.

Window targets — an opener, a `window.open`ed viewer, a parent — and relayed
windows are checked for `closed` once a second; an iframe element target is
not, since the host owns that DOM and disposes the client itself. The chain
propagates: a viewer window closing under the host closes the host's client
(`target`), which tells every relayed window (`relay`).

Not needed for a tab the **viewer** opened (an External app with
`newWindow`): that tab keeps the viewer as its `window.opener` and drives it
directly — `new TredespaceClient(window.opener, { targetOrigin: viewerOrigin })`
with the origin from `document.referrer` — and receives events like any
host. It is a top-level page with first-party storage. The viewer only holds
such tabs in memory: after a viewer reload, reload the tab to reconnect.

Try it: the `/demo/` page's Relay section opens itself as a relayed tab
(`?popup=1`), from iframe mode or from a panel inside the viewer; the same
`/demo/?popup=1` URL configured as a tab-mode External app is a viewer-opened
tab — Settings → External → "Add Demos" adds exactly that as the **Tab**
preset (next to **Dialog**, the panel, and **Host**, a tab embedding its own
viewer).

The partitioning above is one symptom of a general rule: when the viewer is a
**cross-site** frame, everything the host opens *inside* it (External-app
panels, modal dialogs, popups) runs with a cross-site ancestor and inherits
third-party restrictions — partitioned storage, third-party cookie rules,
`BroadcastChannel` silence, stricter permission delegation. Sub panels that
work on your site standalone can then fail to open or lose their session.

The fix is to make the viewer **same-site**: serve it through your own
reverse proxy (a path, or a subdomain of your site) instead of framing
`tredespace.com` directly. Then your pages inside the viewer are first-party
again, `?apiOrigins=` is unnecessary (same-origin needs no allow-list), and
cookies/SSO on your domain reach your embedded panels. nginx example:

```nginx
location /tredespace/ {
    proxy_pass https://tredespace.com/;
    proxy_set_header Host tredespace.com;
    proxy_ssl_server_name on;
    proxy_ssl_name tredespace.com;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header "requested-by" "proxy";
}
```

and embed `https://your-site.example.com/tredespace/`. The build uses relative asset paths, so a sub-path like `/tredespace/` works as-is.

**Storage on a shared origin.** A path-proxied viewer shares the host site's
origin, and with it `localStorage` and OPFS. The viewer stays out of the
host's way: every key it writes is prefixed `tds:` (`tds:settings`,
`tds:layouts`, …), its OPFS lives in `stores.json`, `model_assets/`,
`sql_assets/`, `temp/`, `overlay_components.json`, `animation_draft.json`
(and the legacy `manual_assets/`), and its resets — Home → Wipe All, the
startup reset after a breaking change — touch only those. Older versions
used bare key names (`settings`, `viewer`, `layouts`, `hotkeys`, …) and
the wipe (then "Clear all local data") wiped the whole origin; a host page that lost a key of
such a name to the viewer was hit by exactly that. The old values are copied
under the new keys once and then left alone.

**Internal networks — this is not optional.** `tredespace.com` is a public
site. If your host application lives on an internal network, framing the
public viewer directly means every user's browser must reach the internet
for the viewer itself, and — worse — your internal panels then open *inside
a public-origin frame*: an internal app's `frame-ancestors` / `X-Frame-Options`
policy (rightly) refuses a public ancestor, its SSO cookies are scoped to the
internal domain and never arrive, and its API calls come from a third-party
context. Behind your proxy the viewer *is* an internal URL: the browser only
ever talks to your server (the server fetches `tredespace.com`, and can be the
one machine with outbound access), your frame-ancestor rules keep allowing
only your own domain, and the whole thing works on a network with no public
egress for clients. Model data was never at stake either way — the viewer
keeps files in the browser (OPFS) and uploads nothing — but the *application*
delivery and the security context of your panels are, and the proxy fixes
both.

**Development (host app on `localhost`).** The same applies while you
develop: a host page on `http://localhost:2080` that frames the public viewer,
which then opens *your* localhost panels/dialogs, asks a public origin to load
a **local** resource — Chrome and Edge block that (Private Network Access:
"public website → private/local network"), and the panel simply never opens.
Two ways out:

- **Proxy in dev too** — your dev server forwards a path to the viewer, so the
  viewer is `localhost` as well. Vite:

  ```js
  // vite.config.js of the HOST app
  server: {
    proxy: {
      '/tredespace': {
        target: 'https://tredespace.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/tredespace/, ''),
      },
    },
  },
  ```

  and embed `http://localhost:2080/tredespace/`.
- **Or relax the browser** for your own machine only: in `chrome://flags` /
  `edge://flags` search "private network" and disable the block on insecure
  private-network requests (the exact flag name moves between versions).
  That is a per-developer setting, never something to ask users to do.

**Versions.** A proxy always serves whatever `tredespace.com` currently ships
— you get every update, and every change. If you need to **lock a version**
(validation, regulated environments, a release train of your own), host the
viewer yourself: run your own container of a chosen build, or fork the
project — the proxy pattern is for staying current, not for pinning.

## Future (documented, not v1)

- `viewpoints.activate` — jump to one viewpoint from the host, to drive a
  presentation (`viewpoints.get` already returns the whole set to pick from).
- `export.glb` / `export.ifc` — return the exported bytes to the host
  instead of downloading.
- More events (`selection.changed`, `model.loaded`) — `tree.select` sets the
  pattern; `events.subscribe` already scopes delivery per client, so a new
  event costs nothing for the hosts that do not listen for it.

## Implementation notes

- One `window.addEventListener('message')` in `src/lib/messageApi/index.ts`
  (installed from the app startup effect): origin check (`transport.ts`) →
  envelope check → per-command payload validation in the per-domain
  `handlers*.ts` → call the existing action → post result. Async commands hold
  the same Web-Locks import lock the UI uses.
- `app.ready` fires from the app startup effect once the listener, kiosk
  and panel control are installed; the viewport boots in parallel —
  `app.info`'s `gpu` and the `app.error` event say how that went. Asset and
  store commands load their OPFS index on first use.
- Responses go to `event.source` (works for iframe parent AND `window.open`
  openers), `targetOrigin` = `event.origin`.
- The command surface reuses ONLY exported actions — no new state paths, so
  UI and API can never drift apart.

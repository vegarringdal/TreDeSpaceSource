import { createStore } from '@treDeSpaceUI/lib/createStore';
import type { NavGizmoStyle, SnapDotSet } from '../../lib/render/axisGizmo';
import type { TintSuppress } from '../../lib/render/frameLayout';
import type { BallClick, TopViewHeading } from '../../lib/render/gizmoSnap';
import { storageKey } from '../../lib/storageKeys';
import { DEFAULT_VRAM_BUDGET_MB, migrateVramBudget } from './vramBudget';

/**
 * Everything the WebGPU viewer renders with — mirrors Renderer.options plus
 * the projection. The viewport panel copies this into the renderer each frame;
 * the ribbon and Settings panel are the writers (via viewerActions).
 */
/** Sketch colour-from-mesh: off = paper + ink only, fill = mesh colours
 *  washed onto the paper, edges = the ink takes the mesh colour. */
export type SketchColorMode = 'off' | 'fill' | 'edges';

export interface ViewerState {
  orthographic: boolean;
  /** Cull+draw via vertex pulling (core WebGPU, no MDI flag needed). */
  vertexPull: boolean;
  // rendering
  meshletVis: boolean;
  pxCut: number; // 0 = off; pixels, applied while the camera moves
  pxCutEnabled: boolean;
  /** Always-on floor for the pixel cut (px, 0 = off): meshlets whose projected
   *  radius stays under this are dropped even with the camera at rest — a
   *  sub-pixel cluster cannot be seen, and skipping them bounds what a mass
   *  unhide can throw at one frame. `protectDist` shields near geometry. */
  pxCutAlways: number;
  /** Max meshlets the occlusion pass may newly draw in ONE frame (0 = no cap).
   *  A mass unhide makes everything visible against an empty HiZ, which is the
   *  heaviest frame the renderer can produce; the cap spreads it over a few
   *  frames instead, each one cheaper than the last as the HiZ fills in.
   *  Default 175 000 — a normal camera move never reaches it. */
  newMeshletCap: number;
  /** CEILING on the frames kept rendering after everything settles (the
   *  camera stops, a state change lands) so geometry the cap deferred can
   *  finish arriving. Normally the renderer stops long before it: the cull
   *  reports when its second pass drew nothing new, and that fixed point ends
   *  the window. This bounds the case where that count never reaches zero.
   *  Accumulation (AA) frames count toward it, never on top of it. 0 = off. */
  settleFrames: number;
  protectDist: number;
  /** pick threshold %: items at/above are clickable; below pass through (Shift inverts) */
  pickOpacityPct: number;
  fastAA: boolean; // accumulation TAA
  msaa4x: boolean;
  freezeCull: boolean;
  /** Cull upgrade (DESIGN.md › Animation): rigid-transformed and animated meshlets
   *  keep the cone + HZB occlusion tests instead of always drawing in-frustum. */
  cullMoved: boolean;
  /** Before the GPU cull, test each model's box on the CPU and leave models
   *  that are off-screen or clipped away out of both cull passes. Off by
   *  default: it costs a little CPU per model every culled frame. */
  modelCullSkip: boolean;
  /** Let a second frame start on the GPU before the last one finished:
   *  smoother when the GPU is the limit, one frame more input latency and
   *  more GPU load. Off by default. */
  twoFramesInFlight: boolean;
  /** Draw the vertex-pull path with CPU-side counts instead of indirect draws
   *  (and never multi-draw indirect), for GPU drivers that hang on them. New
   *  geometry shows one frame later; outlines fall back to the tint. */
  avoidIndirect: boolean;
  /** Render scale (canvas px per CSS px). Ignored when useDevicePixelRatio. */
  pixelRatio: number;
  /** Follow window.devicePixelRatio instead of the fixed pixelRatio. */
  useDevicePixelRatio: boolean;
  /** Smart render scale (overrides both fields above): mobile devices render
   *  at 1 (integer-DPR upscale stays uniform), desktops at the native device
   *  pixel ratio — fractional Windows scaling (125/150%) otherwise shreds the
   *  1px edge lines. */
  smartPixelRatio: boolean;
  // edges
  geoEdges: boolean;
  itemEdges: boolean;
  /** Sketch mode: white background, black edge lines only (technical drawing). */
  sketch: boolean;
  // sketch mode's OWN edge tuning (replaces the normal edge params while on)
  sketchEdgeColor: string;
  sketchFadeExp: number;
  sketchDepthThr: number;
  sketchNormalThr: number;
  // view cube (gizmo cube) colors — sketch mode has its own set
  cubeFaceColor: string;
  cubeLineColor: string;
  cubeTextColor: string;
  cubeHoverColor: string;
  sketchCubeFaceColor: string;
  sketchCubeLineColor: string;
  sketchCubeTextColor: string;
  sketchCubeHoverColor: string;
  // navigation gizmo (Settings → Gizmo → Navigation gizmo)
  /** Which gizmo the viewport shows; a right-click or long-press on it switches. */
  gizmoStyle: NavGizmoStyle;
  /** Clicking an axis ball: view from that side (as the cube), or look toward it. */
  gizmoBallClick: BallClick;
  /** The axis balls' 45° snap dots: sides + iso corners (12), or all 20. */
  gizmoSnapDots: SnapDotSet;
  /** Heading after a straight-down/up snap: keep it, model +Y up, or true north up. */
  topViewHeading: TopViewHeading;
  /** True north, degrees clockwise from the model's +Y (BACK) seen from above. */
  northAngle: number;
  /** The cube's true-north marker, off by default (the axis balls never show north). */
  gizmoNorthMarker: boolean;
  /** The see-through sphere behind the axis balls: its colour ('#rrggbb')… */
  gizmoBallsBgColor: string;
  /** …and its opacity in percent (0 = no sphere). */
  gizmoBallsBgOpacity: number;
  /** Size of the editing gizmos' handles (transform, clip box / shape, clip
   *  planes) in percent of the default; they keep this size on screen at
   *  every zoom. */
  editGizmoSize: number;
  /** Colour of the dashed guide line an editing arrow or square shows while
   *  hovered or dragged — the line it moves along ('#rrggbb'). */
  editGizmoGuideColor: string;
  edgeColor: string; // hex, e.g. "#000000"
  fadeExp: number;
  depthThr: number;
  normalThr: number;
  whiteOnDark: boolean;
  darkThr: number;
  /** Render PURE-black material colours as grey, for RENDERING only — a
   *  black surface shows no shading. Only exact black is touched; other dark
   *  colours, exports and the cooked colours are untouched, and user colour
   *  overrides are never lifted. */
  darkLift: boolean;
  /** The grey level (percent luma) black is rendered at. */
  darkLiftPct: number;
  // separate edge tuning for meshes with AUTHORED normals (smooth shading)
  smoothFadeExp: number;
  smoothDepthThr: number;
  smoothNormalThr: number;
  /** Edge lines on flat-shaded meshes (global category switch). */
  flatMeshEdges: boolean;
  /** Edge lines on meshes with authored normals (global category switch). */
  smoothMeshEdges: boolean;
  /** Sketch mode honors the edge-off switches (default: sketch always draws). */
  sketchRespectsEdgesOff: boolean;
  /** sketch colour-from-mesh: 'fill' washes surfaces onto the paper — coloured
   *  ones with their hue, colourless ones with their own grey level (black
   *  floored to a dark grey) — while 'edges' draws the ink in the mesh colour
   *  and leaves colourless meshes on plain paper + ink */
  sketchColorMode: SketchColorMode;
  /** 'fill' mode: how far the paper moves from white toward the surface hue,
   *  in percent (0 = plain paper, 100 = the hue at full strength). */
  sketchFillPct: number;
  // ambient occlusion
  aoMode: 0 | 1 | 2; // off / motion / static
  aoRadius: number;
  aoStrength: number;
  aoSlices: number;
  aoSamples: number;
  // lighting (native LightingSettings)
  ambientColor: string;
  ambientIntensity: number;
  headlightColor: string;
  headlightIntensity: number;
  // sketch mode's OWN lighting — the paper look usually wants a flatter
  // light than the shaded scene (swapped in like the sketch edge tuning)
  sketchAmbientColor: string;
  sketchAmbientIntensity: number;
  sketchHeadlightColor: string;
  sketchHeadlightIntensity: number;
  // outline effect (three.js OutlinePass style: selection + hover)
  /** Outline the item under the cursor (throttled hover picks). */
  outlineHover: boolean;
  /** How a selection is shown: color tint, outline, or both. */
  selectionStyle: 'tint' | 'outline' | 'both';
  outlineStrength: number; // edge intensity 0-10
  outlineGlow: number; // 0-1 wide soft glow
  outlineHiddenWhenStill: boolean; // hidden (occluded) outline part only while the camera is still
  outlineThickness: number; // blur radius 1-4 px
  outlinePulse: number; // pulse period seconds, 0 = off
  outlineVisibleColor: string; // hex
  outlineHiddenColor: string; // hex — occluded part of the silhouette
  // rendering misc
  bgColor: string;
  selectionColor: string;
  /** transient: where the selection tint is held back — on colored items
   *  after a color apply, on every item after a reset with showSelAfterReset
   *  off. Any new selection sets it back to 'none'. */
  tintSuppress: TintSuppress;
  /** Selection Color ribbon › Reset › Show Sel: false = resetting colors /
   *  opacity, unhiding, Clear All and color undo / redo leave the selected
   *  items in their own color instead of the selection tint. */
  showSelAfterReset: boolean;
  /** false = alpha hash (converges under TAA), true = unsorted blend pass */
  transparencyBlend: boolean;
  /** Blend variant: items set transparent render SOLID, as a backdrop behind
   *  everything opaque — the transparency itself goes away and what is left
   *  opaque always stands in front (the "ghosted context" look). */
  transparencyBackdrop: boolean;
  /** Background mode: how far (%) a backdrop item's colour moves toward the
   *  canvas background — 0 keeps its own colour, 100 is a flat silhouette. */
  backdropFadePct: number;
  /** transient: any opacity overrides exist (worker-reported) */
  hasTransparency: boolean;
  /** TAA/AO accumulation target */
  aaSamples: number;
  /** Render-loop FPS cap (frames per second). */
  fpsLimit: number;
  /** The VRAM budget's switch (off by default: everything loads at full
   *  detail, nothing swaps). Readers take the budget through `vramBudgetMb`. */
  vramBudgetOn: boolean;
  /** The budget's ceiling in MB while `vramBudgetOn`. Over it, the residency
   *  manager demotes far models to their coarse variant (or unloads legacy
   *  assets) while the camera is idle; under it, it promotes them back. */
  maxVramMb: number;
  /** How aggressively the VRAM budget swaps: pacing preset for idle delay,
   *  swap rate, and re-swap cooldowns. */
  vramSwapSpeed: 'relaxed' | 'normal' | 'fast';
  /** Debug: draw each tracked zone's visible-bounds box colored by residency
   *  (green full / purple mixed / orange coarse / red unloaded / blue swapping). */
  vramDebugBoxes: boolean;
  /** Budget cut: items with every extent below this (meters) AND farther than
   *  vramCutDistM are dropped from budget packs entirely (0 = off). */
  vramCutSizeM: number;
  /** Budget cut: distance (meters) beyond which tiny items are dropped. */
  vramCutDistM: number;
  /** Budget cut: drop hidden items from budget packs (frees their VRAM for
   *  visible detail; they re-pack in on unhide). */
  vramDropHidden: boolean;
  /** Clip test for "is this zone seen": the zone's box itself with the clip
   *  shapes combined (as the model-level cull skip does) instead of the
   *  sphere around it, so long zones that miss a slice box lose detail too.
   *  Off by default (the sphere test is the long-standing behaviour). */
  vramBoxClip: boolean;
  /** Small top-right viewport chip showing what the VRAM budget is doing
   *  (optimizing / settled / waiting) while a budget is active. */
  vramActivityHud: boolean;
  /** While a swap burst is landing, render single-sample frames (no TAA
   *  history, no AO) and converge once at the end — instead of converging a
   *  picture every commit throws away. Aliased edges for the burst's seconds. */
  vramHoldAccum: boolean;
  /** First-load view frames the v8 percentile dense bounds (not the full AABB). */
  fitDense: boolean;
  /** On-screen move joystick in the viewport corner (tablet use). */
  touchPads: boolean;
  /** Joystick centre position as a % of the viewport (0 = left/top). */
  joystickX: number;
  joystickY: number;
  debugBuf: 0 | 1 | 2 | 3 | 4 | 5; // off/normal/depth/item id/edge/ao
  // stats
  showStats: boolean;
  /** stat row keys (statsRows.ts) the viewport overlay leaves out — every
   *  row shows by default; unticked in Settings → Stats */
  statsHidden: string[];
  /** dark backdrop behind the overlay text so it reads over bright models */
  statsBackdrop: boolean;
  /** measure per-pass GPU times with timestamp-query (Stats tab) */
  gpuTimings: boolean;
  /** verbose performance tracing to the Console (Stats tab) — dev diagnostic */
  trace: boolean;
  // hierarchy
  /** Hierarchy tree: what sits below the zones (model level 3 and deeper)
   *  in the model file's own order instead of A–Z. Folders, sites and zones
   *  stay A–Z. */
  treeModelOrder: boolean;
}

export const initialViewerState: ViewerState = {
  orthographic: false,
  vertexPull: true,
  meshletVis: false,
  pxCut: 6,
  pxCutEnabled: true,
  pxCutAlways: 1,
  newMeshletCap: 175_000,
  settleFrames: 20,
  protectDist: 15,
  pickOpacityPct: 10.1,
  fastAA: false,
  msaa4x: true,
  freezeCull: false,
  cullMoved: false,
  modelCullSkip: false,
  twoFramesInFlight: false,
  avoidIndirect: false,
  pixelRatio: 1,
  useDevicePixelRatio: false,
  smartPixelRatio: true,
  geoEdges: true,
  itemEdges: true,
  sketch: false,
  sketchEdgeColor: '#000000',
  sketchFadeExp: 0.1,
  sketchDepthThr: 0.075,
  sketchNormalThr: 0.25,
  cubeFaceColor: '#2f3641', // the cube's original palette (once hard-coded in the view-cube shader)
  cubeLineColor: '#4d5665',
  cubeTextColor: '#c9cfd8',
  cubeHoverColor: '#4a6d9c',
  sketchCubeFaceColor: '#ffffff', // paper look to match the sketch background
  sketchCubeLineColor: '#000000',
  sketchCubeTextColor: '#333333',
  sketchCubeHoverColor: '#9e9e9e',
  gizmoStyle: 'balls',
  gizmoBallClick: 'viewFrom',
  gizmoSnapDots: 'iso',
  topViewHeading: 'keep',
  northAngle: 0, // plant convention: +Y is north (RVM keeps its axes)
  gizmoNorthMarker: false, // opt-in per project: north means nothing on a boat
  editGizmoSize: 100,
  editGizmoGuideColor: '#9ca3af',
  gizmoBallsBgColor: '#ffffff', // a faint whitish sphere behind the axis balls
  gizmoBallsBgOpacity: 15,
  edgeColor: '#000000',
  fadeExp: 0.3,
  depthThr: 0.01,
  normalThr: 0.25,
  whiteOnDark: true,
  darkThr: 0.07,
  darkLift: true,
  darkLiftPct: 50,
  smoothFadeExp: 0.3,
  smoothDepthThr: 0.01,
  smoothNormalThr: 0.25,
  flatMeshEdges: true,
  smoothMeshEdges: true,
  sketchRespectsEdgesOff: false,
  sketchColorMode: 'off',
  sketchFillPct: 100,
  // AO off by default: the at-rest accumulation tail is a real cost on weak
  // GPUs (queued full-detail frames delay the next camera move)
  aoMode: 0,
  aoRadius: 0.8,
  aoStrength: 0.15,
  aoSlices: 6,
  aoSamples: 6,
  ambientColor: '#ffffff',
  ambientIntensity: 0.3,
  headlightColor: '#ffffff',
  headlightIntensity: 0.65,
  sketchAmbientColor: '#ffffff',
  sketchAmbientIntensity: 0.3,
  sketchHeadlightColor: '#ffffff',
  sketchHeadlightIntensity: 0.65,
  outlineHover: false,
  selectionStyle: 'tint',
  outlineStrength: 3,
  outlineGlow: 0,
  outlineHiddenWhenStill: true,
  outlineThickness: 1,
  outlinePulse: 0,
  outlineVisibleColor: '#ffffff',
  outlineHiddenColor: '#190a05', // three.js OutlinePass default
  bgColor: '#393939',
  selectionColor: '#2233ff', // dark blue, a touch brighter than pure blue
  showSelAfterReset: true,
  tintSuppress: 'none',
  transparencyBlend: true,
  transparencyBackdrop: false,
  backdropFadePct: 70,
  hasTransparency: false,
  aaSamples: 32,
  fpsLimit: 30,
  vramBudgetOn: false,
  maxVramMb: DEFAULT_VRAM_BUDGET_MB,
  vramSwapSpeed: 'fast', // shortest idle wait — the budget is only on when it is needed
  vramDebugBoxes: false,
  vramCutSizeM: 0.5,
  vramCutDistM: 200,
  vramDropHidden: true,
  vramBoxClip: false,
  vramActivityHud: true,
  // on: a budget is only ever set on GPUs where a 32-sample re-convergence
  // per commit is the expensive part of "optimizing"
  vramHoldAccum: true,
  fitDense: true,
  touchPads: false,
  joystickX: 10, // left side, vertically centred by default
  joystickY: 50,
  debugBuf: 0,
  showStats: false, // stats live in Settings → Stats; overlay is opt-in
  statsHidden: [],
  statsBackdrop: true,
  gpuTimings: false,
  trace: false,
  treeModelOrder: false,
};

// persist the viewer/render settings so edits survive a refresh. Transient
// runtime flags AND per-session view modes (camera projection, sketch) are
// excluded from the saved copy: sessions always start perspective/non-sketch,
// and keeping them out lets two instances' persisted blobs converge to
// identical strings — the cross-tab sync's no-echo invariant depends on that
// (differing blobs ping-pong storage events and fight e.g. color-picker drags).
const VIEWER_KEY = storageKey('viewer');
const TRANSIENT: (keyof ViewerState)[] = ['hasTransparency', 'tintSuppress', 'orthographic', 'sketch'];

function loadViewer(): ViewerState {
  try {
    const raw = localStorage.getItem(VIEWER_KEY);
    if (raw) {
      // camera mode and sketch are per-SESSION view states, not settings: a
      // fresh page always starts perspective with sketch off (a persisted
      // sketch=true on an empty scene is just a confusing white screen)
      return {
        ...initialViewerState,
        ...(migrateVramBudget(JSON.parse(raw)) as Partial<ViewerState>),
        orthographic: false,
        sketch: false,
      };
    }
  } catch {
    // fall back to defaults on a corrupt value
  }
  return initialViewerState;
}

export const viewerState = createStore<ViewerState>(loadViewer());

viewerState.subscribe(() => {
  try {
    const s: Record<string, unknown> = { ...viewerState.get() };
    for (const k of TRANSIENT) {
      delete s[k];
    }
    localStorage.setItem(VIEWER_KEY, JSON.stringify(s));
  } catch {
    // storage unavailable — non-fatal
  }
});

export function useViewer(): ViewerState {
  return viewerState.use();
}

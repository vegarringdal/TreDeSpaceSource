// Clip gizmo overlay: screen-space handles + 2D hit testing + ray math, the
// same interaction model as the vendored transform-gizmo in the native
// project (rendered as SVG on top of the viewport, like the view cube).
//
// Tools:
//   box "move"   — 3 axis arrows (box-LOCAL axes); drag translates.
//   box "scale"  — 3 square handles (local axes); drag scales symmetrically.
//   box "rotate" — 3 rings (local axes); drag sweeps an angle in the ring
//                  plane and composes onto the box quaternion. Shift = 15°.
//   plane tool     — ONE tool for the clipping planes, where the enabled
//                    planes meet: a dotted arrow per plane along its normal
//                    (moves that cut) and solid arrows along the directions
//                    no plane crosses (slide the tool, no cut moves). With a
//                    plane in Rotate mode: 3 world-axis rings turning it.
//   selection      — arrows / rings / squares along the frame it is given
//                    (the object's own axes in Local, the model's in World);
//                    pivot placement adds rings that turn the pivot axes.
//   axes           — display-only axis lines (the Transform Objects list).
//
// Hovering a handle (or dragging it) dims every other handle, so the one
// that will move is plain to see; an arrow or square also shows the guide
// line it moves along (its colour is a setting). Arrows, rings and squares keep ONE size
// on screen at any zoom (HANDLE_PX × the Settings size); only the face and
// cylinder handles sit on the shape itself, as they resize it.

import { m4AboutPoint, m4AxisRotate, m4AxisScale, m4Translate } from '../math/m4';
import { projectToScreen } from '../math/project';
import { type Quat, quatAxes, quatFromAxisAngle, quatMul, quatNormalize, quatRotate, type V3 } from '../math/quat';
import type { Renderer } from '../render/renderer';

const WORLD_AXES: V3[] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
const AXIS_COLORS = ['#ef4444', '#22c55e', '#3b82f6'];
const RING_SEGS = 48;
/** How far the white halo extends beyond every line and handle, in px. */
const HALO_PX = 1.5;
const SNAP = (15 * Math.PI) / 180;
/** Opacity of the handles other than the hovered / dragged one. */
const DIM_OPACITY = 0.35;
/** Pivot-placement rings sit inside the arrows, as a share of their length. */
const PIVOT_RING_SHARE = 0.65;
/** Display-only axes, as a share of the handle length. */
const SHOWN_AXES_SHARE = 0.8;
/** Handle length on screen at size 100 %, in CSS px — the same at every
 *  zoom, for every gizmo; Settings → Gizmo → Edit handles scales it. */
const HANDLE_PX = 80;
/** The turning plane's normal line, as a share of the handle length. */
const PLANE_NORMAL_SHARE = 1.25;
/** The guide line's colour until Settings gives one. */
const DEFAULT_GUIDE_COLOR = '#9ca3af';
/** The plane tool's solid (slide) arrows — no plane's colour. */
const FREE_ARROW_COLOR = '#64748b';
/** Guide line: samples either side of the handle's origin, and their spacing
 *  as a share of the handle length (the line runs off screen both ways). */
const GUIDE_SAMPLES = 32;
const GUIDE_STEP_SHARE = 1.5;
/** Handle-size factor limits (Settings value / 100). */
const MIN_SIZE = 0.5;
const MAX_SIZE = 3;

/** Elements of one handle (or one plain mark when `key` is null), so the
 *  handles that are not hovered can be dimmed together. */
type Part = { key: string | null; svg: string };

/** The clipping planes' shared tool (DESIGN.md › Clipping planes › Plane tool). */
export interface PlaneTool {
  /** Where the enabled planes meet — the tool's origin. */
  point: V3;
  /** Dotted arrows, one per plane whose Gizmo toggle is on, along its
   *  normal: dragging moves that plane through the new point. */
  arrows: { normal: V3; color: string; onMove(point: V3): void }[];
  /** Solid arrows along the directions no plane crosses: dragging slides
   *  the tool to the new point, no cut moves. */
  free: V3[];
  onSlide(point: V3): void;
  /** The plane in Rotate mode: world-axis rings at `point` turn its
   *  normal (the arrows are then empty). */
  rotating: { normal: V3; color: string; onRotate(elDeg: number, azDeg: number): void } | null;
}

/** A line a handle moves along — drawn while it is hovered or dragged. */
type Guide = { origin: V3; dir: V3 };

export interface GizmoTargets {
  box: {
    /** 'faces' = six per-face handles; 'cylinder' = the three special
     *  handles of a cylinder: one diameter handle on the surface (local X,
     *  symmetric) plus top / bottom face handles on local Z (one end only). */
    mode: 'move' | 'scale' | 'rotate' | 'faces' | 'cylinder';
    center: V3;
    size: V3;
    rotation: Quat;
    onChange(center: V3, size: V3): void;
    onRotate(rotation: Quat): void;
  } | null;
  /** The clipping planes' shared tool, or null when none shows one. */
  planeTool: PlaneTool | null;
  /** Selection transform gizmo at the selection center, along the axes of
   * `rotation` (the object's own in Local, identity = the model's). Drags
   * produce a GROUP matrix: onDrag previews it live (model_global), onCommit
   * bakes it into the items' committed transforms on release. 'pivot' mode
   * shows placement arrows instead — the matrix is a pure translation the
   * caller applies to the pivot point, nothing moves geometry — plus, when
   * `onTurnAxes` is given, rings that turn the pivot axes (`rotation`). */
  sel: {
    mode: 'move' | 'rotate' | 'scale' | 'pivot';
    center: V3;
    rotation: Quat;
    onDrag(group: Float32Array): void;
    onCommit(group: Float32Array): void;
    onTurnAxes?(rotation: Quat): void;
  } | null;
  /** Display-only axes (no handles): objects whose axes the Transform
   *  Objects list shows. */
  axes: { center: V3; rotation: Quat }[];
}

function sub(a: V3, b: V3): V3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function add3(a: V3, b: V3, s = 1): V3 {
  return [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
}
function dot(a: V3, b: V3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function cross(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** Param of the closest point on line (o, d) to a ray (ro, rd). */
function closestAxisParam(o: V3, d: V3, ro: V3, rd: V3): number {
  const w0 = sub(o, ro);
  const a = dot(d, d);
  const b = dot(d, rd);
  const c = dot(rd, rd);
  const e = dot(rd, w0);
  const f = dot(d, w0);
  const denom = a * c - b * b;
  if (Math.abs(denom) < 1e-9) {
    return 0;
  }
  return (b * e - c * f) / denom;
}

/** White halo copies of one part's elements: the same geometry HALO_PX
 *  wider on every side, drawn under everything so coloured handles and axis
 *  lines read on a dark model, a white sketch and a same-coloured pipe
 *  alike. Hit-only elements (transparent strokes) get none, nor does
 *  anything marked `data-plain` — the grey guide line along an active drag
 *  axis, which haloed as well got heavy. The copies carry no handle id or
 *  pointer style. */
function haloParts(part: string): string[] {
  const out: string[] = [];
  for (const raw of part.split('/>')) {
    const el = raw.trim();
    if (!el || el.includes('stroke="transparent"') || el.includes('data-plain')) {
      continue;
    }
    const sw = /stroke-width="([\d.]+)"/.exec(el);
    const width = (sw ? Number(sw[1]) : 0) + HALO_PX * 2;
    const base = el
      .replace(/ data-h="[^"]*"/, '')
      .replace(/ style="[^"]*"/, '')
      .replace(/ opacity="[^"]*"/, '')
      .replace(/ stroke-width="[^"]*"/, '')
      .replace(/ stroke="[^"]*"/, '')
      .replace(/ fill="(?!none")[^"]*"/, ' fill="#fff"');
    out.push(`${base} stroke="#fff" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" />`);
  }
  return out;
}

/** Ray/plane intersection point (plane through `o` with normal `n`). */
function rayPlane(ro: V3, rd: V3, o: V3, n: V3): V3 | null {
  const denom = dot(rd, n);
  if (Math.abs(denom) < 1e-6) {
    return null;
  }
  const t = dot(sub(o, ro), n) / denom;
  if (t < 0) {
    return null;
  }
  return add3(ro, rd, t);
}

type Drag =
  | {
      kind: 'move' | 'scale' | 'pmove' | 'pslide';
      /** pmove: index into planeTool.arrows */
      axis: number;
      startParam: number;
      startCenter: V3;
      startSize: V3;
      axisDir: V3;
    }
  | { kind: 'face'; axis: number; dir: 1 | -1; startParam: number; startCenter: V3; startSize: V3; axisDir: V3 }
  | {
      kind: 'rotate' | 'protate';
      axis: number;
      ringCenter: V3;
      ringNormal: V3;
      startVec: V3;
      startRotation: Quat;
      startNormal: V3;
    }
  | {
      kind: 'smove' | 'sscale';
      axis: number;
      startParam: number;
      startCenter: V3;
      axisDir: V3;
      radius: number;
      last: Float32Array | null;
    }
  | { kind: 'srotate'; axis: number; ringCenter: V3; ringNormal: V3; startVec: V3; last: Float32Array | null }
  | { kind: 'paxes'; axis: number; ringCenter: V3; ringNormal: V3; startVec: V3; startRotation: Quat };

export class ClipGizmo {
  private svg: SVGSVGElement;
  private drag: Drag | null = null;
  /** handle id (`data-h`) of the drag in progress / under the pointer */
  private dragKey: string | null = null;
  private hoverKey: string | null = null;
  /** pointer id owning the current drag (-1 = none) — other pointers are ignored */
  private dragPointer = -1;
  /** handle size multiplier: 2 on coarse-pointer (touch) devices, where a
   *  12 px handle is ~2 mm of glass */
  private readonly hit: number;
  /** Settings → Gizmo → Edit handles size (1 = 100 %) */
  private size = 1;
  /** Settings → Gizmo → Edit handles guide line colour */
  private guideColor = DEFAULT_GUIDE_COLOR;
  /** The line each arrow / square handle moves along, rebuilt every update
   *  — the hovered one's is drawn. */
  private guides = new Map<string, Guide>();
  private host: HTMLElement;
  private renderer: Renderer;
  private targets: () => GizmoTargets;

  constructor(host: HTMLElement, renderer: Renderer, targets: () => GizmoTargets) {
    this.host = host;
    this.renderer = renderer;
    this.targets = targets;
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    // touch-action:none — without it the browser takes a finger drag on a
    // handle as a scroll after a few pixels and cancels the pointer
    this.svg.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:6;touch-action:none;';
    // editing handles, not content: video frames leave them out
    this.svg.dataset.uiChrome = '1';
    host.appendChild(this.svg);
    this.hit = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 2 : 1;

    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointermove', this.onHover);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
  }

  /** Handle size factor (Settings → Gizmo → Edit handles, 1 = 100 %). */
  setSize(size: number) {
    this.size = Number.isFinite(size) ? Math.min(MAX_SIZE, Math.max(MIN_SIZE, size)) : 1;
  }

  /** Guide line colour (Settings → Gizmo → Edit handles); anything but a
   *  '#rgb' / '#rrggbb' hex keeps the default. */
  setGuideColor(color: string) {
    this.guideColor = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color) ? color : DEFAULT_GUIDE_COLOR;
  }

  /** Handle dot / square size factor: bigger on touch, and the Settings size. */
  private get handleScale(): number {
    return this.hit * this.size;
  }

  /** True while a handle drag is in progress (any target). */
  get dragging(): boolean {
    return this.drag !== null;
  }

  dispose() {
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointermove', this.onHover);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onUp);
    this.svg.remove();
  }

  private toScreen(p: V3): [number, number] | null {
    const r = this.host.getBoundingClientRect();
    return projectToScreen(this.renderer.viewProjMatrix, r.width, r.height, p);
  }

  private localXY(e: PointerEvent): [number, number] {
    const r = this.host.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  /** Signed angle swept from the drag-start vector in the ring plane. */
  private ringAngle(d: { ringCenter: V3; ringNormal: V3; startVec: V3 }, e: PointerEvent): number | null {
    const [mx, my] = this.localXY(e);
    const ray = this.renderer.screenRay(mx, my);
    if (!ray) {
      return null;
    }
    const p = rayPlane(ray.origin, ray.dir, d.ringCenter, d.ringNormal);
    if (!p) {
      return null;
    }
    const v = sub(p, d.ringCenter);
    let angle = Math.atan2(dot(cross(d.startVec, v), d.ringNormal), dot(d.startVec, v));
    if (e.shiftKey) {
      angle = Math.round(angle / SNAP) * SNAP;
    }
    return angle;
  }

  /** The handle under the pointer, read from every move (the SVG is rebuilt
   *  under a still pointer, so enter / leave events cannot be trusted). */
  private onHover = (e: PointerEvent) => {
    const el = e.target instanceof Element && this.svg.contains(e.target) ? e.target.closest('[data-h]') : null;
    this.hoverKey = el?.getAttribute('data-h') ?? null;
  };

  private onMove = (e: PointerEvent) => {
    if (!this.drag || e.pointerId !== this.dragPointer) {
      return;
    }
    const t = this.targets();
    const d = this.drag;

    if (d.kind === 'rotate' && t.box) {
      const angle = this.ringAngle(d, e);
      if (angle === null) {
        return;
      }
      t.box.onRotate(quatNormalize(quatMul(quatFromAxisAngle(d.ringNormal, angle), d.startRotation)));
      return;
    }
    if (d.kind === 'protate') {
      const pl = t.planeTool?.rotating;
      const angle = this.ringAngle(d, e);
      if (!pl || angle === null) {
        return;
      }
      const n = quatRotate(quatFromAxisAngle(d.ringNormal, angle), d.startNormal);
      const el = (Math.asin(Math.max(-1, Math.min(1, n[2]))) * 180) / Math.PI;
      const az = (Math.atan2(n[1], n[0]) * 180) / Math.PI;
      pl.onRotate(Math.round(el * 10) / 10, Math.round(az * 10) / 10);
      return;
    }
    if (d.kind === 'paxes' && t.sel) {
      const angle = this.ringAngle(d, e);
      if (angle !== null) {
        t.sel.onTurnAxes?.(quatNormalize(quatMul(quatFromAxisAngle(d.ringNormal, angle), d.startRotation)));
      }
      return;
    }
    if (d.kind === 'srotate' && t.sel) {
      const angle = this.ringAngle(d, e);
      if (angle === null) {
        return;
      }
      const g = m4AboutPoint(
        m4AxisRotate(d.ringNormal as [number, number, number], angle),
        d.ringCenter as [number, number, number],
      );
      d.last = g;
      t.sel.onDrag(g);
      return;
    }
    if ((d.kind === 'smove' || d.kind === 'sscale') && t.sel) {
      const [mx2, my2] = this.localXY(e);
      const ray2 = this.renderer.screenRay(mx2, my2);
      if (!ray2) {
        return;
      }
      const delta = closestAxisParam(d.startCenter, d.axisDir, ray2.origin, ray2.dir) - d.startParam;
      let g: Float32Array;
      if (d.kind === 'smove') {
        g = m4Translate(d.axisDir[0] * delta, d.axisDir[1] * delta, d.axisDir[2] * delta);
      } else {
        // dragging outward by the handle length doubles the size
        const f = Math.max(0.05, 1 + delta / Math.max(d.radius, 1e-3));
        g = m4AboutPoint(
          m4AxisScale(d.axisDir as [number, number, number], f),
          d.startCenter as [number, number, number],
        );
      }
      d.last = g;
      t.sel.onDrag(g);
      return;
    }
    if (d.kind === 'face' && t.box) {
      const [mx2, my2] = this.localXY(e);
      const ray2 = this.renderer.screenRay(mx2, my2);
      if (!ray2) {
        return;
      }
      const param = closestAxisParam(d.startCenter, d.axisDir, ray2.origin, ray2.dir);
      // outward drag along the face direction grows only that side
      const delta = (param - d.startParam) * d.dir;
      const size: V3 = [...d.startSize];
      size[d.axis] = Math.max(0.1, d.startSize[d.axis] + delta);
      const shift = ((size[d.axis] - d.startSize[d.axis]) / 2) * d.dir;
      t.box.onChange(add3(d.startCenter, d.axisDir, shift), size);
      return;
    }
    if (d.kind !== 'move' && d.kind !== 'scale' && d.kind !== 'pmove' && d.kind !== 'pslide') {
      return;
    }

    const [mx, my] = this.localXY(e);
    const ray = this.renderer.screenRay(mx, my);
    if (!ray) {
      return;
    }
    const param = closestAxisParam(d.startCenter, d.axisDir, ray.origin, ray.dir);
    const delta = param - d.startParam;
    if (d.kind === 'pmove') {
      t.planeTool?.arrows[d.axis]?.onMove(add3(d.startCenter, d.axisDir, delta));
      return;
    }
    if (d.kind === 'pslide') {
      t.planeTool?.onSlide(add3(d.startCenter, d.axisDir, delta));
      return;
    }
    if (!t.box) {
      return;
    }
    if (d.kind === 'move') {
      t.box.onChange(add3(d.startCenter, d.axisDir, delta), d.startSize);
    } else {
      const size: V3 = [...d.startSize];
      size[d.axis] = Math.max(0.1, d.startSize[d.axis] + delta * 2);
      t.box.onChange(d.startCenter, size);
    }
  };

  private onUp = (e: PointerEvent) => {
    if (e.pointerId !== this.dragPointer) {
      return;
    }
    const d = this.drag;
    if (d && (d.kind === 'smove' || d.kind === 'sscale' || d.kind === 'srotate') && d.last) {
      this.targets().sel?.onCommit(d.last);
    }
    this.drag = null;
    this.dragKey = null;
    this.renderer.camera.releasePointer(this.dragPointer);
    this.dragPointer = -1;
  };

  /** Own the pointer for the drag. Captured on the HOST, not the handle: the
   *  SVG is rebuilt every frame while the dragged object moves, which
   *  destroys the handle under the finger — a mouse survives that (its
   *  events retarget by hit test) but a touch stays locked to its original
   *  element, so the drag went dead while its state stayed set, and the
   *  next touch both moved the object and orbited the camera. Claiming the
   *  pointer from the camera also keeps a second finger from orbiting
   *  mid-drag (the measure loupe's mechanism). */
  private holdPointer(id: number) {
    this.dragPointer = id;
    try {
      this.host.setPointerCapture(id);
    } catch {
      // not an active pointer (synthetic event): the window listeners still work
    }
    this.renderer.camera.claimPointer(id);
  }

  private ringPath(center: V3, normal: V3, radius: number): string | null {
    // basis in the ring plane
    const ref: V3 = Math.abs(normal[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
    let u = cross(normal, ref);
    const ul = Math.hypot(...u) || 1;
    u = [u[0] / ul, u[1] / ul, u[2] / ul];
    const v = cross(normal, u);
    const pts: string[] = [];
    for (let i = 0; i <= RING_SEGS; i++) {
      const a = (i / RING_SEGS) * Math.PI * 2;
      const p = add3(add3(center, u, Math.cos(a) * radius), v, Math.sin(a) * radius);
      const sp = this.toScreen(p);
      if (!sp) {
        return null;
      }
      pts.push(`${i === 0 ? 'M' : 'L'}${sp[0].toFixed(1)},${sp[1].toFixed(1)}`);
    }
    return pts.join('');
  }

  /** Handle length in WORLD units at `center`: HANDLE_PX × the Settings
   *  size on screen, whatever the zoom (× `share`). */
  private handleLen(center: V3, share = 1): number {
    const s0 = this.toScreen(center);
    const f = this.renderer.camera.forward();
    const ref: V3 = Math.abs(f[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
    let u = cross(f as V3, ref);
    const ul = Math.hypot(...u) || 1;
    u = [u[0] / ul, u[1] / ul, u[2] / ul];
    const s1 = this.toScreen(add3(center, u, 1));
    if (!s0 || !s1) {
      return 2;
    }
    const ppw = Math.hypot(s1[0] - s0[0], s1[1] - s0[1]); // pixels per world unit
    if (ppw < 1e-4) {
      return 2;
    }
    return (HANDLE_PX * this.size * share) / ppw;
  }

  /** Re-render the overlay (called once per frame from the viewport tick). */
  update() {
    const t = this.targets();
    const parts: Part[] = [];
    const add = (key: string | null, ...els: string[]) => {
      for (const svg of els) {
        parts.push({ key, svg });
      }
    };
    this.guides.clear();
    if (t.box) {
      this.drawBox(t.box, add);
    }
    if (t.sel) {
      this.drawSel(t.sel, add);
    }
    for (const ax of t.axes) {
      this.drawShownAxes(ax, add);
    }
    if (t.planeTool) {
      this.drawPlaneTool(t.planeTool, add);
    }
    // the guide goes under every handle
    const guide = this.drawGuide();
    if (guide) {
      parts.unshift({ key: null, svg: guide });
    }

    // halos first, then every coloured element on top of all of them; with a
    // handle hovered or dragged, every other handle is dimmed
    const active = this.dragKey ?? this.hoverKey;
    const dimmed = (p: Part) => active !== null && p.key !== null && p.key !== active;
    const wrap = (p: Part, svg: string) => (dimmed(p) && svg ? `<g opacity="${DIM_OPACITY}">${svg}</g>` : svg);
    const halo = parts.map((p) => wrap(p, haloParts(p.svg).join('')));
    const html = `<g opacity="0.9">${halo.join('')}</g>${parts.map((p) => wrap(p, p.svg)).join('')}`;
    if (this.svg.innerHTML !== html) {
      this.svg.innerHTML = html;
      for (const el of this.svg.querySelectorAll('[data-h]')) {
        (el as SVGElement).addEventListener('pointerdown', (ev) => {
          const e = ev as PointerEvent;
          e.stopPropagation();
          e.preventDefault();
          const key = el.getAttribute('data-h') ?? '';
          this.beginDrag(key.split(':'), e);
          if (this.drag) {
            this.dragKey = key;
            this.holdPointer(e.pointerId);
          }
        });
      }
    }
  }

  /** The guide line along the dragged arrow / square, else the hovered
   *  one's (native-style dashed line), as one SVG path; '' for none. Built
   *  from samples so the part behind the camera just drops out instead of
   *  killing the whole line. */
  private drawGuide(): string {
    const d = this.drag;
    const isLinear =
      d !== null &&
      (d.kind === 'move' ||
        d.kind === 'scale' ||
        d.kind === 'pmove' ||
        d.kind === 'pslide' ||
        d.kind === 'face' ||
        d.kind === 'smove' ||
        d.kind === 'sscale');
    const guide: Guide | undefined = isLinear
      ? { origin: d.startCenter, dir: d.axisDir }
      : d === null && this.hoverKey !== null
        ? this.guides.get(this.hoverKey)
        : undefined;
    if (!guide) {
      return '';
    }
    const step = this.handleLen(guide.origin, GUIDE_STEP_SHARE);
    const pts: string[] = [];
    let started = false;
    for (let i = -GUIDE_SAMPLES; i <= GUIDE_SAMPLES; i++) {
      const sp = this.toScreen(add3(guide.origin, guide.dir, i * step));
      if (!sp) {
        started = false;
        continue;
      }
      pts.push(`${started ? 'L' : 'M'}${sp[0].toFixed(1)},${sp[1].toFixed(1)}`);
      started = true;
    }
    if (pts.length < 2) {
      return '';
    }
    return `<path data-plain="" d="${pts.join('')}" fill="none" stroke="${this.guideColor}" stroke-width="1.2" stroke-dasharray="6 4" opacity="0.8" />`;
  }

  private drawBox(box: NonNullable<GizmoTargets['box']>, add: (key: string | null, ...els: string[]) => void) {
    const h = this.handleScale;
    const c = box.center;
    const cs = this.toScreen(c);
    const axes = quatAxes(box.rotation);
    if (box.mode === 'faces' || box.mode === 'cylinder') {
      const faceAxes = box.mode === 'faces' ? [0, 1, 2] : [2];
      for (const a of faceAxes) {
        for (const dir of [1, -1] as const) {
          const ts = this.toScreen(add3(c, axes[a], (box.size[a] / 2) * dir));
          if (!ts) {
            continue;
          }
          this.guides.set(`face:${a}:${dir}`, { origin: c, dir: axes[a] });
          add(
            `face:${a}:${dir}`,
            `<rect data-h="face:${a}:${dir}" x="${ts[0] - 6 * h}" y="${ts[1] - 6 * h}" width="${12 * h}" height="${12 * h}" fill="${AXIS_COLORS[a]}" stroke="#0008" style="pointer-events:auto;cursor:grab" />`,
          );
        }
      }
      if (box.mode === 'cylinder' && cs) {
        // diameter: one symmetric handle sitting on the surface along local X
        const ts = this.toScreen(add3(c, axes[0], box.size[0] / 2));
        if (ts) {
          this.guides.set('scale:0', { origin: c, dir: axes[0] });
          add(
            'scale:0',
            `<line x1="${cs[0]}" y1="${cs[1]}" x2="${ts[0]}" y2="${ts[1]}" stroke="${AXIS_COLORS[0]}" stroke-width="2.5" />`,
            `<rect data-h="scale:0" x="${ts[0] - 6 * h}" y="${ts[1] - 6 * h}" width="${12 * h}" height="${12 * h}" fill="${AXIS_COLORS[0]}" stroke="#0008" style="pointer-events:auto;cursor:grab" />`,
          );
        }
      }
      return;
    }
    if (box.mode === 'rotate') {
      const radius = this.handleLen(c);
      for (let a = 0; a < 3; a++) {
        this.addRing(add, `rotate:${a}`, c, axes[a], radius, AXIS_COLORS[a], 2.5);
      }
      return;
    }
    if (!cs) {
      return;
    }
    const len = this.handleLen(c);
    for (let a = 0; a < 3; a++) {
      const ts = this.toScreen(add3(c, axes[a], len));
      if (!ts) {
        continue;
      }
      const col = AXIS_COLORS[a];
      const key = `${box.mode === 'move' ? 'move' : 'scale'}:${a}`;
      this.guides.set(key, { origin: c, dir: axes[a] });
      add(
        key,
        `<line x1="${cs[0]}" y1="${cs[1]}" x2="${ts[0]}" y2="${ts[1]}" stroke="${col}" stroke-width="2.5" />`,
        box.mode === 'move'
          ? `<circle data-h="${key}" cx="${ts[0]}" cy="${ts[1]}" r="${7 * h}" fill="${col}" style="pointer-events:auto;cursor:grab" />`
          : `<rect data-h="${key}" x="${ts[0] - 6 * h}" y="${ts[1] - 6 * h}" width="${12 * h}" height="${12 * h}" fill="${col}" style="pointer-events:auto;cursor:grab" />`,
      );
    }
  }

  private drawSel(sel: NonNullable<GizmoTargets['sel']>, add: (key: string | null, ...els: string[]) => void) {
    const h = this.handleScale;
    const c = sel.center;
    const cs = this.toScreen(c);
    const radius = this.handleLen(c);
    const axes = quatAxes(sel.rotation);
    if (sel.mode === 'rotate') {
      for (let a = 0; a < 3; a++) {
        this.addRing(add, `srotate:${a}`, c, axes[a], radius, AXIS_COLORS[a], 2.5);
      }
    } else if (cs) {
      if (sel.mode === 'pivot' && sel.onTurnAxes) {
        for (let a = 0; a < 3; a++) {
          this.addRing(add, `paxes:${a}`, c, axes[a], radius * PIVOT_RING_SHARE, AXIS_COLORS[a], 2);
        }
      }
      for (let a = 0; a < 3; a++) {
        const ts = this.toScreen(add3(c, axes[a], radius));
        if (!ts) {
          continue;
        }
        const col = AXIS_COLORS[a];
        const key = `${sel.mode === 'scale' ? 'sscale' : 'smove'}:${a}`;
        this.guides.set(key, { origin: c, dir: axes[a] });
        add(
          key,
          `<line x1="${cs[0]}" y1="${cs[1]}" x2="${ts[0]}" y2="${ts[1]}" stroke="${col}" stroke-width="2.5" ${sel.mode === 'pivot' ? 'stroke-dasharray="5 3"' : ''} />`,
          sel.mode === 'scale'
            ? `<rect data-h="${key}" x="${ts[0] - 6 * h}" y="${ts[1] - 6 * h}" width="${12 * h}" height="${12 * h}" fill="${col}" style="pointer-events:auto;cursor:grab" />`
            : `<circle data-h="${key}" cx="${ts[0]}" cy="${ts[1]}" r="${7 * h}" fill="${col}" style="pointer-events:auto;cursor:grab" />`,
        );
      }
    }
    if (cs) {
      // pivot placement gets a distinct orange crosshair marker
      add(
        null,
        ...(sel.mode === 'pivot'
          ? [
              `<circle cx="${cs[0]}" cy="${cs[1]}" r="6" fill="none" stroke="#f97316" stroke-width="2" />`,
              `<circle cx="${cs[0]}" cy="${cs[1]}" r="2" fill="#f97316" />`,
            ]
          : [`<circle cx="${cs[0]}" cy="${cs[1]}" r="3" fill="#e2e8f0" stroke="#0008" />`]),
      );
    }
  }

  /** Display-only axes: thin lines with an open end, no handle. */
  private drawShownAxes(ax: GizmoTargets['axes'][number], add: (key: string | null, ...els: string[]) => void) {
    const cs = this.toScreen(ax.center);
    if (!cs) {
      return;
    }
    const len = this.handleLen(ax.center, SHOWN_AXES_SHARE);
    quatAxes(ax.rotation).forEach((dir, a) => {
      const ts = this.toScreen(add3(ax.center, dir, len));
      if (!ts) {
        return;
      }
      add(
        null,
        `<line x1="${cs[0]}" y1="${cs[1]}" x2="${ts[0]}" y2="${ts[1]}" stroke="${AXIS_COLORS[a]}" stroke-width="2" />`,
        `<circle cx="${ts[0]}" cy="${ts[1]}" r="3.5" fill="none" stroke="${AXIS_COLORS[a]}" stroke-width="2" />`,
      );
    });
    add(null, `<circle cx="${cs[0]}" cy="${cs[1]}" r="2.5" fill="#e2e8f0" stroke="#0008" />`);
  }

  /** The clipping planes' shared tool: dotted arrows (one per plane, in its
   *  colour) and solid grey ones (free directions) — or the turning plane's
   *  rings with its dotted normal. */
  private drawPlaneTool(tool: PlaneTool, add: (key: string | null, ...els: string[]) => void) {
    const h = this.handleScale;
    const o = tool.point;
    const os = this.toScreen(o);
    if (!os) {
      return;
    }
    const len = this.handleLen(o);
    const arrow = (key: string, dir: V3, color: string, dotted: boolean) => {
      const ts = this.toScreen(add3(o, dir, len));
      if (!ts) {
        return;
      }
      this.guides.set(key, { origin: o, dir });
      add(
        key,
        `<line x1="${os[0]}" y1="${os[1]}" x2="${ts[0]}" y2="${ts[1]}" stroke="${color}" stroke-width="2.5" ${dotted ? 'stroke-dasharray="4 3"' : ''} />`,
        `<circle data-h="${key}" cx="${ts[0]}" cy="${ts[1]}" r="${7 * h}" fill="${color}" style="pointer-events:auto;cursor:grab" />`,
      );
    };
    if (tool.rotating) {
      const r = tool.rotating;
      for (let ax = 0; ax < 3; ax++) {
        this.addRing(add, `protate:${ax}`, o, WORLD_AXES[ax], len, AXIS_COLORS[ax], 2);
      }
      const ts = this.toScreen(add3(o, r.normal, len * PLANE_NORMAL_SHARE));
      if (ts) {
        add(
          null,
          `<line x1="${os[0]}" y1="${os[1]}" x2="${ts[0]}" y2="${ts[1]}" stroke="${r.color}" stroke-width="2.5" stroke-dasharray="4 3" />`,
        );
      }
      add(null, `<circle cx="${os[0]}" cy="${os[1]}" r="3" fill="${r.color}" />`);
      return;
    }
    tool.arrows.forEach((a, i) => {
      arrow(`pmove:${i}`, a.normal, a.color, true);
    });
    tool.free.forEach((dir, i) => {
      arrow(`pslide:${i}`, dir, FREE_ARROW_COLOR, false);
    });
    add(null, `<circle cx="${os[0]}" cy="${os[1]}" r="3" fill="#e2e8f0" stroke="#0008" />`);
  }

  /** A ring handle: the visible stroke plus a wide transparent one to grab. */
  private addRing(
    add: (key: string | null, ...els: string[]) => void,
    key: string,
    center: V3,
    normal: V3,
    radius: number,
    color: string,
    width: number,
  ) {
    const path = this.ringPath(center, normal, radius);
    if (!path) {
      return;
    }
    add(
      key,
      `<path d="${path}" fill="none" stroke="${color}" stroke-width="${width}" />`,
      `<path data-h="${key}" d="${path}" fill="none" stroke="transparent" stroke-width="${14 * this.handleScale}" style="pointer-events:stroke;cursor:grab" />`,
    );
  }

  private beginDrag([kind, axisStr, dirStr]: string[], e: PointerEvent) {
    const axis = Number(axisStr);
    const fdir = (Number(dirStr) >= 0 ? 1 : -1) as 1 | -1;
    const t = this.targets();
    const [mx, my] = this.localXY(e);
    const ray = this.renderer.screenRay(mx, my);
    if (!ray) {
      return;
    }

    if (kind === 'paxes' && t.sel) {
      const n = quatAxes(t.sel.rotation)[axis];
      const p = rayPlane(ray.origin, ray.dir, t.sel.center, n);
      if (!p) {
        return;
      }
      this.drag = {
        kind: 'paxes',
        axis,
        ringCenter: [...t.sel.center],
        ringNormal: n,
        startVec: sub(p, t.sel.center),
        startRotation: [...t.sel.rotation],
      };
      return;
    }
    if (kind === 'srotate' && t.sel) {
      const n = quatAxes(t.sel.rotation)[axis];
      const p = rayPlane(ray.origin, ray.dir, t.sel.center, n);
      if (!p) {
        return;
      }
      this.drag = {
        kind: 'srotate',
        axis,
        ringCenter: [...t.sel.center],
        ringNormal: n,
        startVec: sub(p, t.sel.center),
        last: null,
      };
      return;
    }
    if ((kind === 'smove' || kind === 'sscale') && t.sel) {
      const axisDir = quatAxes(t.sel.rotation)[axis];
      this.drag = {
        kind: kind as 'smove' | 'sscale',
        axis,
        startParam: closestAxisParam(t.sel.center, axisDir, ray.origin, ray.dir),
        startCenter: [...t.sel.center],
        axisDir,
        radius: this.handleLen(t.sel.center),
        last: null,
      };
      return;
    }
    if (kind === 'rotate' && t.box) {
      const n = quatRotate(t.box.rotation, WORLD_AXES[axis]);
      const p = rayPlane(ray.origin, ray.dir, t.box.center, n);
      if (!p) {
        return;
      }
      this.drag = {
        kind: 'rotate',
        axis,
        ringCenter: [...t.box.center],
        ringNormal: n,
        startVec: sub(p, t.box.center),
        startRotation: [...t.box.rotation],
        startNormal: [0, 0, 1],
      };
      return;
    }
    const tool = t.planeTool;
    if (kind === 'protate' && tool?.rotating) {
      const n = WORLD_AXES[axis];
      const p = rayPlane(ray.origin, ray.dir, tool.point, n);
      if (!p) {
        return;
      }
      this.drag = {
        kind: 'protate',
        axis,
        ringCenter: [...tool.point],
        ringNormal: n,
        startVec: sub(p, tool.point),
        startRotation: [0, 0, 0, 1],
        startNormal: [...tool.rotating.normal],
      };
      return;
    }
    const lineDir = kind === 'pmove' ? tool?.arrows[axis]?.normal : kind === 'pslide' ? tool?.free[axis] : undefined;
    if ((kind === 'pmove' || kind === 'pslide') && tool && lineDir) {
      this.drag = {
        kind,
        axis,
        startParam: closestAxisParam(tool.point, lineDir, ray.origin, ray.dir),
        startCenter: [...tool.point],
        startSize: [0, 0, 0],
        axisDir: [...lineDir],
      };
      return;
    }
    if (kind === 'face' && t.box) {
      const axisDir = quatRotate(t.box.rotation, WORLD_AXES[axis]);
      this.drag = {
        kind: 'face',
        axis,
        dir: fdir,
        startParam: closestAxisParam(t.box.center, axisDir, ray.origin, ray.dir),
        startCenter: [...t.box.center],
        startSize: [...t.box.size],
        axisDir,
      };
      return;
    }
    if ((kind === 'move' || kind === 'scale') && t.box) {
      const axisDir = quatRotate(t.box.rotation, WORLD_AXES[axis]);
      this.drag = {
        kind: kind as 'move' | 'scale',
        axis,
        startParam: closestAxisParam(t.box.center, axisDir, ray.origin, ray.dir),
        startCenter: [...t.box.center],
        startSize: [...t.box.size],
        axisDir,
      };
    }
  }
}

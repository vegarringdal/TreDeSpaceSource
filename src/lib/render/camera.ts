// Camera controller ported from the native renderer
// (crates/desk3d-state/src/camera_controller.rs + camera.rs):
// hybrid orbit/fly around a target with exponential smoothing, smoothstep
// goto animations, and perspective/orthographic projections (both reversed-Z,
// Z-up, ortho half-height = focus distance * tan(fovY/2) so toggling
// preserves framing).
//
// Input map (native): LMB drag = orbit, RMB / MMB drag = pan
// (distance-scaled), Shift+MMB drag = orbit (CAD style), wheel = dolly
// (cameraWheel.ts: a min step and max speeds, optionally toward the cursor),
// WASD/QE = fly (Shift = sprint; W/S dolly the focus distance under ortho),
// arrows = pan, Alt+LMB = re-pivot at picked point, Space = fly to picked
// point.
import { enqueueDolly, notchStep, provisionalAnchor, takeDolly, type Vec3, wheelNotches } from './cameraWheel';

export type Mat4 = Float32Array;

/** What a canvas click asks the renderer to depth-pick for: Space+LMB fly-to,
 *  Alt+LMB re-pivot, the wheel's dolly-to-cursor anchor, or the surface an
 *  orbit drag turns around (orbit around cursor). */
export type CameraPickKind = 'fly' | 'pivot' | 'dolly' | 'orbit';

/** The point the last orbit / dolly turned or moved about, for the pivot
 *  marker; `t` = performance.now() of that input. */
export type PivotHint = Readonly<{ point: Vec3; t: number }>;

/** What kind of user input moved the camera (CameraController.onUserInput). */
export type CameraInputKind = 'orbit' | 'pan' | 'dolly' | 'fly' | 'viewCube' | 'flyTo' | 'touch';

const DEG = Math.PI / 180;

// native CameraConfig::default
const SENSITIVITY = 0.003;
const PAN_SENSITIVITY = 0.002;
const DOLLY_SENSITIVITY = 1.0;
/** The wheel dolly scales toward its anchor down to this distance (m); any
 *  closer and it passes through, pushing the anchor ahead. */
const DOLLY_MIN_DIST = 0.1;
/** Ortho focus-distance limits for the wheel (the ortho W/S range). */
const ORTHO_DIST_MIN = 0.1;
const ORTHO_DIST_MAX = 1e7;
/** A queued dolly remainder below this fraction of the anchor distance ends the ease. */
const DOLLY_EPS_FRACTION = 1e-3;
/** Dolly to cursor: a wheel event re-picks the anchor once the cursor has
 *  moved this far (CSS px) or the wheel has rested this long (ms). */
const ANCHOR_MOVE_PX = 4;
const ANCHOR_STALE_MS = 400;
/** A pivot closer than this sits at the eye (fly / walk look-around), so
 *  orbiting there is looking around: no orbit-around-cursor, no marker. */
const LOOK_PIVOT_MAX = 0.01;
/** Fly / walk / eye placement pin the orbit pivot this far in front of the
 *  eye, so an orbit drag afterwards looks around from where the eye is. */
const LOOK_NUDGE = 0.001;
const MMB = 1;
const RMB = 2;
/** How long after a right-button release a stray `contextmenu` is still swallowed. */
const CONTEXT_MENU_GRACE_MS = 300;
const SPRINT_MULT = 5.0; // ortho W/S dolly acceleration while Shift is held
const MIN_PAN_SPEED = 0.5;
const MAX_PAN_SPEED = 50.0;
const EL_CLAMP = 89 * DEG;
/** Near plane as a fraction of the orbit distance (see the `near` getter). */
const NEAR_RATIO = 1 / 12500;
const NEAR_MIN = 0.001;
const EL_CLAMP_ANIM = 89.99 * DEG;
/** How far a finger may wander before it counts as a drag rather than a tap.
 *  A tap on glass routinely travels several pixels, and without this dead zone
 *  every tap nudged the view (and kept nudging it through the exponential
 *  settle). Crossing it re-bases the delta, so the orbit starts from where the
 *  drag was recognised instead of jumping by the slop. */
const TOUCH_SLOP = 10;
/** Scan look-around: the orbit pivot sits this far in front of the pinned eye. */
const SCAN_NUDGE = 0.001;
/** Scan look-around zoom: fovY range and wheel response. */
const SCAN_FOV_MIN = 15 * DEG;
const SCAN_FOV_MAX = 100 * DEG;
const SCAN_ZOOM = 0.1;
/** SpaceMouse look rate at full deflection, rad/s (before the look sensitivity). */
const SPACE_LOOK_SPEED = 1.5;
/** SpaceMouse forward push under ortho: focus-distance dolly rate, 1/s. */
const SPACE_ORTHO_DOLLY = 1.5;
const MOVE_KEYS = ['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'];

export class CameraController {
  /** Orbit pivot, absolute world. Float64: at national-grid coordinates
   *  (millions of metres) a float32 resolves only 0.5 m, which would put the
   *  eye up to 0.25 m off — a scan setup's photo and its points then no
   *  longer line up. */
  target = new Float64Array([0, 0, 0]);
  azimuth = 0.6;
  elevation = 0.5;
  orbitDistance = 10;
  fovY = 55 * DEG;

  ortho = false;
  orthoNear = -1; // view-depth slab, set per frame from the scene AABB
  orthoFar = 1000;

  // navigation: 'fly' moves along the full view direction (W dives when you
  // look down); 'walk' keeps Z constant (W/A/S/D move in the ground plane,
  // like turning your head while walking). Speeds are units/second, with a
  // separate speed while Shift is held. Synced from the nav settings store.
  navMode: 'orbit' | 'fly' | 'walk' = 'fly';
  /** Arrow-key pan sensitivity multiplier (1 = native feel). */
  keyPanSens = 1;
  /** performance.now() of the last frame with active user input — the
   *  residency manager's idle gate (swaps only while the camera is at rest). */
  lastInputT = 0;
  /** A pointer/touch drag is in progress on the canvas (also an idle-gate input). */
  pointerActive = false;
  /** Fired on a WASD/QE keydown — the app uses it to leave orbit mode. */
  onMoveKey: (() => void) | null = null;
  /** Fired on orbit-style input (alt+click, wheel dolly, space+click) — the
   *  app uses it to hop back into orbit mode. */
  onOrbitIntent: (() => void) | null = null;
  /** Fired on any camera change the app did not make for the animation
   *  itself — mouse / touch / keys, and programmatic moves too (fit, home,
   *  viewpoints, set view): the animation player switches from following to a
   *  free camera. The player's own moves run inside quietly(). */
  onUserInput: ((kind: CameraInputKind) => void) | null = null;
  /** >0 while quietly() runs: moves that do not count as the user's */
  private quietDepth = 0;
  /** Ignore user input (the animation player's kiosk lock while playing). */
  inputLocked = false;
  /** Analog inputs from the on-screen touch pads, −1..1.
   *  padMove = [strafe(+right), forward(+fwd)]; padLook = look-around. */
  padMove: [number, number] = [0, 0];
  padLook: [number, number] = [0, 0];
  /** SpaceMouse fly input, already deadzoned and shaped by the device layer:
   *  spaceMove = [right, forward, up] as −1..1 of the fly/walk speed (the
   *  move pad's analog rule), spaceLook = [yaw (+right), pitch (+up)].
   *  Movement is ignored in 'orbit' mode like the move pad. */
  spaceMove: [number, number, number] = [0, 0, 0];
  spaceLook: [number, number] = [0, 0];
  flySpeed = 6;
  flyShift = 18;
  walkSpeed = 4;
  walkShift = 10;
  /** Mouse sensitivity multipliers (settings): LMB orbit / look-around, RMB pan. */
  orbitSens = 1;
  panSens = 1;
  /** Flip the vertical of the LMB mouse drag (look/orbit) — mouse only, not touch or the gizmo. */
  invertMouseY = false;
  /** Wheel dolly (Settings › Navigation › Mouse): least metres per notch,
   *  and max speeds in / out (m/s). */
  wheelMinStep = 0.2;
  wheelMaxIn = 150;
  wheelMaxOut = 100;
  /** Zooming in, the wheel heads for the surface under the cursor instead
   *  of the pivot (zooming out always backs straight off the pivot). */
  dollyToCursor = false;
  /** An orbit drag turns around the surface under the cursor where it starts. */
  orbitAroundCursor = false;
  /** Dolly to cursor / orbit around cursor act only while Shift is held (each on its own). */
  dollyNeedsShift = false;
  orbitNeedsShift = false;
  /** Set by every orbit / dolly move; read by the pivot marker. */
  pivotHint: PivotHint | null = null;

  // smoothed targets (exponential settle like native)
  private tAz = 0.6;
  private tEl = 0.5;
  private tDist = 10;

  /** Live touches, keyed by pointer id: current position, the position it went
   *  down at, and whether it has passed TOUCH_SLOP. Instance state (not an
   *  `attach` local) so claimPointer can reach it. */
  private touches = new Map<number, { x: number; y: number; x0: number; y0: number; dragging: boolean }>();
  /** Touches a viewport tool has taken over — see claimPointer. */
  private claimed = new Set<number>();

  // input accumulators, consumed once per update()
  private orbitDX = 0;
  private orbitDY = 0;
  private panDX = 0;
  private panDY = 0;
  private wheel = 0;
  private keys = new Set<string>();
  /** Wheel travel still to go, metres (+ = forward); see cameraWheel.ts. */
  private dollyQueue = 0;
  /** World point the wheel dollies toward (dolly to cursor); null = the pivot. */
  private dollyAnchor: Vec3 | null = null;
  /** Where (CSS px) and when the last wheel event was — decides a re-pick. */
  private anchorCursor = { x: Number.NaN, y: Number.NaN, t: 0 };
  /** World point an orbit drag turns around (orbit around cursor); null = the pivot. */
  private orbitPoint: Vec3 | null = null;
  /** The surface the last dolly to cursor zoomed toward: the next orbit drag
   *  turns around it, until a pan, move or jump makes it stale. */
  private dollyPivot: Vec3 | null = null;
  /** An orbit drag (LMB, or Shift+MMB) is in progress. */
  private isOrbitDrag = false;

  // smoothstep goto animation
  private anim: {
    start: number;
    smoothTime: number;
    sTarget: Float64Array;
    sDist: number;
    sAz: number;
    sEl: number;
    eTarget: Float64Array;
    eDist: number;
    eAz: number;
    eEl: number;
  } | null = null;

  // filled by viewProj(); consumed by cull/AO/edge passes
  readonly lastView = new Float32Array(16);
  lastP00 = 1;
  lastP11 = 1;
  orthoHalfH = 1;

  /** Near plane, DERIVED from how far the camera is rather than from the scene
   *  size. Reverse-Z on depth32float has near-uniform relative precision, so
   *  the near plane can hug the camera however large the scene is — pinning it
   *  to the scene radius meant one far-away model clipped everything within a
   *  metre, and the value went stale when that model was unloaded. The ratio
   *  reproduces what the old scene-radius rule gave right after a fit
   *  (radius / 5000, with orbitDistance ≈ 2.5 × radius at the default 55° fov),
   *  so framing is unchanged while flying in close now actually gets close. */
  get near(): number {
    return Math.max(this.orbitDistance * NEAR_RATIO, NEAR_MIN);
  }

  get focusDist(): number {
    return Math.max(this.orbitDistance, this.near);
  }

  forward(): [number, number, number] {
    const ce = Math.cos(this.elevation),
      se = Math.sin(this.elevation);
    return [ce * Math.cos(this.azimuth), ce * Math.sin(this.azimuth), se];
  }

  eye(): [number, number, number] {
    const f = this.forward();
    return [
      this.target[0] - f[0] * this.orbitDistance,
      this.target[1] - f[1] * this.orbitDistance,
      this.target[2] - f[2] * this.orbitDistance,
    ];
  }

  // right points screen-LEFT (native convention); up = fwd x right (screen-up)
  private axes() {
    const f = this.forward();
    const rl = Math.hypot(f[0], f[1]) || 1;
    const right: [number, number, number] = [-f[1] / rl, f[0] / rl, 0];
    const up: [number, number, number] = [
      f[1] * right[2] - f[2] * right[1],
      f[2] * right[0] - f[0] * right[2],
      f[0] * right[1] - f[1] * right[0],
    ];
    return { f, right, up };
  }

  /** Set the orbit angles directly (no animation) — used for the default
   *  load view. az/el in radians; negative elevation looks down. */
  setView(azimuth: number, elevation: number) {
    this.reportMove();
    this.azimuth = this.tAz = azimuth;
    this.elevation = this.tEl = elevation;
  }

  fit(min: number[], max: number[]) {
    this.reportMove();
    for (let i = 0; i < 3; i++) {
      this.target[i] = (min[i] + max[i]) / 2;
    }
    const radius = Math.max(0.5 * Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]), 0.01);
    this.orbitDistance = this.tDist = (radius * 1.3) / Math.tan(this.fovY / 2);
    this.anim = null;
    this.dropNavAnchors();
  }

  /** Instant restore of a full pose (GPU recovery re-seats the camera on a
   *  fresh renderer): no animation, smoothing targets snapped too. */
  setPose(target: readonly [number, number, number], azimuth: number, elevation: number, distance: number) {
    this.reportMove();
    this.target.set(target);
    this.setView(azimuth, elevation);
    this.orbitDistance = this.tDist = Math.max(distance, 0.05);
    this.anim = null;
    this.dropNavAnchors();
  }

  /** Run camera moves that are not the user's (the animation player
   *  following its camera keys): onUserInput stays silent. */
  quietly<T>(fn: () => T): T {
    this.quietDepth++;
    try {
      return fn();
    } finally {
      this.quietDepth--;
    }
  }

  /** A programmatic move made for the user (fit, viewpoint, set view). */
  private reportMove(): void {
    if (this.quietDepth === 0) {
      this.onUserInput?.('flyTo');
    }
  }

  // Animate to a new pivot/distance keeping azimuth/elevation (native dolly()).
  dolly(point: [number, number, number], distance: number, smoothTime: number) {
    this.dropNavAnchors();
    this.anim = {
      start: performance.now(),
      smoothTime: Math.max(smoothTime, 0.01),
      sTarget: this.target.slice(),
      sDist: this.orbitDistance,
      sAz: this.azimuth,
      sEl: this.elevation,
      eTarget: new Float64Array(point),
      eDist: Math.max(distance, 0.05),
      eAz: this.azimuth,
      eEl: Math.min(EL_CLAMP_ANIM, Math.max(-EL_CLAMP_ANIM, this.elevation)),
    };
  }

  /** Orbit by a pointer delta in CSS px, exactly like a left-button drag on
   *  the canvas (same sensitivity; consumed by the next update). The
   *  navigation gizmo's drag uses it. */
  orbitBy(dx: number, dy: number) {
    if (this.inputLocked) {
      return;
    }
    this.orbitDX += dx;
    this.orbitDY += dy;
  }

  // View-cube snap: animate to the given azimuth/elevation around the current
  // pivot at the current distance (native ViewCube SnapView).
  snapView(azimuth: number, elevation: number, smoothTime: number) {
    if (this.inputLocked) {
      return;
    }
    this.onUserInput?.('viewCube');
    this.dolly([this.target[0], this.target[1], this.target[2]], this.orbitDistance, smoothTime);
    if (this.anim) {
      // rotate the SHORT way round: wrap the azimuth delta to (-π, π]
      const delta = Math.atan2(Math.sin(azimuth - this.azimuth), Math.cos(azimuth - this.azimuth));
      this.anim.eAz = this.azimuth + delta;
      this.anim.eEl = Math.min(EL_CLAMP_ANIM, Math.max(-EL_CLAMP_ANIM, elevation));
    }
  }

  rePivot(point: [number, number, number]) {
    if (this.inputLocked) {
      return;
    }
    this.onUserInput?.('orbit');
    this.onOrbitIntent?.();
    // Alt+LMB (any nav mode): keep the EYE where it is — move only the orbit
    // pivot to the clicked point, rotating slightly to face it. The camera
    // never dollies toward the target, so WASD/QE flying continues from the
    // same spot with the new pivot.
    const eye = this.eye();
    const d = [point[0] - eye[0], point[1] - eye[1], point[2] - eye[2]];
    const dist = Math.hypot(d[0], d[1], d[2]);
    if (dist < 1e-4) {
      return;
    }
    this.dolly(point, dist, 0.25);
    if (this.anim) {
      const az = Math.atan2(d[1], d[0]);
      const delta = Math.atan2(Math.sin(az - this.azimuth), Math.cos(az - this.azimuth));
      this.anim.eAz = this.azimuth + delta;
      this.anim.eEl = Math.min(EL_CLAMP_ANIM, Math.max(-EL_CLAMP_ANIM, Math.asin(d[2] / dist)));
    }
  }

  flyTo(point: [number, number, number]) {
    if (this.inputLocked) {
      return;
    }
    this.onUserInput?.('flyTo');
    this.onOrbitIntent?.();
    // Space: fly ~15% of the current distance toward the point (native 0.6 s)
    this.dolly(point, Math.max(this.orbitDistance * 0.15, 0.5), 0.6);
  }

  /** Animated restore of a full saved pose (viewpoints): dolly to the saved
   *  target/distance while rotating the SHORT way to the saved azimuth/
   *  elevation — the same dolly+override pattern as snapView/rePivot. */
  goToPose(target: [number, number, number], azimuth: number, elevation: number, distance: number, smoothTime = 0.5) {
    this.reportMove();
    this.dolly(target, Math.max(distance, 0.05), smoothTime);
    if (this.anim) {
      const delta = Math.atan2(Math.sin(azimuth - this.azimuth), Math.cos(azimuth - this.azimuth));
      this.anim.eAz = this.azimuth + delta;
      this.anim.eEl = Math.min(EL_CLAMP_ANIM, Math.max(-EL_CLAMP_ANIM, elevation));
    }
  }

  /** Animated move of the EYE to `point`, keeping the view direction — e.g.
   *  to look from where a camera / lens object sits. The pivot is pinned just
   *  in front of the eye (as after fly movement), so an orbit drag then looks
   *  around from that point; target and distance both ease linearly, which
   *  moves the eye along a straight line. Returns false (nothing moves) while
   *  input is locked or the eye is pinned at a scan setup. */
  placeEye(point: readonly [number, number, number], smoothTime = 0.5): boolean {
    if (this.inputLocked || this.scanEye) {
      return false;
    }
    this.reportMove();
    const f = this.forward();
    const target: [number, number, number] = [
      point[0] + f[0] * LOOK_NUDGE,
      point[1] + f[1] * LOOK_NUDGE,
      point[2] + f[2] * LOOK_NUDGE,
    ];
    this.dolly(target, LOOK_NUDGE, smoothTime);
    if (this.anim) {
      // dolly() floors the distance for framing moves; the eye must land ON the point
      this.anim.eDist = LOOK_NUDGE;
    }

    return true;
  }

  /** Scan look-around: the eye is pinned at a scanner position (laser-scan
   *  panorama view) — orbit / look input turns the view, the wheel zooms
   *  (fovY), pan / dolly / movement are ignored. null = normal navigation. */
  scanEye: [number, number, number] | null = null;
  private scanSavedFov = 0;

  /** Pin the eye at `eye` (a setup position), keeping the view direction. */
  enterScan(eye: readonly [number, number, number]) {
    if (!this.scanEye) {
      this.scanSavedFov = this.fovY;
    }
    this.anim = null;
    this.scanEye = [eye[0], eye[1], eye[2]];
    this.reportMove();
    this.pinScan();
  }

  /** Back to normal navigation from where the scan left the eye. */
  exitScan() {
    if (!this.scanEye) {
      return;
    }
    this.scanEye = null;
    this.fovY = this.scanSavedFov;
    this.reportMove();
  }

  update(dtIn: number) {
    if (this.scanEye) {
      this.scanInput();
    }
    this.updateCore(dtIn);
    if (this.scanEye) {
      this.pinScan();
    }
  }

  /** In scan mode only looking survives: the wheel becomes a fovY zoom
   *  (not under an input lock — a locked view must not zoom either). */
  private scanInput() {
    if (this.wheel !== 0 && !this.inputLocked) {
      this.fovY = Math.min(SCAN_FOV_MAX, Math.max(SCAN_FOV_MIN, this.fovY * Math.exp(-this.wheel * SCAN_ZOOM)));
      this.wheel = 0;
      this.reportMove();
    }
    this.panDX = this.panDY = 0;
    this.padMove = [0, 0];
    this.spaceMove = [0, 0, 0];
    this.dropNavAnchors();
    for (const k of MOVE_KEYS) {
      this.keys.delete(k);
    }
  }

  /** Eye at the scan position, pivot a hair in front of it (any move or
   *  goto animation that ran this frame only keeps its view direction). */
  private pinScan() {
    const e = this.scanEye;
    if (!e) {
      return;
    }
    const f = this.forward();
    this.orbitDistance = this.tDist = SCAN_NUDGE;
    for (let i = 0; i < 3; i++) {
      this.target[i] = e[i] + f[i] * SCAN_NUDGE;
    }
  }

  private updateCore(dtIn: number) {
    const dt = Math.min(dtIn, 0.033); // native clamp
    const sprint = this.keys.has('shift') ? SPRINT_MULT : 1;
    const { f, right, up } = this.axes();

    if (this.inputLocked) {
      this.dropInput();
    }
    const interacting =
      this.orbitDX !== 0 ||
      this.orbitDY !== 0 ||
      this.panDX !== 0 ||
      this.panDY !== 0 ||
      this.wheel !== 0 ||
      this.dollyQueue !== 0 ||
      this.padMove[0] !== 0 ||
      this.padMove[1] !== 0 ||
      this.padLook[0] !== 0 ||
      this.padLook[1] !== 0 ||
      this.spaceMove.some((v) => v !== 0) ||
      this.spaceLook.some((v) => v !== 0) ||
      ['w', 'a', 's', 'd', 'q', 'e'].some((k) => this.keys.has(k));
    if (interacting) {
      this.anim = null;
      this.lastInputT = performance.now();
      this.onUserInput?.(this.inputKind());
      this.dropStaleAnchors();
    }

    this.wheelDolly(dt);

    // right touch pad: look around (same path as LMB orbit, dt-scaled)
    if (this.padLook[0] !== 0 || this.padLook[1] !== 0) {
      const LOOK_SPEED = 2.2; // rad/s at full deflection
      this.tAz -= this.padLook[0] * LOOK_SPEED * dt * this.orbitSens;
      this.tEl = Math.min(EL_CLAMP, Math.max(-EL_CLAMP, this.tEl - this.padLook[1] * LOOK_SPEED * dt * this.orbitSens));
    }

    // SpaceMouse twist/tilt: look around (any mode, also scan look-around)
    if (this.spaceLook[0] !== 0 || this.spaceLook[1] !== 0) {
      this.tAz -= this.spaceLook[0] * SPACE_LOOK_SPEED * dt;
      this.tEl = Math.min(EL_CLAMP, Math.max(-EL_CLAMP, this.tEl + this.spaceLook[1] * SPACE_LOOK_SPEED * dt));
    }

    // LMB orbit
    if (this.orbitDX !== 0 || this.orbitDY !== 0) {
      this.tAz -= this.orbitDX * SENSITIVITY * this.orbitSens;
      this.tEl = Math.min(EL_CLAMP, Math.max(-EL_CLAMP, this.tEl - this.orbitDY * SENSITIVITY * this.orbitSens));
      this.orbitDX = this.orbitDY = 0;
      this.markPivot(this.orbitPoint ?? (this.orbitDistance > LOOK_PIVOT_MAX ? this.target : null));
    }

    // RMB pan: distance-proportional speed (native 351-363, invert_pan=true)
    if (this.panDX !== 0 || this.panDY !== 0) {
      const t = Math.min(1, Math.max(0, this.orbitDistance / 1000));
      const speed = MIN_PAN_SPEED + t * (MAX_PAN_SPEED - MIN_PAN_SPEED);
      const dx = this.panDX * PAN_SENSITIVITY * this.panSens * speed;
      const dy = this.panDY * PAN_SENSITIVITY * this.panSens * speed;
      for (let i = 0; i < 3; i++) {
        this.target[i] += right[i] * dx + up[i] * dy;
      }
      this.panDX = this.panDY = 0;
    }

    // arrow keys: screen-plane pan, distance-scaled (native 378-397)
    let adx = 0,
      ady = 0;
    if (this.keys.has('arrowright')) {
      adx += 1;
    }
    if (this.keys.has('arrowleft')) {
      adx -= 1;
    }
    if (this.keys.has('arrowup')) {
      ady += 1;
    }
    if (this.keys.has('arrowdown')) {
      ady -= 1;
    }
    if (adx !== 0 || ady !== 0) {
      this.onUserInput?.('pan');
      const step = Math.max(this.orbitDistance, 0.1) * 0.8 * dt * this.keyPanSens;
      for (let i = 0; i < 3; i++) {
        // the camera moves the way the arrow points: ArrowUp = view up, ArrowRight
        // = view right. `right` points screen-LEFT (native convention), hence −adx.
        this.target[i] += (-right[i] * adx + up[i] * ady) * step;
      }
    }

    // WASD/QE movement (native move_camera:598-660). A = +right (screen-left).
    // fly: W/S go along the full view direction (dive when looking down).
    // walk: W/S move in the ground plane (Z held) — like walking while your
    // head (mouse look) turns; Q/E still change height deliberately.
    // 'orbit' mode: pure orbit navigation — movement keys and the move pad
    // are ignored so a stray touch can't walk the camera away.
    const orbit = this.navMode === 'orbit';
    const walk = this.navMode === 'walk';
    const base = walk ? this.walkSpeed : this.flySpeed;
    const shiftSpeed = walk ? this.walkShift : this.flyShift;
    const speed = this.keys.has('shift') ? shiftSpeed : base;
    const mv: [number, number, number] = [0, 0, 0];
    const add = (v: readonly number[], s: number) => {
      mv[0] += v[0] * s;
      mv[1] += v[1] * s;
      mv[2] += v[2] * s;
    };
    if (this.ortho) {
      // ortho can't show forward motion: W/S dolly the focus distance instead
      const factor = Math.max(1 - DOLLY_SENSITIVITY * dt * Math.min(sprint, 5), 0.1);
      if (!orbit && (this.keys.has('w') || this.padMove[1] > 0.3)) {
        this.tDist = Math.max(this.tDist * factor, 0.1);
      }
      if (!orbit && (this.keys.has('s') || this.padMove[1] < -0.3)) {
        this.tDist = Math.min(this.tDist / factor, 1e7);
      }
      if (!orbit && this.spaceMove[1] !== 0) {
        this.tDist = Math.min(1e7, Math.max(0.1, this.tDist * Math.exp(-this.spaceMove[1] * SPACE_ORTHO_DOLLY * dt)));
      }
    } else if (!orbit) {
      // walk uses the horizontal projection of forward (constant Z)
      const rl = Math.hypot(f[0], f[1]) || 1;
      const fwd = walk ? ([f[0] / rl, f[1] / rl, 0] as const) : f;
      if (this.keys.has('w')) {
        add(fwd, 1);
      }
      if (this.keys.has('s')) {
        add(fwd, -1);
      }
      if (this.padMove[1] !== 0) {
        add(fwd, this.padMove[1]); // left pad: forward/back
      }
      if (this.spaceMove[1] !== 0) {
        add(fwd, this.spaceMove[1]); // SpaceMouse push/pull
      }
    }
    if (!orbit) {
      if (this.keys.has('a')) {
        add(right, 1);
      }
      if (this.keys.has('d')) {
        add(right, -1);
      }
      if (this.padMove[0] !== 0) {
        add(right, -this.padMove[0]); // left pad: strafe
      }
      if (this.keys.has('q')) {
        mv[2] += 1; // Q = up
      }
      if (this.keys.has('e')) {
        mv[2] -= 1; // E = down
      }
      // SpaceMouse: sideways push strafes, lift/press rises/sinks (world Z, like Q/E)
      add(right, -this.spaceMove[0]);
      mv[2] += this.spaceMove[2];
    }
    const ml = Math.hypot(mv[0], mv[1], mv[2]);
    if (ml > 1e-6) {
      // divide by max(len,1), not len: keys (len≥1) normalize to full speed as
      // before, but a partly-pushed analog joystick (len<1) keeps its magnitude
      // → speed scales with how far the stick is pushed, up to the settings max.
      const s = (speed * dt) / Math.max(ml, 1);
      if (this.ortho) {
        for (let i = 0; i < 3; i++) {
          this.target[i] += mv[i] * s;
        }
      } else {
        // fly/walk: move the EYE and pin the orbit pivot an epsilon in front of
        // it, so orbiting after moving is essentially look-around at the camera
        // (not a swing around a far point).
        const eye = this.eye(); // uses the current (pre-collapse) distance
        this.orbitDistance = this.tDist = LOOK_NUDGE;
        for (let i = 0; i < 3; i++) {
          this.target[i] = eye[i] + mv[i] * s + f[i] * LOOK_NUDGE;
        }
      }
    }

    // goto animation: smoothstep over target/distance/azimuth/elevation
    if (this.anim) {
      const a = this.anim;
      const t = Math.min(1, (performance.now() - a.start) / 1000 / a.smoothTime);
      const alpha = t * t * (3 - 2 * t);
      for (let i = 0; i < 3; i++) {
        this.target[i] = a.sTarget[i] + (a.eTarget[i] - a.sTarget[i]) * alpha;
      }
      // shortest-path azimuth
      let dAz = a.eAz - a.sAz;
      dAz -= Math.round(dAz / (2 * Math.PI)) * 2 * Math.PI;
      this.azimuth = this.tAz = a.sAz + dAz * alpha;
      this.elevation = this.tEl = a.sEl + (a.eEl - a.sEl) * alpha;
      this.orbitDistance = this.tDist = a.sDist + (a.eDist - a.sDist) * alpha;
      if (t >= 1) {
        this.anim = null;
      }
      return;
    }

    // exponential settle toward targets (native smooth = 1 - exp(-10 dt))
    const s = 1 - Math.exp(-10 * dt);
    const settle = (cur: number, tgt: number) => (Math.abs(tgt - cur) < 1e-5 ? tgt : cur + (tgt - cur) * s);
    const held = this.orbitPoint ? this.toViewFrame(this.orbitPoint) : null;
    const az0 = this.azimuth;
    const el0 = this.elevation;
    this.azimuth = settle(this.azimuth, this.tAz);
    this.elevation = settle(this.elevation, this.tEl);
    this.orbitDistance = settle(this.orbitDistance, this.tDist);
    const hasTurned = this.azimuth !== az0 || this.elevation !== el0;
    if (this.orbitPoint && held && hasTurned) {
      this.holdInViewFrame(this.orbitPoint, held);
    }
  }

  // ---------------------------------------------------------------------------
  // Wheel dolly + orbit around cursor
  // ---------------------------------------------------------------------------

  /** Turn queued wheel notches into travel and move this frame's share of it
   *  (cameraWheel.ts). Each notch is a fraction of the distance to the
   *  anchor (the cursor's surface, or the pivot), at least the min step. */
  private wheelDolly(dt: number) {
    if (this.wheel !== 0) {
      const step = notchStep(this.anchorDistance(), this.wheelMinStep);
      this.dollyQueue = enqueueDolly(this.dollyQueue, this.wheel * step, this.wheelMaxIn, this.wheelMaxOut);
      this.wheel = 0;
    }
    if (this.dollyQueue === 0) {
      return;
    }
    const eps = Math.max(this.anchorDistance() * DOLLY_EPS_FRACTION, 1e-5);
    const { take, rest } = takeDolly(this.dollyQueue, dt, this.wheelMaxIn, this.wheelMaxOut, eps);
    this.dollyQueue = rest;
    this.applyDolly(take);
  }

  /** Distance the wheel step is measured from: eye → anchor (ortho: the focus distance). */
  private anchorDistance(): number {
    if (this.ortho || !this.dollyAnchor) {
      return this.orbitDistance;
    }
    const e = this.eye();
    const a = this.dollyAnchor;
    return Math.hypot(a[0] - e[0], a[1] - e[1], a[2] - e[2]);
  }

  /** Move `m` metres toward the anchor (+) or away (−). Backing off, or far
   *  enough out, it is a scale about the anchor — eye and pivot both, so the
   *  anchor stays put on screen (and backing off a fly / walk pivot at the
   *  eye grows the step again). Going in closer than DOLLY_MIN_DIST it slides
   *  eye, pivot and anchor along the sight line together, so the wheel never
   *  stalls at a surface. Ortho only zooms (scales the focus distance about
   *  the anchor). */
  private applyDolly(m: number) {
    const anchor = this.dollyAnchor ?? this.target;
    if (this.ortho) {
      const d = this.orbitDistance;
      const next = Math.min(ORTHO_DIST_MAX, Math.max(ORTHO_DIST_MIN, d - m));
      this.scaleAbout(anchor, next / d);
      return;
    }
    const e = this.eye();
    const dir: Vec3 = [anchor[0] - e[0], anchor[1] - e[1], anchor[2] - e[2]];
    const dist = Math.hypot(dir[0], dir[1], dir[2]);
    if (dist > 1e-9 && (m < 0 || dist - m >= DOLLY_MIN_DIST)) {
      this.scaleAbout(anchor, (dist - m) / dist);
      return;
    }
    const unit = dist > 1e-9 ? dir.map((v) => v / dist) : this.forward();
    for (let i = 0; i < 3; i++) {
      this.target[i] += unit[i] * m;
      if (this.dollyAnchor) {
        this.dollyAnchor[i] += unit[i] * m;
      }
    }
    this.pivotHint = null; // passing through: no fixed point to mark
    this.dollyPivot = null; // the surface is now behind the camera
  }

  /** Scale eye and pivot about `a` by `k` (the view direction is kept). */
  private scaleAbout(a: ArrayLike<number>, k: number) {
    const ax = a[0],
      ay = a[1],
      az = a[2];
    this.target[0] = ax + (this.target[0] - ax) * k;
    this.target[1] = ay + (this.target[1] - ay) * k;
    this.target[2] = az + (this.target[2] - az) * k;
    this.orbitDistance *= k;
    this.tDist *= k;
    this.markPivot([ax, ay, az]);
  }

  /** `p` relative to the eye, in the view's (screen-left, up, forward) frame. */
  private toViewFrame(p: Readonly<Vec3>): Vec3 {
    const { f, right, up } = this.axes();
    const e = this.eye();
    const d = [p[0] - e[0], p[1] - e[1], p[2] - e[2]];
    const dot = (v: readonly number[]) => d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
    return [dot(right), dot(up), dot(f)];
  }

  /** Re-seat the pivot so `p` sits at `local` in the (just turned) view
   *  frame: the camera swings rigidly around `p` (orbit around cursor). */
  private holdInViewFrame(p: Readonly<Vec3>, local: Readonly<Vec3>) {
    const { f, right, up } = this.axes();
    for (let i = 0; i < 3; i++) {
      const eye = p[i] - (right[i] * local[0] + up[i] * local[1] + f[i] * local[2]);
      this.target[i] = eye + f[i] * this.orbitDistance;
    }
  }

  /** Record the point the view turns / zooms around for the pivot marker —
   *  never while the SpaceMouse moves the view (it steers the eye; its own
   *  crosshair marks what it aims at). */
  private markPivot(point: Readonly<Vec3> | Float64Array | null) {
    if (this.isSpaceMouseMoving()) {
      this.pivotHint = null;
      return;
    }
    this.pivotHint = point ? { point: [point[0], point[1], point[2]], t: performance.now() } : this.pivotHint;
  }

  private isSpaceMouseMoving(): boolean {
    return this.spaceMove.some((v) => v !== 0) || this.spaceLook.some((v) => v !== 0);
  }

  /** A pan, move key, pad or SpaceMouse input ends the wheel's and the
   *  orbit drag's borrowed points; orbit / wheel input keeps its own. Queued
   *  wheel travel carries on (toward the pivot once its anchor is gone) — a
   *  touch pinch pans and dollies at once. */
  private dropStaleAnchors() {
    const isPanning = this.panDX !== 0 || this.panDY !== 0 || MOVE_KEYS.some((k) => this.keys.has(k));
    const isOther =
      isPanning || this.padMove.some((v) => v !== 0) || this.padLook.some((v) => v !== 0) || this.isSpaceMouseMoving();
    if (isOther) {
      this.dollyAnchor = null;
      this.orbitPoint = null;
      this.dollyPivot = null;
      this.pivotHint = null; // the marked point no longer anchors what moves
      return;
    }
    if (this.wheel !== 0) {
      this.orbitPoint = null;
    }
    if (this.orbitDX !== 0 || this.orbitDY !== 0) {
      this.dollyAnchor = null;
    }
  }

  private dropNavAnchors() {
    this.dollyQueue = 0;
    this.dollyAnchor = null;
    this.orbitPoint = null;
    this.dollyPivot = null;
  }

  /** The renderer's depth pick for the wheel's anchor landed (null = sky:
   *  keep the provisional point on the cursor's sight line). A hit also
   *  becomes the pivot of the next orbit drag. */
  setDollyAnchor(point: Readonly<Vec3> | null) {
    if (point && this.dollyAnchor && this.dollyToCursor) {
      this.dollyAnchor = [point[0], point[1], point[2]];
      this.dollyPivot = [point[0], point[1], point[2]];
    }
  }

  /** The renderer's depth pick for an orbit drag landed: orbit around it
   *  while the drag lasts (null = sky: keep what the drag started with). */
  setOrbitPoint(point: Readonly<Vec3> | null) {
    if (point && this.isOrbitDrag && this.orbitAroundCursor) {
      this.seatOrbitPoint(point);
    }
  }

  /** Orbit around `point` from now on. In perspective the pivot also moves
   *  onto the sight line at the point's depth (the eye stays), so later pans
   *  and wheel steps scale with what you are looking at. */
  private seatOrbitPoint(point: Readonly<Vec3>) {
    this.orbitPoint = [point[0], point[1], point[2]];
    if (this.ortho) {
      return;
    }
    const depth = this.toViewFrame(point)[2];
    if (depth <= DOLLY_MIN_DIST) {
      return;
    }
    const f = this.forward();
    const e = this.eye();
    for (let i = 0; i < 3; i++) {
      this.target[i] = e[i] + f[i] * depth;
    }
    this.orbitDistance = this.tDist = depth;
  }

  /** On a wheel event with dolly to cursor on: keep the anchor while the
   *  cursor stays and the wheel keeps turning, otherwise aim a new one on
   *  the cursor's sight line and ask for the surface there. */
  private aimDollyAnchor(x: number, y: number, w: number, h: number, pick: (x: number, y: number) => void) {
    const now = performance.now();
    const last = this.anchorCursor;
    const isFresh =
      this.dollyAnchor !== null &&
      Math.hypot(x - last.x, y - last.y) <= ANCHOR_MOVE_PX &&
      now - last.t <= ANCHOR_STALE_MS;
    this.anchorCursor = { x, y, t: now };
    if (isFresh) {
      return;
    }
    const ndcX = (2 * x) / Math.max(w, 1) - 1;
    const ndcY = 1 - (2 * y) / Math.max(h, 1);
    const aspect = Math.max(w, 1) / Math.max(h, 1);
    const f = this.forward();
    this.dollyAnchor = provisionalAnchor(this.eye(), f, ndcX, ndcY, aspect, Math.tan(this.fovY / 2), this.focusDist);
    this.dollyPivot = null; // until the pick finds geometry here
    pick(x, y);
  }

  /** Discard every accumulated input (kiosk lock). */
  private dropInput() {
    this.orbitDX = this.orbitDY = this.panDX = this.panDY = this.wheel = 0;
    this.padMove = [0, 0];
    this.padLook = [0, 0];
    this.spaceMove = [0, 0, 0];
    this.spaceLook = [0, 0];
    for (const k of MOVE_KEYS) {
      this.keys.delete(k);
    }
  }

  /** The dominant input this frame, for onUserInput. */
  private inputKind(): CameraInputKind {
    if (this.touches.size > 0) {
      return 'touch';
    }
    if (this.wheel !== 0 || this.dollyQueue !== 0) {
      return 'dolly';
    }
    if (this.panDX !== 0 || this.panDY !== 0) {
      return 'pan';
    }
    if (this.orbitDX !== 0 || this.orbitDY !== 0) {
      return 'orbit';
    }
    return 'fly';
  }

  get animating(): boolean {
    return this.anim !== null;
  }

  /** Resolves once the current move (dolly / goToPose / snapView) has landed.
   *  The render loop drives the animation, so this polls per frame; the cap
   *  keeps a command from hanging if that loop is stalled (hidden tab) or
   *  something else cancels the move. */
  settled(maxMs = 3000): Promise<void> {
    if (!this.anim) {
      return Promise.resolve();
    }
    const t0 = performance.now();
    return new Promise((resolve) => {
      const tick = () => {
        if (!this.anim || performance.now() - t0 > maxMs) {
          resolve();
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  // View + projection (both reversed-Z). Perspective: infinite far.
  // Orthographic: half-height from the focus distance (matches perspective
  // framing at the focal plane); depth slab [orthoNear, orthoFar].
  viewProj(aspect: number): Mat4 {
    return this.buildViewProj(aspect, 0, 0, 0, true);
  }

  /** The same matrix with the world REBASED on `origin`: clip = vp * (world -
   *  origin). Built from the f64 camera state, so the translation terms stay
   *  small and survive the f32 upload — at 10 km an absolute f32 coordinate
   *  resolves to only ~1 mm, which is what makes distant geometry speckle.
   *  Does NOT touch `lastView` (the cull pass works in absolute world space). */
  viewProjRelative(aspect: number, origin: readonly [number, number, number]): Mat4 {
    return this.buildViewProj(aspect, origin[0], origin[1], origin[2], false);
  }

  private buildViewProj(aspect: number, ox: number, oy: number, oz: number, record: boolean): Mat4 {
    const [eyeX, eyeY, eyeZ] = this.eye();
    // rebase in f64 BEFORE the matrix math: the subtraction is exact here and
    // the products below then stay small
    const ex = eyeX - ox;
    const ey = eyeY - oy;
    const ez = eyeZ - oz;
    const f = this.forward();
    // right-handed look_at basis (camera x = screen-right = cross(fwd, up))
    let rx = f[1],
      ry = -f[0];
    const rl = Math.hypot(rx, ry) || 1;
    rx /= rl;
    ry /= rl;
    const ux = ry * f[2],
      uy = -rx * f[2],
      uz = rx * f[1] - ry * f[0];

    const v = [
      rx,
      ux,
      -f[0],
      0,
      ry,
      uy,
      -f[1],
      0,
      0,
      uz,
      -f[2],
      0,
      -(rx * ex + ry * ey),
      -(ux * ex + uy * ey + uz * ez),
      f[0] * ex + f[1] * ey + f[2] * ez,
      1,
    ];
    if (record) {
      this.lastView.set(v);
    }

    const p = new Array(16).fill(0);
    if (this.ortho) {
      const halfH = this.focusDist * Math.tan(this.fovY / 2);
      const halfW = halfH * aspect;
      this.orthoHalfH = halfH;
      const n = this.orthoNear;
      const fr = Math.max(this.orthoFar, n + 0.01);
      // reversed-Z: depth = (far + z_view) / (far - near), w = 1
      p[0] = 1 / halfW;
      p[5] = 1 / halfH;
      p[10] = 1 / (fr - n);
      p[14] = fr / (fr - n);
      p[15] = 1;
      this.lastP00 = p[0];
      this.lastP11 = p[5];
    } else {
      const pf = 1 / Math.tan(this.fovY / 2);
      // reversed-Z infinite far (depth 1 at near, 0 at infinity)
      p[0] = pf / aspect;
      p[5] = pf;
      p[11] = -1;
      p[14] = this.near;
      this.lastP00 = p[0];
      this.lastP11 = pf;
      this.orthoHalfH = 0;
    }

    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        let sum = 0;
        for (let k = 0; k < 4; k++) {
          sum += p[k * 4 + r] * v[c * 4 + k];
        }
        out[c * 4 + r] = sum;
      }
    }
    return out;
  }

  /** true while the spacebar is held (Space+LMB = fly to point, native style) */
  get spaceHeld(): boolean {
    return this.keys.has(' ');
  }

  /** Hand a live touch over to a viewport tool (the measure aim loupe). The
   *  camera drops it from its gesture set and ignores EVERY touch gesture while
   *  anything is claimed, so the view stays frozen while the tool aims — a
   *  second finger landing mid-aim must not slide the scene out from under the
   *  crosshair. Released automatically when the finger lifts. */
  claimPointer(pointerId: number) {
    this.touches.delete(pointerId);
    this.claimed.add(pointerId);
  }

  releasePointer(pointerId: number) {
    this.claimed.delete(pointerId);
  }

  /** Wire the canvas and keyboard. `pick` asks the renderer for the surface
   *  under a CSS pixel; the answer comes back through flyTo / rePivot /
   *  setDollyAnchor / setOrbitPoint, per kind. */
  attach(canvas: HTMLCanvasElement, pick: (x: number, y: number, kind: CameraPickKind) => void) {
    let button = -1;
    // touch gestures: one finger = look/orbit (past TOUCH_SLOP), two fingers =
    // pan (their centroid) + pinch = dolly. Mouse keeps the button-based
    // mapping below.
    const touches = this.touches;
    const centroidDist = () => {
      const pts = [...touches.values()];
      const cx = (pts[0].x + pts[1].x) / 2;
      const cy = (pts[0].y + pts[1].y) / 2;
      return { cx, cy, d: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) };
    };
    canvas.style.touchAction = 'none'; // we own all touch gestures on the canvas
    // Windows fires `contextmenu` after the right button's mouseup, at the
    // element under the cursor — not the canvas holding the capture — so a pan
    // dragged off the viewport would pop the browser menu there, or the menu of
    // whatever panel it lands on (hierarchy, tables, dock tabs). Swallow the one
    // that ends a right-button press that began on the canvas, in the window's
    // capture phase so no panel handler sees it.
    const swallowNextContextMenu = () => {
      const swallow = (e: MouseEvent) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        stop();
      };
      const timer = window.setTimeout(() => stop(), CONTEXT_MENU_GRACE_MS);
      const stop = () => {
        window.clearTimeout(timer);
        window.removeEventListener('contextmenu', swallow, true);
      };
      window.addEventListener('contextmenu', swallow, true);
    };

    // A text selection dragged in from a panel (press in the hierarchy, release
    // over the viewport) can take in the canvas. A press inside a selection
    // makes Chrome start a native drag of it, which pointercancels the canvas
    // and stops the orbit / pan a few px in, every time, until something else
    // replaces the selection. So a press on the canvas drops any selection,
    // and a native drag never starts from the canvas.
    canvas.addEventListener('dragstart', (e) => e.preventDefault());

    canvas.addEventListener('pointerdown', (e) => {
      this.pointerActive = true;
      window.getSelection()?.removeAllRanges();
      if (e.pointerType === 'touch') {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, dragging: false });
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      if (e.button === 0 && this.keys.has(' ')) {
        e.preventDefault();
        pick(e.offsetX, e.offsetY, 'fly'); // Space+LMB: fly to the clicked point
        return;
      }
      if (e.altKey && e.button === 0) {
        e.preventDefault();
        pick(e.offsetX, e.offsetY, 'pivot');
        return;
      }
      // Shift+MMB orbits like LMB (the Navisworks / Revit habit) and, like
      // the wheel, is an orbit-style input that leaves fly / walk
      const isCadOrbit = e.button === MMB && e.shiftKey;
      button = isCadOrbit ? 0 : e.button;
      this.isOrbitDrag = button === 0;
      this.orbitPoint = null;
      if (isCadOrbit) {
        this.onOrbitIntent?.();
      }
      if (!this.isOrbitDrag) {
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      // the surface the wheel last zoomed to is the pivot, until orbit
      // around cursor finds one under the cursor (a miss keeps it)
      if (this.dollyPivot) {
        this.seatOrbitPoint(this.dollyPivot);
      }
      // orbit around cursor — not while the pivot sits at the eye (fly /
      // walk look-around), unless Shift+MMB asked for an orbit explicitly
      const wantsCursor = this.orbitAroundCursor && (!this.orbitNeedsShift || e.shiftKey);
      if (wantsCursor && (isCadOrbit || this.orbitDistance > LOOK_PIVOT_MAX)) {
        pick(e.offsetX, e.offsetY, 'orbit');
      }
      canvas.setPointerCapture(e.pointerId);
    });
    const endTouch = (e: PointerEvent) => {
      touches.delete(e.pointerId);
      this.claimed.delete(e.pointerId);
      if (e.pointerType !== 'touch') {
        if (button === RMB && e.button === RMB) {
          swallowNextContextMenu();
        }
        button = -1;
        this.isOrbitDrag = false;
      }
      this.pointerActive = touches.size > 0 || button !== -1;
    };
    canvas.addEventListener('pointerup', endTouch);
    canvas.addEventListener('pointercancel', endTouch);
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') {
        const prev = touches.get(e.pointerId);
        if (!prev || this.claimed.size > 0) {
          return;
        }
        if (touches.size === 1) {
          // dead zone: a tap must not orbit. The first move past the slop
          // re-bases the origin so the drag starts from here, not from the
          // touch-down point.
          if (!prev.dragging) {
            if (Math.hypot(e.clientX - prev.x0, e.clientY - prev.y0) <= TOUCH_SLOP) {
              return;
            }
            prev.dragging = true;
            prev.x = e.clientX;
            prev.y = e.clientY;
            return;
          }
          this.orbitDX += e.clientX - prev.x;
          this.orbitDY += e.clientY - prev.y;
          prev.x = e.clientX;
          prev.y = e.clientY;
        } else if (touches.size === 2) {
          const before = centroidDist();
          prev.x = e.clientX;
          prev.y = e.clientY;
          const after = centroidDist();
          this.panDX += after.cx - before.cx;
          this.panDY += after.cy - before.cy;
          this.wheel += (after.d - before.d) / 60; // pinch = dolly
        } else {
          prev.x = e.clientX;
          prev.y = e.clientY;
        }
        return;
      }
      if (button === 0) {
        this.orbitDX += e.movementX;
        this.orbitDY += this.invertMouseY ? -e.movementY : e.movementY;
      } else if (button === 2 || button === 1) {
        this.panDX += e.movementX;
        this.panDY += e.movementY;
      }
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.onOrbitIntent?.(); // wheel dolly is an orbit-style move
        if (this.inputLocked) {
          return;
        }
        // Chrome on Windows / Linux turns Shift+wheel into a sideways scroll
        const delta = e.shiftKey && e.deltaY === 0 ? e.deltaX : e.deltaY;
        const notches = wheelNotches(delta, e.deltaMode); // + = toward the scene
        // only zooming IN heads for the cursor: backing out moves straight
        // back from the pivot, which stays put (no sideways swing)
        const wantsCursor = this.dollyToCursor && (!this.dollyNeedsShift || e.shiftKey);
        if (wantsCursor && !this.scanEye && notches > 0) {
          this.aimDollyAnchor(e.offsetX, e.offsetY, canvas.clientWidth, canvas.clientHeight, (x, y) =>
            pick(x, y, 'dolly'),
          );
        } else {
          this.dollyAnchor = null;
          if (notches > 0) {
            this.dollyPivot = null; // zooming in on the centre: the old surface is not the target now
          }
        }
        this.wheel += notches;
      },
      { passive: false },
    );
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    // never steal WASD/QE/arrows/space from text editing
    const inEditable = (e: KeyboardEvent): boolean => {
      const t = e.target as HTMLElement | null;
      return (
        !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
      );
    };
    window.addEventListener('keydown', (e) => {
      if (inEditable(e)) {
        return;
      }
      if (e.key === ' ') {
        e.preventDefault(); // held modifier for Space+LMB; stop page scroll
        this.keys.add(' ');
        return;
      }
      const k = e.key.toLowerCase();
      if ('wasdqe'.includes(k) || k === 'shift' || k.startsWith('arrow')) {
        this.keys.add(k);
        if ('wasdqe'.includes(k)) {
          this.onMoveKey?.(); // lets the app leave orbit mode
        }
        if (k.startsWith('arrow')) {
          e.preventDefault();
        }
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
    });
    window.addEventListener('blur', () => this.keys.clear());
  }
}

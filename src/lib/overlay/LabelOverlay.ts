// Scene-label overlay: world-anchored draggable text labels on top of the
// viewport (same projection pattern as MeasureOverlay). Labels are DOM nodes
// (selectable/draggable); leader lines live in one SVG underneath them, drawn
// with lit-html so a label's colour or offset can never become markup.
import { render, svg, type TemplateResult } from 'lit-html';
import { LABEL_FONT_PX } from '../../state/viewer/labelFont';
import { labelsActions } from '../../state/viewer/labels.actions';
import { labelsState, type SceneLabel } from '../../state/viewer/labels.state';
import { projectToScreen } from '../math/project';
import type { V3 } from '../math/quat';
import { addV3, screenToPlane } from '../math/screenPlane';
import type { Renderer } from '../render/renderer';
import { escapeHtml, richTextHtml } from '../richText';

/** rich mode: **bold** spans + newlines; simple mode: plain single line */
function labelHtml(l: SceneLabel, rich: boolean): string {
  return rich ? richTextHtml(l.text) : escapeHtml(l.text);
}

/** A label's opacity fades its background, border and leader line — never
 *  its text. color-mix keeps any CSS colour the picker hands us (hex, named). */
function fade(color: string, opacity: number): string {
  return `color-mix(in srgb, ${color} ${Math.round(opacity * 100)}%, transparent)`;
}

export class LabelOverlay {
  private root: HTMLDivElement;
  private svg: SVGSVGElement;
  private nodes = new Map<number, HTMLDivElement>();
  private host: HTMLElement;
  private renderer: Renderer;
  private builtVersion = -1;

  constructor(host: HTMLElement, renderer: Renderer) {
    this.host = host;
    this.renderer = renderer;
    this.root = document.createElement('div');
    this.root.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:6';
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;overflow:visible';
    this.root.appendChild(this.svg);
    host.appendChild(this.root);
  }

  dispose() {
    this.root.remove();
  }

  private toScreen(p: V3): [number, number] | null {
    const r = this.host.getBoundingClientRect();
    return projectToScreen(this.renderer.viewProjMatrix, r.width, r.height, p);
  }

  /** The world point under the pointer on the camera-facing plane through `through`. */
  private toPlane(e: PointerEvent, through: V3): V3 | null {
    const r = this.host.getBoundingClientRect();
    const rayAt = (x: number, y: number) => this.renderer.screenRay(x, y);
    return screenToPlane(rayAt, r.width, r.height, e.clientX - r.left, e.clientY - r.top, through);
  }

  /** Rebuild label nodes when the set changed; reposition every frame. */
  update() {
    const s = labelsState.get();
    // presentation mute: hide the whole overlay, keep the items untouched
    this.root.style.display = s.muted ? 'none' : '';
    if (s.muted) {
      return;
    }
    if (s.version !== this.builtVersion) {
      this.builtVersion = s.version;
      this.rebuild(s.items, s.richText, s.leaderColor, s.dragLocked);
    }
    const lines: TemplateResult[] = [];
    for (const l of s.items) {
      const node = this.nodes.get(l.id);
      if (!node) {
        continue;
      }
      if (l.muted) {
        node.style.display = 'none';
        continue;
      }
      // the box stands at anchor + offset in the WORLD, so it stays on the
      // model as the view moves
      const isOffset = l.offset.some((v) => v !== 0);
      const box = this.toScreen(isOffset ? addV3(l.anchor, l.offset) : l.anchor);
      if (!box) {
        node.style.display = 'none';
        continue;
      }
      node.style.display = '';
      const [x, y] = box;
      node.style.left = `${x}px`;
      node.style.top = `${y}px`;
      const at = isOffset ? this.toScreen(l.anchor) : null;
      if (at) {
        const c = fade(l.leaderColor ?? s.leaderColor, l.opacity);
        lines.push(
          svg`<line x1=${at[0]} y1=${at[1]} x2=${x} y2=${y} stroke=${c} stroke-width="1.5"></line><circle cx=${at[0]} cy=${at[1]} r="2.5" fill=${c}></circle>`,
        );
      }
    }
    // lit diffs against the last frame: unchanged attributes are not touched
    render(lines, this.svg);
  }

  private rebuild(items: SceneLabel[], rich: boolean, leaderColor: string, dragLocked: boolean) {
    const seen = new Set<number>();
    for (const l of items) {
      seen.add(l.id);
      let node = this.nodes.get(l.id);
      if (!node) {
        node = document.createElement('div');
        node.style.cssText =
          'position:absolute;transform:translate(-50%,-50%);pointer-events:auto;cursor:grab;' +
          // touch-action:none so a touch-drag moves the label instead of the
          // browser hijacking it to pan/zoom the page (no pointermove otherwise)
          'touch-action:none;padding:2px 6px;font-family:sans-serif;white-space:pre;user-select:none;' +
          // as wide as its text: an absolute box near the right edge would
          // otherwise shrink to the space left and cut the text off
          'width:max-content;';
        this.wireEvents(node, l.id);
        this.root.appendChild(node);
        this.nodes.set(l.id, node);
      }
      node.innerHTML = labelHtml(l, rich);
      node.style.background = fade(l.bg, l.opacity);
      node.style.color = l.textColor;
      node.style.fontSize = `${l.fontSize ?? LABEL_FONT_PX}px`;
      // unselected border matches the leader line, faded alike; the selection
      // dash stays opaque so a faint label still reads as selected
      node.style.border = l.selected
        ? '1.5px dashed #000000'
        : `1px solid ${fade(l.leaderColor ?? leaderColor, l.opacity)}`;
      node.style.whiteSpace = rich ? 'normal' : 'pre';
      node.style.cursor = dragLocked ? 'pointer' : 'grab';
    }
    for (const [id, node] of this.nodes) {
      if (!seen.has(id)) {
        node.remove();
        this.nodes.delete(id);
      }
    }
  }

  private wireEvents(node: HTMLDivElement, id: number) {
    node.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      // every click (drag, ctrl+select, alt+move) finds the row in the list
      labelsActions.reveal(id);
      if (e.ctrlKey) {
        labelsActions.toggleSelect(id);
        return;
      }
      // alt+click arms Move for this label (the panel's crosshair button):
      // the next model click relocates its anchor
      if (e.altKey) {
        labelsActions.startReposition(id);
        return;
      }
      const { items, dragLocked } = labelsState.get();
      const l = items.find((x) => x.id === id);
      if (!l || dragLocked) {
        return;
      }
      const pre: [number, number, number] = [l.offset[0], l.offset[1], l.offset[2]];
      // drag on the camera-facing plane through the box's world position: the
      // pointer's movement on that plane is the change of the world offset
      const through = addV3(l.anchor, pre);
      const start = this.toPlane(e, through);
      if (!start) {
        return;
      }
      node.setPointerCapture(e.pointerId);
      node.style.cursor = 'grabbing';
      const move = (ev: PointerEvent) => {
        const hit = this.toPlane(ev, through);
        if (hit) {
          labelsActions.dragMove(id, [
            pre[0] + hit[0] - start[0],
            pre[1] + hit[1] - start[1],
            pre[2] + hit[2] - start[2],
          ]);
        }
      };
      const up = () => {
        node.style.cursor = 'grab';
        node.removeEventListener('pointermove', move);
        node.removeEventListener('pointerup', up);
        labelsActions.dragEnd(id, pre);
      };
      node.addEventListener('pointermove', move);
      node.addEventListener('pointerup', up);
    });
  }
}

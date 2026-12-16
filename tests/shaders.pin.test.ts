// Pins the exact WGSL text produced by every shader entry point
// (src/lib/render/shaders/), so a refactor of them is provably a pure move. Regenerate snapshots only
// for intentional shader changes (npx vitest run -u).
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  cubeBlitWgsl,
  panoWgsl,
  pointsWgsl,
  cullWgsl,
  hzbWgsl,
  indexWidthWgsl,
  lineWgsl,
  markerWgsl,
  measureSnapWgsl,
  outlineWgsl,
  padListWgsl,
  pickDepthWgsl,
  pickItemIdWgsl,
  postWgsl,
  renderVpWgsl,
  renderWgsl,
  sortScanWgsl,
  sortScatterWgsl,
  vbaoWgsl,
  viewCubeWgsl,
} from '../src/lib/render/shaders';

function sha(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

describe('shader text pins', () => {
  it('produces byte-identical WGSL for every entry point and variant', () => {
    const hashes: Record<string, string> = {};
    for (const pass2 of [false, true]) {
      for (const vp of [false, true]) {
        hashes[`cullWgsl(${pass2},${vp})`] = sha(cullWgsl(pass2, vp));
      }
    }
    hashes['padListWgsl()'] = sha(padListWgsl());
    hashes['sortScanWgsl()'] = sha(sortScanWgsl());
    for (const vp of [false, true]) {
      hashes[`sortScatterWgsl(${vp})`] = sha(sortScatterWgsl(vp));
    }
    for (const msaa of [false, true]) {
      hashes[`hzbWgsl(${msaa})`] = sha(hzbWgsl(msaa));
      hashes[`vbaoWgsl(${msaa})`] = sha(vbaoWgsl(msaa));
      hashes[`postWgsl(${msaa})`] = sha(postWgsl(msaa));
      hashes[`outlineWgsl(${msaa})`] = sha(outlineWgsl(msaa));
      hashes[`pickDepthWgsl(${msaa})`] = sha(pickDepthWgsl(msaa));
      hashes[`pickItemIdWgsl(${msaa})`] = sha(pickItemIdWgsl(msaa));
    }
    for (const quantized of [false, true]) {
      hashes[`renderWgsl(${quantized})`] = sha(renderWgsl(quantized));
    }
    hashes['renderVpWgsl()'] = sha(renderVpWgsl());
    hashes['lineWgsl()'] = sha(lineWgsl());
    hashes['markerWgsl()'] = sha(markerWgsl());
    for (const width of [1, 2] as const) {
      hashes[`measureSnapWgsl(${width})`] = sha(measureSnapWgsl(width));
      hashes[`indexWidthWgsl(${width})`] = sha(indexWidthWgsl(width));
    }
    hashes['cubeBlitWgsl()'] = sha(cubeBlitWgsl());
    hashes['panoWgsl(false)'] = sha(panoWgsl(false));
    hashes['panoWgsl(true)'] = sha(panoWgsl(true));
    hashes['pointsWgsl()'] = sha(pointsWgsl());
    hashes['viewCubeWgsl()'] = sha(viewCubeWgsl());
    expect(hashes).toMatchSnapshot();
  });
});

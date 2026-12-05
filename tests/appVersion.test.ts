// The version line the app shows: the build ref of a container build after it.
import { describe, expect, it } from 'vitest';
import { versionLabel } from '../src/lib/appVersion';

describe('versionLabel', () => {
  it('adds the branch and commit of a container build', () => {
    expect(versionLabel('BRANCHBUILD-12', 'ui/improvments_des4#1a2b3c4')).toBe(
      'BRANCHBUILD-12 (ui/improvments_des4#1a2b3c4)',
    );
  });

  it('is just the version for a local build', () => {
    expect(versionLabel('0.26.15', '')).toBe('0.26.15');
  });
});

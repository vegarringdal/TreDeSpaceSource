import { describe, expect, it } from 'vitest';
import { fileBaseName, fileStamp, stampedFileName } from '../src/lib/download';

// 3 Dec 2026, 09:05 local time — single digits show the zero padding
const NOW = new Date(2026, 11, 3, 9, 5);

describe('stampedFileName', () => {
  it('adds the date stamp and the extension to the typed name', () => {
    expect(fileStamp(NOW)).toBe('2026_12_03_0905');
    expect(stampedFileName('Tredespace_Settings', 'x', '.json', NOW)).toBe('Tredespace_Settings_2026_12_03_0905.json');
  });

  it('falls back to the default when the field is empty or only unsafe characters', () => {
    expect(stampedFileName('', 'Labels', '.json', NOW)).toBe('Labels_2026_12_03_0905.json');
    expect(stampedFileName('   ', 'Labels', '.json', NOW)).toBe('Labels_2026_12_03_0905.json');
    expect(stampedFileName('///', 'Labels', '.json', NOW)).toBe('Labels_2026_12_03_0905.json');
  });

  it('makes the name file-safe but keeps spaces, dots and dashes', () => {
    expect(stampedFileName('Pump a/b: v2.1', 'x', '.json', NOW)).toBe('Pump a_b_ v2.1_2026_12_03_0905.json');
  });

  it('puts the stamp before a typed extension instead of after it', () => {
    expect(stampedFileName('Area 7.json', 'x', '.json', NOW)).toBe('Area 7_2026_12_03_0905.json');
    expect(stampedFileName('Intro.tdanim.json', 'x', '.tdanim.json', NOW)).toBe('Intro_2026_12_03_0905.tdanim.json');
    expect(stampedFileName('Intro.json', 'x', '.tdanim.json', NOW)).toBe('Intro_2026_12_03_0905.tdanim.json');
  });
});

describe('fileBaseName', () => {
  it('drops the extension of a loaded file, .tdanim.json as one', () => {
    expect(fileBaseName('Labels_2026_12_03_1412.json')).toBe('Labels_2026_12_03_1412');
    expect(fileBaseName('Intro_2026_12_03_0905.tdanim.json')).toBe('Intro_2026_12_03_0905');
    expect(fileBaseName('v2.1 plan.JSON')).toBe('v2.1 plan');
    expect(fileBaseName('no-extension')).toBe('no-extension');
  });
});

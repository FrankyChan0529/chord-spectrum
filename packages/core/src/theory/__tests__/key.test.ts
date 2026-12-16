import { describe, expect, it } from 'vitest';
import {
  createKey,
  harmonicMinorPcs,
  keyDisplayName,
  keyFifths,
  majorDegreeOfPc,
  prefersFlats,
  scalePcs,
  spellScale,
} from '../index';

describe('key', () => {
  it('常见调号升降数正确', () => {
    expect(keyFifths(createKey('C', 'major'))).toBe(0);
    expect(keyFifths(createKey('G', 'major'))).toBe(1);
    expect(keyFifths(createKey('F', 'major'))).toBe(-1);
    expect(keyFifths(createKey('D', 'major'))).toBe(2);
    expect(keyFifths(createKey('Bb', 'major'))).toBe(-2);
    expect(keyFifths(createKey('F#', 'major'))).toBe(6);
    expect(keyFifths(createKey('A', 'minor'))).toBe(0);
    expect(keyFifths(createKey('E', 'minor'))).toBe(1);
    expect(keyFifths(createKey('D', 'dorian'))).toBe(0);
    expect(keyFifths(createKey('C', 'major'))).toBe(0);
  });

  it('超出 −7..+7 的调号抛出错误', () => {
    expect(() => createKey('G#', 'major')).toThrow();
    expect(() => createKey('Cb', 'major')).not.toThrow();
  });

  it('调式音阶与和声小调', () => {
    expect(scalePcs(createKey('C', 'major'))).toEqual([0, 2, 4, 5, 7, 9, 11]);
    expect(scalePcs(createKey('D', 'dorian'))).toEqual([2, 4, 5, 7, 9, 11, 0]);
    expect([...scalePcs(createKey('A', 'minor'))].sort((a, b) => a - b)).toEqual(
      scalePcs(createKey('C', 'major')),
    );
    expect(harmonicMinorPcs(createKey('A', 'minor'))?.[6]).toBe(8);
    expect(harmonicMinorPcs(createKey('C', 'major'))).toBeNull();
  });

  it('降号偏好与音阶拼写', () => {
    expect(prefersFlats(createKey('F', 'major'))).toBe(true);
    expect(prefersFlats(createKey('G', 'major'))).toBe(false);
    expect(spellScale(createKey('D', 'major'))).toEqual(['D', 'E', 'F#', 'G', 'A', 'B', 'C#']);
    expect(spellScale(createKey('Bb', 'major'))).toEqual(['Bb', 'C', 'D', 'Eb', 'F', 'G', 'A']);
    expect(spellScale(createKey('A', 'minor'))).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
  });

  it('大调参考级数与变音映射', () => {
    expect(majorDegreeOfPc(0, 8)).toEqual({ degree: 6, accidental: -1 });
    expect(majorDegreeOfPc(0, 10)).toEqual({ degree: 7, accidental: -1 });
    expect(majorDegreeOfPc(0, 1)).toEqual({ degree: 2, accidental: -1 });
    expect(majorDegreeOfPc(0, 6)).toEqual({ degree: 5, accidental: -1 });
  });

  it('显示名', () => {
    expect(keyDisplayName(createKey('Bb', 'major'))).toBe('B♭ 大调');
    expect(keyDisplayName(createKey('A', 'minor'))).toBe('A 小调');
    expect(keyDisplayName(createKey('D', 'dorian'))).toBe('D Dorian');
  });
});

import { describe, expect, it } from 'vitest';
import {
  arrangeBlocks,
  average,
  bestVoicing,
  voicingCandidates,
} from '../index';
import { chordPcs, createChord, pcOf } from '../../theory';

describe('voicing 排列与声部进行', () => {
  it('任意和弦候选都落在音域内且由和弦音构成', () => {
    const chords = ['maj', 'min', 'maj7', 'm7', '7', '9', '13', 'm7b5', 'dim7', '7alt', 'sus4'];
    for (const quality of chords) {
      const chord = createChord('C', quality);
      const candidates = voicingCandidates(chord, { range: [48, 84] });
      expect(candidates.length).toBeGreaterThanOrEqual(1);
      const pcs = chordPcs(chord);
      for (const voicing of candidates) {
        expect(voicing.length).toBeGreaterThanOrEqual(3);
        expect(voicing.length).toBeLessThanOrEqual(5);
        expect(Math.min(...voicing)).toBeGreaterThanOrEqual(48);
        expect(Math.max(...voicing)).toBeLessThanOrEqual(84);
        for (const pitch of voicing) expect(pcs).toContain(pcOf(pitch));
      }
    }
  });

  it('三和弦默认排列为 4 声部；C 大三贴近 C3 G3 C4 E4', () => {
    const voicing = bestVoicing(createChord('C', 'maj'));
    expect(voicing.length).toBe(4);
    expect(voicing).toEqual([48, 55, 60, 64]);
  });

  it('指定转位时低音为对应和弦音', () => {
    const chord = createChord('C', 'maj');
    const first = voicingCandidates(chord, { inversion: 1 })[0] ?? [];
    expect(pcOf(first[0] ?? 0)).toBe(4);
    const second = voicingCandidates(chord, { inversion: 2 })[0] ?? [];
    expect(pcOf(second[0] ?? 0)).toBe(7);
  });

  it('根音省略（高阶）不包含根音', () => {
    const chord = createChord('C', '9');
    const rootless = voicingCandidates(chord, { style: 'rootless' })[0] ?? [];
    expect(rootless.some((pitch) => pcOf(pitch) === 0)).toBe(false);
    expect(rootless.length).toBeGreaterThanOrEqual(3);
  });

  it('声部进行 DP：相邻和弦保持平滑移动，锁定块固定', () => {
    const c = createChord('C', 'maj7');
    const f = createChord('F', 'maj7');
    const g = createChord('G', '7');
    const result = arrangeBlocks(
      [
        { id: 'a', chord: c, style: 'smooth', inversion: 'auto', range: [48, 84] },
        { id: 'b', chord: f, style: 'smooth', inversion: 'auto', range: [48, 84] },
        { id: 'c', chord: g, style: 'smooth', inversion: 'auto', range: [48, 84], fixedNotes: [43, 50, 53, 59] },
      ],
      { key: { tonicPc: 0, tonicName: 'C', mode: 'major' } },
    );
    expect(Object.keys(result)).toEqual(['a', 'b', 'c']);
    expect(result.c?.slice().sort((x, y) => x - y)).toEqual([43, 50, 53, 59]);
    const movement = result.a && result.b ? result.a.reduce((sum, pitch, index) => sum + Math.abs(pitch - (result.b?.[index] ?? pitch)), 0) : 0;
    expect(movement).toBeLessThan(24);
  });

  it('低声部适配：有旋律时排列重心下移，避免叠在旋律之上', () => {
    const chord = createChord('C', 'maj');
    const base = arrangeBlocks([{ id: 'a', chord, style: 'smooth', inversion: 'auto', range: [48, 84], startTick: 0, durationTicks: 3840 }], {})['a'] ?? [];
    const adapted = arrangeBlocks(
      [
        {
          id: 'a',
          chord,
          style: 'smooth',
          inversion: 'auto',
          range: [48, 84],
          startTick: 0,
          durationTicks: 3840,
          avoidMelody: true,
          melodyNotes: [{ id: 'm', pitch: 72, startTick: 0, durationTicks: 3840, velocity: 90, source: 'manual' }],
        },
      ],
      {},
    )['a'] ?? [];
    expect(base.length).toBeGreaterThanOrEqual(3);
    expect(adapted.length).toBeGreaterThanOrEqual(3);
    expect(average(adapted)).toBeLessThanOrEqual(average(base));
    expect(Math.max(...adapted)).toBeLessThanOrEqual(72);
  });

  it('旋律避让：高音旋律时不叠在旋律之上', () => {
    const chord = createChord('C', 'maj');
    const blocked = arrangeBlocks(
      [
        {
          id: 'a',
          chord,
          style: 'smooth',
          inversion: 'auto',
          range: [48, 84],
          startTick: 0,
          durationTicks: 3840,
          avoidMelody: true,
          melodyNotes: [{ id: 'm', pitch: 72, startTick: 0, durationTicks: 1920, velocity: 90, source: 'manual' }],
        },
      ],
      {},
    )['a'] ?? [];
    expect(Math.max(...blocked)).toBeLessThanOrEqual(72);
  });
});

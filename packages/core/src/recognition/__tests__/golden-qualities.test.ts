/**
 * 全部 70 种品质的原位识别黄金样例（设计稿 4.2.5：不少于 50 组，覆盖三档全部品质）。
 */
import { describe, expect, it } from 'vitest';
import { recognizeChord } from '../index';
import { ALL_QUALITIES, formatChordSymbol, qualityById, type QualityDef } from '../../theory';
import { KEY_C } from './fixtures';

function rootPositionPitches(quality: QualityDef, rootMidi: number): number[] {
  return quality.tones.map((tone) => rootMidi + tone.semitones);
}

describe('70 种品质原位识别', () => {
  it('品质表数量为 70', () => {
    expect(ALL_QUALITIES).toHaveLength(70);
  });

  it.each(ALL_QUALITIES.map((quality) => [quality.id, quality] as const))(
    'C 根音 %s 原位识别为首选同名同品质',
    (id, quality) => {
      const pitches = rootPositionPitches(qualityById(id), 60);
      const result = recognizeChord(pitches, { key: KEY_C, tier: quality.tier, maxCandidates: 5 });
      expect(result.status).toBe('named');
      expect(result.top).not.toBeNull();
      expect(result.top?.chord.quality).toBe(id);
      expect(result.top?.chord.rootPc).toBe(0);
      expect(result.top?.chord.bassPc ?? null).toBeNull();
      expect(formatChordSymbol(result.top!.chord)).toBe(formatChordSymbol({
        rootPc: 0,
        rootName: 'C',
        quality: id,
        tier: quality.tier,
      }));
      expect(result.top?.reasons.length).toBeGreaterThanOrEqual(3);
      expect(result.top?.extras).toBe(0);
    },
  );

  it('每个候选都能给出至少 2 条理由与缺失/额外音列表', () => {
    for (const quality of ALL_QUALITIES) {
      const pitches = rootPositionPitches(quality, 60);
      const result = recognizeChord(pitches, { key: KEY_C, tier: quality.tier });
      for (const candidate of result.candidates) {
        expect(candidate.reasons.length).toBeGreaterThanOrEqual(2);
        expect(Array.isArray(candidate.missingNotes)).toBe(true);
        expect(Array.isArray(candidate.extraNotes)).toBe(true);
        expect(candidate.confidence).toBeGreaterThanOrEqual(0);
        expect(candidate.confidence).toBeLessThanOrEqual(1);
        expect(candidate.roman.length).toBeGreaterThan(0);
      }
    }
  });
});

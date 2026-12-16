/**
 * 识别性质测试（设计稿 4.2.5）：原位排列识别回原名、移调不变性、确定性、冲突/信息不足边界。
 */
import { describe, expect, it } from 'vitest';
import { recognizeChord } from '../index';
import { ALL_QUALITIES, createKey, defaultSpellPc, formatChordSymbol, pcOf, qualityById, type QualityDef } from '../../theory';
import { KEY_C } from './fixtures';

function formatSymbol(candidate: { chord: Parameters<typeof formatChordSymbol>[0] } | undefined): string | null {
  return candidate ? formatChordSymbol(candidate.chord) : null;
}

function pitchesAt(rootMidi: number, quality: QualityDef): number[] {
  return quality.tones.map((tone) => rootMidi + tone.semitones);
}

describe('识别性质', () => {
  it('12 根音 × 70 品质原位排列：首选根音与品质与原和弦一致', () => {
    const failures: string[] = [];
    for (const quality of ALL_QUALITIES) {
      for (let rootPc = 0; rootPc < 12; rootPc += 1) {
        const rootMidi = 60 + rootPc;
        const result = recognizeChord(pitchesAt(rootMidi, quality), {
          key: KEY_C,
          tier: quality.tier,
        });
        const top = result.top;
        if (!top || top.chord.rootPc !== rootPc || top.chord.quality !== quality.id) {
          failures.push(
            `${quality.id}@${rootPc}: expected ${quality.id}, got ${top ? `${top.chord.rootName}:${top.chord.quality}` : result.status}`,
          );
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it('移调不变性：整体移调（含调性）后首选按同音程移调', () => {
    const samples = ['maj7', 'm7', '7b9', 'sus4', 'm7b5', 'maj9#11', '7alt'];
    for (const id of samples) {
      const quality = qualityById(id);
      const base = pitchesAt(60, quality);
      const baseResult = recognizeChord(base, { key: KEY_C, tier: quality.tier });
      for (const shift of [1, 2, 5, 7, 10, 11]) {
        const shifted = base.map((pitch) => pitch + shift);
        const shiftedKey = createKey(defaultSpellPc(shift, true), 'major');
        const result = recognizeChord(shifted, { key: shiftedKey, tier: quality.tier });
        expect(result.top?.chord.quality).toBe(baseResult.top?.chord.quality);
        expect(result.top?.chord.rootPc).toBe(pcOf((baseResult.top?.chord.rootPc ?? 0) + shift));
        expect(result.top?.score).toBeCloseTo(baseResult.top?.score ?? 0, 10);
        expect(result.top?.coverage).toBeCloseTo(baseResult.top?.coverage ?? 0, 10);
        expect(result.top?.extras).toBe(baseResult.top?.extras);
      }
    }
  });

  it('输入音高顺序不影响首选（仅最低音决定低音）', () => {
    const pitches = [52, 55, 59, 62]; // E3 G3 B3 D4 → Em7
    const shuffled = [62, 52, 59, 55];
    const a = recognizeChord(pitches, { key: KEY_C, tier: 'extended' });
    const b = recognizeChord(shuffled, { key: KEY_C, tier: 'extended' });
    expect(a.top?.chord).toEqual(b.top?.chord);
    expect(a).toEqual(b);
  });

  it('重复音高不改变音级集合与识别结果', () => {
    const once = recognizeChord([60, 64, 67], { key: KEY_C, tier: 'basic' });
    const doubled = recognizeChord([48, 60, 64, 64, 67, 72, 84], { key: KEY_C, tier: 'basic' });
    expect(doubled.top?.chord).toEqual(once.top?.chord);
    expect(doubled.pitchClasses).toEqual([0, 4, 7]);
  });

  it('斜线低音：低音为和弦外音时生成 X/Y 候选（扩展档及以上）', () => {
    const slash = recognizeChord([49, 60, 64, 67], { key: KEY_C, tier: 'extended', maxCandidates: 40 });
    const candidate = slash.candidates.find(
      (item) => item.chord.rootPc === 0 && item.chord.quality === 'maj' && item.chord.bassPc === 1,
    );
    expect(candidate).toBeDefined();
    expect(candidate?.chord.bassName).toBe('Db');
    expect(candidate?.bassFit).toBe(0.5);
    expect(formatSymbol(candidate)).toBe('C/D♭');
    expect(slash.status).toBe('named');
  });

  it('基础档不生成非和弦低音斜线候选', () => {
    const basic = recognizeChord([49, 60, 64, 67], { key: KEY_C, tier: 'basic', maxCandidates: 40 });
    expect(basic.candidates.some((item) => item.bassFit === 0.5)).toBe(false);
  });

  it('密集冲突音簇不强行给和弦名', () => {
    const cluster = [60, 61, 62, 63, 64, 65, 66];
    const result = recognizeChord(cluster, { key: KEY_C, tier: 'advanced' });
    expect(result.status).toBe('conflict');
    expect(result.top).toBeNull();
    expect(result.candidates).toHaveLength(0);
  });
});

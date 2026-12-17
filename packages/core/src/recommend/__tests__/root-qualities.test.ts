import { describe, expect, it } from 'vitest';
import { rankRootQualities } from '../index';
import { createChord, createKey } from '../../theory';

describe('和弦库根音 Top3 参考', () => {
  it('C 大调下 C 根音推荐顺阶和弦并给出理由', () => {
    const result = rankRootQualities({ rootName: 'C', key: createKey('C', 'major'), tier: 'extended', limit: 3 });
    expect(result).toHaveLength(3);
    expect(result[0]?.score).toBeGreaterThanOrEqual(result[1]?.score ?? 0);
    expect(result.map((item) => item.qualityId)).toContain('maj');
    expect(result.map((item) => item.qualityId)).toContain('maj7');
    expect(result[0]?.reasons.length).toBeGreaterThan(0);
    expect(result[0]?.reasons.join('')).toContain('顺阶');
  });

  it('C 大调下 D 根音优先小和弦而非大三和弦', () => {
    const result = rankRootQualities({ rootName: 'D', key: createKey('C', 'major'), tier: 'extended', limit: 3 });
    const top = result.map((item) => item.qualityId);
    expect(top[0]).toMatch(/^(m7|min|m9)$/);
    expect(top).not.toContain('maj');
  });

  it('上下文前后和弦影响排序并保持一致性与数量限制', () => {
    const key = createKey('C', 'major');
    const prevChord = createChord('C', 'maj7');
    const nextChord = createChord('G', '7');
    const a = rankRootQualities({ rootName: 'F', key, tier: 'extended', prevChord, nextChord, limit: 3 });
    const b = rankRootQualities({ rootName: 'F', key, tier: 'extended', prevChord, nextChord, limit: 3 });
    expect(a).toEqual(b);
    expect(a[0]?.qualityId).toBe('maj7');
    expect(a.every((item) => item.reasons.length > 0)).toBe(true);
    expect(rankRootQualities({ rootName: 'F', key, tier: 'basic', limit: 5 })).toHaveLength(5);
  });

  it('基础档只会在基础品质里推荐', () => {
    const result = rankRootQualities({ rootName: 'A', key: createKey('C', 'major'), tier: 'basic', limit: 3 });
    expect(result.every((item) => ['maj', 'min', 'dim', 'aug', 'sus2', 'sus4', 'add9', '6'].includes(item.qualityId))).toBe(true);
  });
});

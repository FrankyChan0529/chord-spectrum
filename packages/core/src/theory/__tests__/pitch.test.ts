import { describe, expect, it } from 'vitest';
import {
  intervalName,
  pcOf,
  midiToFrequency,
  parseNoteName,
  pitchFromNoteName,
  pitchToNoteName,
  withPrettyAccidentals,
} from '../index';

describe('pitch', () => {
  it('pcOf 对负数与越界值安全取模', () => {
    expect(pcOf(60)).toBe(0);
    expect(pcOf(-1)).toBe(11);
    expect(pcOf(13)).toBe(1);
  });

  it('MIDI 频率符合十二平均律（A4=440Hz，C4≈261.63Hz）', () => {
    expect(midiToFrequency(69)).toBeCloseTo(440, 6);
    expect(midiToFrequency(60)).toBeCloseTo(261.6256, 3);
  });

  it('解析 ASCII 与 Unicode 音名及重升重降', () => {
    expect(parseNoteName('Bb')).toEqual({ letter: 'B', accidental: -1, pc: 10 });
    expect(parseNoteName('F#')).toEqual({ letter: 'F', accidental: 1, pc: 6 });
    expect(parseNoteName('E♭').pc).toBe(3);
    expect(parseNoteName('G𝄪').accidental).toBe(2);
    expect(() => parseNoteName('H')).toThrow();
    expect(() => parseNoteName('C###')).toThrow();
  });

  it('带八度音名与 MIDI 互转（C4=60）', () => {
    expect(pitchFromNoteName('C4')).toBe(60);
    expect(pitchFromNoteName('Bb3')).toBe(58);
    expect(pitchFromNoteName('F#5')).toBe(78);
    expect(pitchToNoteName(60)).toBe('C4');
    expect(pitchToNoteName(61)).toBe('C#4');
    expect(pitchToNoteName(61, true)).toBe('Db4');
    expect(pitchToNoteName(58, true)).toBe('Bb3');
  });

  it('pretty 转换与音程名称', () => {
    expect(withPrettyAccidentals('Bb')).toBe('B♭');
    expect(withPrettyAccidentals('F#')).toBe('F♯');
    expect(intervalName(0)).toBe('纯一度');
    expect(intervalName(3)).toBe('小三度');
    expect(intervalName(6)).toContain('三全音');
    expect(intervalName(12)).toBe('纯八度');
    expect(intervalName(14)).toBe('大二度 + 1 个八度');
  });
});

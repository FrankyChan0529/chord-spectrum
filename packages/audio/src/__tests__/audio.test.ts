import { describe, expect, it } from 'vitest';
import { DEFAULT_BASS_INSTRUMENT, effectiveInstrument, instrumentProfile, renderOffline } from '../index';
import { fillAccompaniment } from '@chordspec/core/patterns';
import { createBlock, defaultProject, type Project } from '@chordspec/core/project';
import { createChord } from '@chordspec/core/theory';

function tinyProject(): Project {
  const project = defaultProject();
  project.tempo = 120;
  project.phraseBars = 1;
  project.blocks = [createBlock({ startTick: 0, durationTicks: 3840, chord: createChord('C', 'maj') })];
  project.melody.enabled = true;
  project.melody.notes = [
    { id: 'm1', pitch: 72, startTick: 0, durationTicks: 960, velocity: 100, source: 'manual' },
    { id: 'm2', pitch: 76, startTick: 960, durationTicks: 960, velocity: 95, source: 'manual' },
  ];
  return fillAccompaniment(project, { patternPresetId: 'block_quarter', includeBass: true });
}

describe('audio 音色与离线渲染', () => {
  it('音色注册表与采样式回退', () => {
    expect(instrumentProfile('electric_piano').engine).toBe('synth');
    expect(effectiveInstrument('acoustic_grand_lite').id).toBe('electric_piano');
    expect(effectiveInstrument('finger_bass').id).toBe('synth_bass');
    expect(instrumentProfile('unknown').fallbackId).toBe('electric_piano');
    expect(DEFAULT_BASS_INSTRUMENT).toBe('synth_bass');
  });

  it('离线渲染立体声 PCM：非静音、峰值 ≤ −1 dBFS、长度正确、确定性', () => {
    const project = tinyProject();
    const a = renderOffline(project, { sampleRate: 22050, tailBars: 0 });
    const b = renderOffline(project, { sampleRate: 22050, tailBars: 0 });
    expect(a.sampleRate).toBe(22050);
    expect(a.durationSeconds).toBeCloseTo(2, 5);
    expect(a.channels[0].length).toBe(Math.round(2 * 22050));
    expect(a.peak).toBeGreaterThan(0.01);
    expect(a.peak).toBeLessThanOrEqual(0.891);
    expect(a.trackPeaks.chords).toBeGreaterThan(0);
    expect(a.trackPeaks.melody).toBeGreaterThan(0);
    expect(a.trackPeaks.bass).toBeGreaterThan(0);
    expect(Array.from(a.channels[0].slice(0, 50))).toEqual(Array.from(b.channels[0].slice(0, 50)));
  });

  it('分轨渲染：仅旋律 / 仅和弦，静音轨不发声', () => {
    const project = tinyProject();
    const melodyOnly = renderOffline(project, { sampleRate: 16000, tracks: ['melody'] });
    expect(melodyOnly.trackPeaks.melody).toBeGreaterThan(0);
    expect(melodyOnly.trackPeaks.chords).toBeUndefined();
    const muted = { ...project, melody: { ...project.melody, muted: true } };
    const mutedRender = renderOffline(muted, { sampleRate: 16000, tracks: ['melody'] });
    expect(mutedRender.peak).toBe(0);
  });

  it('归一化与尾部小节', () => {
    const project = tinyProject();
    const normalized = renderOffline(project, { sampleRate: 16000, normalize: true, tailBars: 1 });
    expect(normalized.durationSeconds).toBeCloseTo(4, 5);
    expect(normalized.peak).toBeLessThanOrEqual(0.892);
  });
});

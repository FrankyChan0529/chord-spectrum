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

  it('离线渲染遵循音色选择与音量增益，采样回退与回退合成音色一致', () => {
    const base = tinyProject();
    const withChords = (patch: Partial<Project['chords']>) => ({ ...base, chords: { ...base.chords, ...patch } });
    const organ = renderOffline(withChords({ instrumentId: 'organ' }), { sampleRate: 16000, tracks: ['chords'] });
    const glass = renderOffline(withChords({ instrumentId: 'glass_bell' }), { sampleRate: 16000, tracks: ['chords'] });
    const sample = Array.from(organ.channels[0].slice(0, 3000));
    expect(sample.some((value) => Math.abs(value) > 0.001)).toBe(true);
    expect(sample).not.toEqual(Array.from(glass.channels[0].slice(0, 3000)));
    // 采样音色与回退合成音色输出完全一致
    const lite = renderOffline(withChords({ instrumentId: 'acoustic_grand_lite' }), { sampleRate: 16000, tracks: ['chords'] });
    const ep = renderOffline(withChords({ instrumentId: 'electric_piano' }), { sampleRate: 16000, tracks: ['chords'] });
    expect(Array.from(lite.channels[0].slice(0, 3000))).toEqual(Array.from(ep.channels[0].slice(0, 3000)));
    // 音量为 0 dB 的峰值高于 -18 dB
    const quiet = renderOffline(withChords({ gainDb: -18 }), { sampleRate: 16000, tracks: ['chords'] });
    const normal = renderOffline(withChords({ gainDb: 0 }), { sampleRate: 16000, tracks: ['chords'] });
    expect(quiet.trackPeaks.chords ?? 0).toBeLessThan(normal.trackPeaks.chords ?? 0);
  });

  it('归一化与尾部小节', () => {
    const project = tinyProject();
    const normalized = renderOffline(project, { sampleRate: 16000, normalize: true, tailBars: 1 });
    expect(normalized.durationSeconds).toBeCloseTo(4, 5);
    expect(normalized.peak).toBeLessThanOrEqual(0.892);
  });
});

/**
 * 纯 TypeScript 离线 PCM 合成（设计稿 5.2）：与实时试听共用音色参数与音符数据，
 * 供 WAV 导出与分轨渲染；确定性、不依赖浏览器 AudioContext。
 */
import {
  barTicks,
  normalizeSingleVoice,
  projectTotalTicks,
  type NoteEvent,
  type Project,
} from '@chordspec/core/project';
import { DEFAULT_BASS_INSTRUMENT, DEFAULT_CHORD_INSTRUMENT, DEFAULT_MELODY_INSTRUMENT, effectiveInstrument, type InstrumentProfile } from './instruments';

export type TrackRole = 'chords' | 'bass' | 'melody';

export interface OfflineRenderOptions {
  sampleRate?: number;
  tracks?: TrackRole[];
  startTick?: number;
  endTick?: number;
  tailBars?: number;
  normalize?: boolean;
  maxSeconds?: number;
}

export interface RenderedPcm {
  channels: [Float32Array, Float32Array];
  sampleRate: number;
  durationSeconds: number;
  peak: number;
  /** 各包含轨道的峰值信息（用于分轨导出说明） */
  trackPeaks: Record<string, number>;
}

interface ScheduledNote {
  role: TrackRole;
  note: NoteEvent;
  instrumentId: string;
  gainDb: number;
  pan: number;
}

function midiToHz(pitch: number): number {
  return 440 * 2 ** ((pitch - 69) / 12);
}

function dbToGain(db: number): number {
  return 10 ** (db / 20);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function collectTrackNotes(project: Project, role: TrackRole): ScheduledNote[] {
  if (role === 'chords') {
    if (project.chords.muted) return [];
    return project.blocks.flatMap((block) =>
      block.notes.map((note) => ({ role, note, instrumentId: project.chords.instrumentId, gainDb: project.chords.gainDb, pan: project.chords.pan })),
    );
  }
  if (role === 'bass') {
    if (!project.bass.enabled || project.bass.muted) return [];
    return project.bass.notes.map((note) => ({ role, note, instrumentId: project.bass.instrumentId, gainDb: project.bass.gainDb, pan: project.bass.pan }));
  }
  if (!project.melody.enabled || project.melody.muted) return [];
  const notes = normalizeSingleVoice(project.melody.notes);
  return notes.map((note) => ({ role, note, instrumentId: project.melody.instrumentId, gainDb: project.melody.gainDb, pan: project.melody.pan }));
}

function clipScheduled(notes: ScheduledNote[], startTick: number, endTick: number, tempo: number, ppq: number): { item: ScheduledNote; startSec: number; durationSec: number; velocity: number }[] {
  const result: { item: ScheduledNote; startSec: number; durationSec: number; velocity: number }[] = [];
  for (const item of notes) {
    const noteStart = Math.max(item.note.startTick, startTick);
    const noteEnd = Math.min(item.note.startTick + item.note.durationTicks, endTick);
    if (noteEnd <= noteStart) continue;
    const startSec = ((noteStart - startTick) / ppq) * (60 / tempo);
    const durationSec = ((noteEnd - noteStart) / ppq) * (60 / tempo);
    result.push({ item, startSec, durationSec: Math.max(0.01, durationSec), velocity: item.note.velocity });
  }
  return result;
}

function synthesizeInto(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  startSec: number,
  durationSec: number,
  pitch: number,
  velocity: number,
  gainDb: number,
  pan: number,
  profile: InstrumentProfile,
): void {
  const freq = midiToHz(pitch);
  const attackSamples = Math.max(1, Math.round(profile.attack * sampleRate));
  const decaySamples = Math.max(1, Math.round(profile.decay * sampleRate));
  const releaseSamples = Math.max(1, Math.round(profile.release * sampleRate));
  const noteSamples = Math.max(1, Math.round(durationSec * sampleRate));
  const total = Math.min(left.length, Math.round(startSec * sampleRate) + noteSamples + releaseSamples);
  const startIndex = Math.max(0, Math.round(startSec * sampleRate));
  const velocityGain = (velocity / 127) * 0.7 + 0.3;
  // 与实时引擎一致：峰值 = dB 增益 × 音色增益 × 力度增益 × 0.6，再乘以主输出 0.85
  const baseGain = dbToGain(gainDb) * profile.gain * velocityGain * 0.6 * 0.85;
  const panAngle = ((clamp(pan, -1, 1) + 1) * Math.PI) / 4;
  const gainL = Math.cos(panAngle) * baseGain;
  const gainR = Math.sin(panAngle) * baseGain;
  const twoPiF = (2 * Math.PI * freq) / sampleRate;
  const harmonics = profile.harmonics.slice(0, 4);
  for (let index = startIndex; index < total; index += 1) {
    const offset = index - startIndex;
    let env: number;
    if (offset < attackSamples) env = offset / attackSamples;
    else if (offset < attackSamples + decaySamples) {
      const t = (offset - attackSamples) / decaySamples;
      env = 1 - (1 - profile.sustain) * t;
    } else env = profile.sustain;
    if (offset >= noteSamples) {
      const releasePos = (offset - noteSamples) / releaseSamples;
      if (releasePos >= 1) continue;
      // 与实时引擎 exponentialRampToValueAtTime 一致：指数衰减到 0.0001
      env *= 0.0001 ** releasePos;
    }
    if (env <= 0.0001) continue;
    // 实时引擎基频使用 triangle 振荡器（奇次谐波按 1/k² 衰减），其余泛音为 sine；
    // 离线渲染按同一波形合成，保证导出的 WAV 与试听音色一致。
    const cycles = (freq * offset) / sampleRate;
    const phase = cycles - Math.floor(cycles);
    let sample = 0;
    const fundamental = harmonics[0] ?? 0;
    const triangle = phase < 0.25 ? phase * 4 : phase < 0.75 ? 2 - phase * 4 : phase * 4 - 4;
    sample += fundamental * triangle;
    for (let h = 1; h < harmonics.length; h += 1) {
      const amp = harmonics[h] ?? 0;
      const harmonic = h + 1;
      if (freq * harmonic > sampleRate * 0.45) continue;
      sample += amp * Math.sin(twoPiF * harmonic * offset);
    }
    const value = sample * env;
    left[index] = (left[index] ?? 0) + value * gainL;
    right[index] = (right[index] ?? 0) + value * gainR;
  }
}

function peakOf(channels: [Float32Array, Float32Array]): number {
  let peak = 0;
  for (const channel of channels) {
    for (let i = 0; i < channel.length; i += 1) peak = Math.max(peak, Math.abs(channel[i] ?? 0));
  }
  return peak;
}

function limitChannels(channels: [Float32Array, Float32Array], ceiling: number): void {
  const peak = peakOf(channels);
  if (peak <= ceiling || peak === 0) return;
  const gain = ceiling / peak;
  for (const channel of channels) for (let i = 0; i < channel.length; i += 1) channel[i] = (channel[i] ?? 0) * gain;
}

/** 离线渲染项目为立体声 PCM（可按轨道过滤；输出峰值 ≤ 0.891，即 −1 dBFS）。 */
export function renderOffline(project: Project, options: OfflineRenderOptions = {}): RenderedPcm {
  const sampleRate = options.sampleRate ?? 48000;
  const tracks = options.tracks ?? (['chords', 'bass', 'melody'] as TrackRole[]);
  const startTick = options.startTick ?? 0;
  const endTick = options.endTick ?? Math.max(projectTotalTicks(project), barTicks(project.timeSignature));
  const tailTicks = (options.tailBars ?? 0) * barTicks(project.timeSignature);
  const totalTicks = Math.max(1, endTick - startTick + tailTicks);
  const durationSeconds = Math.min(options.maxSeconds ?? 300, ((totalTicks / 960) * 60) / project.tempo);
  const sampleCount = Math.max(1, Math.round(durationSeconds * sampleRate));
  const left = new Float32Array(sampleCount);
  const right = new Float32Array(sampleCount);
  const trackPeaks: Record<string, number> = {};
  for (const role of tracks) {
    const trackLeft = new Float32Array(sampleCount);
    const trackRight = new Float32Array(sampleCount);
    const notes = collectTrackNotes(project, role);
    const scheduled = clipScheduled(notes, startTick, endTick, project.tempo, 960);
    let maxEnd = 0;
    for (const entry of scheduled) {
      const instrumentId = entry.item.instrumentId || (role === 'melody' ? DEFAULT_MELODY_INSTRUMENT : role === 'bass' ? DEFAULT_BASS_INSTRUMENT : DEFAULT_CHORD_INSTRUMENT);
      const profile = effectiveInstrument(instrumentId);
      synthesizeInto(trackLeft, trackRight, sampleRate, entry.startSec, entry.durationSec, entry.item.note.pitch, entry.velocity, entry.item.gainDb, entry.item.pan, profile);
      maxEnd = Math.max(maxEnd, entry.startSec + entry.durationSec + profile.release);
    }
    trackPeaks[role] = Number(peakOf([trackLeft, trackRight]).toFixed(4));
    for (let i = 0; i < sampleCount; i += 1) {
      left[i] = (left[i] ?? 0) + (trackLeft[i] ?? 0);
      right[i] = (right[i] ?? 0) + (trackRight[i] ?? 0);
    }
    void maxEnd;
  }
  // 尾部 10ms 淡出，避免截断爆音
  const fadeSamples = Math.min(sampleCount, Math.round(0.01 * sampleRate));
  for (let i = 0; i < fadeSamples; i += 1) {
    const gain = 1 - i / fadeSamples;
    const index = sampleCount - 1 - i;
    left[index] = (left[index] ?? 0) * gain;
    right[index] = (right[index] ?? 0) * gain;
  }
  if (options.normalize) {
    const peak = peakOf([left, right]);
    if (peak > 0) {
      const gain = 0.891 / peak;
      for (let i = 0; i < sampleCount; i += 1) {
        left[i] = (left[i] ?? 0) * gain;
        right[i] = (right[i] ?? 0) * gain;
      }
    }
  } else {
    limitChannels([left, right], 0.891);
  }
  return {
    channels: [left, right],
    sampleRate,
    durationSeconds,
    peak: Number(peakOf([left, right]).toFixed(4)),
    trackPeaks,
  };
}

export { peakOf, limitChannels };

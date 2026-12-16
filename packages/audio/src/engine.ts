/**
 * 浏览器实时播放引擎（设计稿 5.2、7.9 AudioEngine）：Web Audio 合成、前瞻调度、位置推导与事件。
 * 离线 WAV 渲染由 synth.ts 的 renderOffline 提供（共享同一份音符与音色参数）。
 */
import { barTicks, normalizeSingleVoice, projectTotalTicks, type Project } from '@chordspec/core/project';
import { effectiveInstrument } from './instruments';

export interface TickRange {
  startTick: number;
  endTick: number;
}

export interface PreviewChordOptions {
  durationBeats?: number;
}

type EngineState = 'stopped' | 'playing' | 'paused';
type EngineEvent = 'state' | 'ended' | 'error';

interface EngineNote {
  tick: number;
  durationTicks: number;
  pitch: number;
  velocity: number;
  instrumentId: string;
  gainDb: number;
  pan: number;
}

interface VoiceHandle {
  oscillators: OscillatorNode[];
  gains: GainNode[];
  stopAt: number;
}

function dbToGain(db: number): number {
  return 10 ** (db / 20);
}

function midiToHz(pitch: number): number {
  return 440 * 2 ** ((pitch - 69) / 12);
}

function collectPlayableNotes(project: Project): EngineNote[] {
  const notes: EngineNote[] = [];
  if (!project.chords.muted) {
    for (const block of project.blocks) {
      for (const note of block.notes) {
        notes.push({ tick: note.startTick, durationTicks: note.durationTicks, pitch: note.pitch, velocity: note.velocity, instrumentId: project.chords.instrumentId, gainDb: project.chords.gainDb, pan: project.chords.pan });
      }
    }
  }
  if (project.bass.enabled && !project.bass.muted) {
    for (const note of project.bass.notes) {
      notes.push({ tick: note.startTick, durationTicks: note.durationTicks, pitch: note.pitch, velocity: note.velocity, instrumentId: project.bass.instrumentId, gainDb: project.bass.gainDb, pan: project.bass.pan });
    }
  }
  if (project.melody.enabled && !project.melody.muted) {
    for (const note of normalizeSingleVoice(project.melody.notes)) {
      notes.push({ tick: note.startTick, durationTicks: note.durationTicks, pitch: note.pitch, velocity: note.velocity, instrumentId: project.melody.instrumentId, gainDb: project.melody.gainDb, pan: project.melody.pan });
    }
  }
  return notes.sort((a, b) => a.tick - b.tick || a.pitch - b.pitch);
}

/** 实时音频引擎：所有平台共用同一套 Web Audio 栈（ADR-3）。 */
export class WebAudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private state: EngineState = 'stopped';
  private project: Project | null = null;
  private range: TickRange = { startTick: 0, endTick: 0 };
  private notes: EngineNote[] = [];
  private nextIndex = 0;
  private startCtxTime = 0;
  private pausedTick = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private voices: VoiceHandle[] = [];
  private listeners: Record<EngineEvent, Set<(payload: unknown) => void>> = {
    state: new Set(),
    ended: new Set(),
    error: new Set(),
  };

  async init(): Promise<void> {
    if (this.ctx) return;
    const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) throw new Error('当前环境不支持 Web Audio');
    this.ctx = new AudioCtor();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.85;
    this.master.connect(this.ctx.destination);
  }

  on(event: EngineEvent, callback: (payload: unknown) => void): () => void {
    this.listeners[event].add(callback);
    return () => this.listeners[event].delete(callback);
  }

  private emit(event: EngineEvent, payload?: unknown): void {
    for (const callback of this.listeners[event]) callback(payload);
  }

  getState(): EngineState {
    return this.state;
  }

  private ticksToSeconds(tickOffset: number): number {
    const tempo = this.project?.tempo ?? 96;
    return (tickOffset / 960) * (60 / tempo);
  }

  private scheduleVoices(untilCtxTime: number): void {
    const ctx = this.ctx;
    const master = this.master;
    const project = this.project;
    if (!ctx || !master || !project) return;
    const rangeStart = this.range.startTick;
    while (this.nextIndex < this.notes.length) {
      const note = this.notes[this.nextIndex];
      if (!note) break;
      const offset = note.tick - rangeStart;
      const noteCtxTime = this.startCtxTime + this.ticksToSeconds(offset);
      if (noteCtxTime > untilCtxTime) break;
      this.spawnVoice(ctx, master, note, Math.max(ctx.currentTime, noteCtxTime), this.ticksToSeconds(note.durationTicks));
      this.nextIndex += 1;
    }
  }

  private spawnVoice(ctx: AudioContext, destination: AudioNode, note: EngineNote, startTime: number, durationSec: number): void {
    const profile = effectiveInstrument(note.instrumentId);
    const gainNode = ctx.createGain();
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const velocityGain = (note.velocity / 127) * 0.7 + 0.3;
    const peak = dbToGain(note.gainDb) * profile.gain * velocityGain * 0.6;
    const endTime = startTime + Math.max(0.02, durationSec);
    gainNode.gain.setValueAtTime(0, startTime);
    gainNode.gain.linearRampToValueAtTime(peak, startTime + profile.attack);
    gainNode.gain.linearRampToValueAtTime(Math.max(0.0001, peak * profile.sustain), startTime + profile.attack + profile.decay);
    gainNode.gain.setValueAtTime(Math.max(0.0001, peak * profile.sustain), endTime);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, endTime + profile.release);
    if (panner) {
      panner.pan.value = note.pan;
      gainNode.connect(panner);
      panner.connect(destination);
    } else {
      gainNode.connect(destination);
    }
    const oscillators: OscillatorNode[] = [];
    const gains: GainNode[] = [gainNode];
    const freq = midiToHz(note.pitch);
    profile.harmonics.slice(0, 4).forEach((amp, index) => {
      const osc = ctx.createOscillator();
      osc.type = index === 0 ? 'triangle' : 'sine';
      osc.frequency.value = freq * (index + 1);
      const harmonicGain = ctx.createGain();
      harmonicGain.gain.value = amp;
      osc.connect(harmonicGain);
      harmonicGain.connect(gainNode);
      osc.start(startTime);
      osc.stop(endTime + profile.release + 0.05);
      oscillators.push(osc);
      gains.push(harmonicGain);
    });
    const stopAt = endTime + profile.release + 0.1;
    this.voices.push({ oscillators, gains, stopAt });
    if (this.voices.length > 80) this.reclaimOldVoices(stopAt);
  }

  private reclaimOldVoices(now: number): void {
    this.voices = this.voices.filter((voice) => {
      if (voice.stopAt < now - 1) return false;
      return true;
    });
    if (this.voices.length <= 80) return;
    const overflow = this.voices.length - 80;
    const removed = this.voices.splice(0, overflow);
    for (const voice of removed) {
      for (const osc of voice.oscillators) {
        try {
          osc.stop();
        } catch {
          // 已停止的振荡器忽略
        }
      }
    }
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private stopAllVoices(): void {
    for (const voice of this.voices) {
      for (const osc of voice.oscillators) {
        try {
          osc.stop();
        } catch {
          // 忽略已停止
        }
      }
    }
    this.voices = [];
  }

  async play(project: Project, range: TickRange): Promise<void> {
    await this.init();
    if (!this.ctx || !this.master) return;
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.pauseInternal();
    this.project = project;
    this.range = { startTick: Math.max(0, range.startTick), endTick: Math.max(range.endTick, range.startTick + 1) };
    this.notes = collectPlayableNotes(project).filter((note) => note.tick < this.range.endTick && note.tick + note.durationTicks > this.range.startTick);
    this.nextIndex = 0;
    this.startCtxTime = this.ctx.currentTime + 0.06;
    this.pausedTick = this.range.startTick;
    this.state = 'playing';
    this.emit('state', this.state);
    this.timer = setInterval(() => this.tick(), 25);
    this.tick();
  }

  private tick(): void {
    const ctx = this.ctx;
    if (!ctx || this.state !== 'playing' || !this.project) return;
    this.scheduleVoices(ctx.currentTime + 0.12);
    const positionTick = this.getPositionTick();
    if (positionTick >= this.range.endTick) this.handleEnded();
  }

  private handleEnded(): void {
    this.clearTimer();
    this.state = 'stopped';
    this.emit('state', this.state);
    this.emit('ended', { tick: this.range.endTick });
  }

  getPositionTick(): number {
    if (this.state !== 'playing' || !this.ctx) return this.pausedTick;
    const elapsed = Math.max(0, this.ctx.currentTime - this.startCtxTime);
    const tempo = this.project?.tempo ?? 96;
    const tick = this.range.startTick + Math.round(elapsed * (tempo / 60) * 960);
    return Math.min(this.range.endTick, tick);
  }

  pause(): void {
    if (this.state !== 'playing') return;
    this.pausedTick = this.getPositionTick();
    this.pauseInternal();
    this.state = 'paused';
    this.emit('state', this.state);
  }

  private pauseInternal(): void {
    this.clearTimer();
    this.stopAllVoices();
  }

  async resume(): Promise<void> {
    if (this.state !== 'paused' || !this.project) return;
    await this.play(this.project, { startTick: this.pausedTick, endTick: this.range.endTick });
  }

  stop(): void {
    this.clearTimer();
    this.stopAllVoices();
    this.state = 'stopped';
    this.pausedTick = this.range.startTick;
    this.emit('state', this.state);
  }

  seek(tick: number): void {
    const clamped = Math.max(0, Math.min(tick, this.project ? projectTotalTicks(this.project) : tick));
    if (this.state === 'playing' && this.project) {
      void this.play(this.project, { startTick: clamped, endTick: this.range.endTick });
    } else {
      this.pausedTick = clamped;
    }
  }

  setLoop(_range: TickRange | null): void {
    void _range;
  }

  setTrackMix(role: 'chords' | 'bass' | 'melody', mix: { gain?: number; pan?: number; muted?: boolean }): void {
    const project = this.project;
    if (!project) return;
    const track = role === 'chords' ? project.chords : role === 'bass' ? project.bass : project.melody;
    if (mix.gain !== undefined) track.gainDb = mix.gain;
    if (mix.pan !== undefined) track.pan = mix.pan;
    if (mix.muted !== undefined) track.muted = mix.muted;
  }

  async previewNote(pitch: number, durationSec = 0.5, instrumentId = 'acoustic_grand_lite', gainDb = -4): Promise<void> {
    await this.init();
    if (!this.ctx || !this.master) return;
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.spawnVoice(
      this.ctx,
      this.master,
      { tick: 0, durationTicks: 960, pitch, velocity: 92, instrumentId, gainDb, pan: 0 },
      this.ctx.currentTime + 0.01,
      durationSec,
    );
  }

  async previewChord(pitches: number[], options: PreviewChordOptions = {}): Promise<void> {
    const durationSec = ((options.durationBeats ?? 1.5) * 60) / 96;
    for (const pitch of pitches) await this.previewNote(pitch, durationSec);
  }

  getSampleRate(): number {
    return this.ctx?.sampleRate ?? 48000;
  }

  dispose(): void {
    this.stop();
    if (this.ctx) void this.ctx.close();
    this.ctx = null;
    this.master = null;
  }
}

export { barTicks, collectPlayableNotes };

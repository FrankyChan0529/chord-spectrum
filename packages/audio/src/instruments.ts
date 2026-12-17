/**
 * 音色注册表与合成参数（设计稿 5.1）：零下载合成音色始终可用，采样缺失回退到合成音色。
 */
export interface InstrumentProfile {
  id: string;
  name: string;
  engine: 'synth' | 'sample';
  fallbackId: string;
  /** 泛音相对幅度（第 1 泛音为基频） */
  harmonics: number[];
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  gain: number;
  brightness: number;
  colorBias: { v: number; t: number };
}

const BASE: Omit<InstrumentProfile, 'id' | 'name' | 'engine' | 'fallbackId'> = {
  harmonics: [1, 0.4, 0.15, 0.06],
  attack: 0.005,
  decay: 0.25,
  sustain: 0.35,
  release: 0.18,
  gain: 0.22,
  brightness: 1,
  colorBias: { v: 0, t: 0 },
};

export const INSTRUMENT_PROFILES: Readonly<Record<string, InstrumentProfile>> = {
  acoustic_grand_lite: { ...BASE, id: 'acoustic_grand_lite', name: '原声钢琴（Lite）', engine: 'sample', fallbackId: 'electric_piano', harmonics: [1, 0.45, 0.2, 0.1, 0.04], colorBias: { v: 0, t: 0 } },
  acoustic_grand_hq: { ...BASE, id: 'acoustic_grand_hq', name: '原声钢琴（HQ）', engine: 'sample', fallbackId: 'electric_piano', harmonics: [1, 0.45, 0.2, 0.1, 0.04], colorBias: { v: 0, t: 0 } },
  felt_piano: { ...BASE, id: 'felt_piano', name: '毛毡钢琴', engine: 'sample', fallbackId: 'electric_piano', harmonics: [1, 0.3, 0.1, 0.03], attack: 0.012, colorBias: { v: -2, t: -3 } },
  electric_piano: { ...BASE, id: 'electric_piano', name: '电钢琴', engine: 'synth', fallbackId: 'electric_piano', harmonics: [1, 0.3, 0.12, 0.05, 0.02], attack: 0.006, decay: 0.3, sustain: 0.4, release: 0.25, colorBias: { v: 2, t: -3 } },
  nylon_guitar: { ...BASE, id: 'nylon_guitar', name: '尼龙吉他', engine: 'sample', fallbackId: 'electric_piano', harmonics: [1, 0.35, 0.12, 0.04], attack: 0.004, decay: 0.2, sustain: 0.2, colorBias: { v: 2, t: -1 } },
  string_ensemble: { ...BASE, id: 'string_ensemble', name: '弦乐合奏', engine: 'sample', fallbackId: 'warm_pad', harmonics: [1, 0.32, 0.16, 0.08], attack: 0.08, sustain: 0.7, release: 0.3, colorBias: { v: 0, t: 2 } },
  warm_pad: { ...BASE, id: 'warm_pad', name: '暖色铺底', engine: 'synth', fallbackId: 'warm_pad', harmonics: [1, 0.28, 0.12], attack: 0.09, sustain: 0.72, release: 0.35, colorBias: { v: -1, t: -2 } },
  synth_pluck: { ...BASE, id: 'synth_pluck', name: '合成拨弦', engine: 'synth', fallbackId: 'synth_pluck', harmonics: [1, 0.35, 0.1], attack: 0.003, decay: 0.18, sustain: 0.15, release: 0.12, colorBias: { v: 0, t: 0 } },
  organ: { ...BASE, id: 'organ', name: '风琴', engine: 'synth', fallbackId: 'organ', harmonics: [1, 0.5, 0.25, 0.125], attack: 0.01, decay: 0.05, sustain: 0.9, release: 0.1, colorBias: { v: 1, t: 1 } },
  lead_synth: { ...BASE, id: 'lead_synth', name: '合成主奏', engine: 'synth', fallbackId: 'lead_synth', harmonics: [1, 0.25, 0.1, 0.05], attack: 0.01, sustain: 0.65, release: 0.15, colorBias: { v: 0, t: 0 } },
  glass_bell: { ...BASE, id: 'glass_bell', name: '清亮铃音', engine: 'synth', fallbackId: 'glass_bell', harmonics: [1, 0.4, 0.25, 0.1], attack: 0.002, decay: 0.35, sustain: 0.2, release: 0.4, colorBias: { v: 3, t: -2 } },
  finger_bass: { ...BASE, id: 'finger_bass', name: '指弹贝斯', engine: 'sample', fallbackId: 'synth_bass', harmonics: [1, 0.4, 0.15], attack: 0.01, decay: 0.2, sustain: 0.5, release: 0.1, gain: 0.3, colorBias: { v: 0, t: 0 } },
  synth_bass: { ...BASE, id: 'synth_bass', name: '合成贝斯', engine: 'synth', fallbackId: 'synth_bass', harmonics: [1, 0.45, 0.2], attack: 0.008, decay: 0.18, sustain: 0.55, release: 0.08, gain: 0.3, colorBias: { v: 0, t: 1 } },
  electric_bass_round: { ...BASE, id: 'electric_bass_round', name: '电贝斯（圆润）', engine: 'synth', fallbackId: 'electric_bass_round', harmonics: [1, 0.5, 0.22, 0.08], attack: 0.007, decay: 0.16, sustain: 0.55, release: 0.09, gain: 0.3, colorBias: { v: 0, t: 1 } },
  upright_bass_synth: { ...BASE, id: 'upright_bass_synth', name: '低音提琴（合成）', engine: 'synth', fallbackId: 'upright_bass_synth', harmonics: [1, 0.34, 0.14, 0.05], attack: 0.016, decay: 0.22, sustain: 0.48, release: 0.12, gain: 0.32, colorBias: { v: -1, t: 0 } },
};

export const DEFAULT_CHORD_INSTRUMENT = 'acoustic_grand_lite';
export const DEFAULT_MELODY_INSTRUMENT = 'electric_piano';
export const DEFAULT_BASS_INSTRUMENT = 'synth_bass';

/** 取得音色配置；未知 id 回退到电钢琴。 */
export function instrumentProfile(instrumentId: string): InstrumentProfile {
  return INSTRUMENT_PROFILES[instrumentId] ?? INSTRUMENT_PROFILES.electric_piano ?? {
    ...BASE,
    id: 'fallback',
    name: '回退音色',
    engine: 'synth',
    fallbackId: 'electric_piano',
  };
}

/** 实际发声音色：采样音色在无采样包时回退到其合成回退音色。 */
export function effectiveInstrument(instrumentId: string): InstrumentProfile {
  const profile = instrumentProfile(instrumentId);
  if (profile.engine === 'sample') return instrumentProfile(profile.fallbackId);
  return profile;
}

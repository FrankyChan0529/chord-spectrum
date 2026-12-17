/**
 * 常用和弦进行模板（卡农、流行 4536251 等）：按当前调式的音阶级数生成和弦，
 * 支持不同小节长度（4 / 8 / 16 小节）与多小节长音写法。
 */
import { createChord, formatChordSymbol, scalePcs, spellPcInKey } from '../theory';
import type { ChordSymbol, KeySig } from '../theory';

export interface ChordTemplateEvent {
  /** 当前调式音阶级数（1–7，1 为主音） */
  degree: number;
  /** 品质 id（如 maj、min、m7、7、maj7） */
  quality: string;
  /** 该和弦持续小节数（默认 1） */
  bars?: number;
}

export type ChordTemplateFamily = 'major' | 'minor';

export interface ChordTemplateDef {
  id: string;
  name: string;
  category: string;
  family: ChordTemplateFamily;
  /** 罗马数字/级数说明 */
  description: string;
  /** 总小节数（由事件 bars 累加） */
  bars: number;
  events: readonly ChordTemplateEvent[];
}

export interface BuiltTemplateChord {
  chord: ChordSymbol;
  durationBars: number;
}

function withBars(def: Omit<ChordTemplateDef, 'bars'>): ChordTemplateDef {
  const bars = def.events.reduce((sum, event) => sum + (event.bars ?? 1), 0);
  return { ...def, bars };
}

export const CHORD_TEMPLATES: readonly ChordTemplateDef[] = [
  withBars({
    id: 'canon_8',
    name: '卡农（8 小节）',
    category: '古典 / 流行',
    family: 'major',
    description: 'I–V–vi–iii–IV–I–IV–V · 经典帕赫贝尔进行',
    events: [
      { degree: 1, quality: 'maj' },
      { degree: 5, quality: 'maj' },
      { degree: 6, quality: 'min' },
      { degree: 3, quality: 'min' },
      { degree: 4, quality: 'maj' },
      { degree: 1, quality: 'maj' },
      { degree: 4, quality: 'maj' },
      { degree: 5, quality: 'maj' },
    ],
  }),
  withBars({
    id: 'pop_4536251_8',
    name: '流行 4536251（8 小节）',
    category: '流行',
    family: 'major',
    description: 'IV–V–iii–vi–ii–V–I–I · 华语流行常用进行',
    events: [
      { degree: 4, quality: 'maj' },
      { degree: 5, quality: 'maj' },
      { degree: 3, quality: 'm7' },
      { degree: 6, quality: 'm7' },
      { degree: 2, quality: 'm7' },
      { degree: 5, quality: '7' },
      { degree: 1, quality: 'maj7' },
      { degree: 1, quality: 'maj7' },
    ],
  }),
  withBars({
    id: 'pop_4536_4',
    name: '流行 4536（4 小节）',
    category: '流行',
    family: 'major',
    description: 'IV–V–iii–vi · 日系 / 华语流行短进行',
    events: [
      { degree: 4, quality: 'maj' },
      { degree: 5, quality: 'maj' },
      { degree: 3, quality: 'm7' },
      { degree: 6, quality: 'm7' },
    ],
  }),
  withBars({
    id: 'classic_1645_4',
    name: '经典 1645（4 小节）',
    category: '流行 / 民谣',
    family: 'major',
    description: 'I–vi–IV–V · 万能流行进行',
    events: [
      { degree: 1, quality: 'maj' },
      { degree: 6, quality: 'min' },
      { degree: 4, quality: 'maj' },
      { degree: 5, quality: 'maj' },
    ],
  }),
  withBars({
    id: 'fifties_1564_4',
    name: '50 年代 1564（4 小节）',
    category: '怀旧 / 民谣',
    family: 'major',
    description: 'I–V–vi–IV · 经典怀旧进行',
    events: [
      { degree: 1, quality: 'maj' },
      { degree: 5, quality: 'maj' },
      { degree: 6, quality: 'min' },
      { degree: 4, quality: 'maj' },
    ],
  }),
  withBars({
    id: 'minor_feel_6415_4',
    name: '小调感 6415（4 小节）',
    category: '流行 / 抒情',
    family: 'major',
    description: 'vi–IV–I–V · 大调中的小调色彩进行',
    events: [
      { degree: 6, quality: 'min' },
      { degree: 4, quality: 'maj' },
      { degree: 1, quality: 'maj' },
      { degree: 5, quality: 'maj' },
    ],
  }),
  withBars({
    id: 'jazz_251_4',
    name: '爵士 ii–V–I（4 小节）',
    category: '爵士',
    family: 'major',
    description: 'ii7–V7–Imaj7（2 小节）· 经典收束',
    events: [
      { degree: 2, quality: 'm7' },
      { degree: 5, quality: '7' },
      { degree: 1, quality: 'maj7', bars: 2 },
    ],
  }),
  withBars({
    id: 'canon_16',
    name: '卡农（16 小节·双轮）',
    category: '古典 / 流行',
    family: 'major',
    description: 'I–V–vi–iii–IV–I–IV–V 两轮 · 第二轮七和弦加厚',
    events: [
      { degree: 1, quality: 'maj' },
      { degree: 5, quality: 'maj' },
      { degree: 6, quality: 'min' },
      { degree: 3, quality: 'min' },
      { degree: 4, quality: 'maj' },
      { degree: 1, quality: 'maj' },
      { degree: 4, quality: 'maj' },
      { degree: 5, quality: 'maj' },
      { degree: 1, quality: 'maj7' },
      { degree: 5, quality: 'maj' },
      { degree: 6, quality: 'm7' },
      { degree: 3, quality: 'm7' },
      { degree: 4, quality: 'maj7' },
      { degree: 1, quality: 'maj7' },
      { degree: 4, quality: 'maj7' },
      { degree: 5, quality: '7' },
    ],
  }),
  withBars({
    id: 'minor_6415_4',
    name: '小调 6415（4 小节）',
    category: '小调 / 流行',
    family: 'minor',
    description: 'i–VI–III–VII · 小调流行进行',
    events: [
      { degree: 1, quality: 'min' },
      { degree: 6, quality: 'maj' },
      { degree: 3, quality: 'maj' },
      { degree: 7, quality: 'maj' },
    ],
  }),
  withBars({
    id: 'minor_canon_8',
    name: '小调卡农（8 小节）',
    category: '小调 / 古典',
    family: 'minor',
    description: 'i–v–VI–III–iv–i–iv–V · 小调版卡农',
    events: [
      { degree: 1, quality: 'min' },
      { degree: 5, quality: 'min' },
      { degree: 6, quality: 'maj' },
      { degree: 3, quality: 'maj' },
      { degree: 4, quality: 'min' },
      { degree: 1, quality: 'min' },
      { degree: 4, quality: 'min' },
      { degree: 5, quality: 'maj' },
    ],
  }),
  withBars({
    id: 'minor_lyric_8',
    name: '小调抒情（8 小节）',
    category: '小调 / 抒情',
    family: 'minor',
    description: 'i–VII–VI–VII–i–VII–VI–V · 小调抒情走向',
    events: [
      { degree: 1, quality: 'min' },
      { degree: 7, quality: 'maj' },
      { degree: 6, quality: 'maj' },
      { degree: 7, quality: 'maj' },
      { degree: 1, quality: 'min' },
      { degree: 7, quality: 'maj' },
      { degree: 6, quality: 'maj' },
      { degree: 5, quality: 'maj' },
    ],
  }),
];

/** 按调式归类：小调 / 自然小调 / 多利亚使用小调模板，其余使用大调模板。 */
export function templateFamilyOfMode(mode: KeySig['mode']): ChordTemplateFamily {
  return mode === 'minor' || mode === 'aeolian' || mode === 'dorian' ? 'minor' : 'major';
}

/** 返回适用于当前调式的和弦模板列表。 */
export function templatesForMode(mode: KeySig['mode']): ChordTemplateDef[] {
  const family = templateFamilyOfMode(mode);
  return CHORD_TEMPLATES.filter((template) => template.family === family);
}

/** 按当前调性把模板级数转为具体和弦与持续小节数。 */
export function buildTemplateChords(template: ChordTemplateDef, key: KeySig): BuiltTemplateChord[] {
  const scale = scalePcs(key);
  return template.events.map((event) => {
    const degreeIndex = ((Math.round(event.degree) - 1) % 7 + 7) % 7;
    const rootPc = scale[degreeIndex] ?? key.tonicPc;
    const chord = createChord(spellPcInKey(rootPc, key), event.quality);
    return { chord, durationBars: Math.max(1, Math.round(event.bars ?? 1)) };
  });
}

/** 便于界面与测试展示：模板在当前调性下的和弦符号序列。 */
export function templateChordSymbols(template: ChordTemplateDef, key: KeySig): string[] {
  return buildTemplateChords(template, key).map((item) => formatChordSymbol(item.chord));
}

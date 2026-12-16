/**
 * MusicXML 4.0 导出（设计稿 5.3.3）：有旋律时 P1 旋律（挂载 harmony）+ 钢琴 + 可选低音；
 * 无旋律时 P1 钢琴大谱表 + 可选低音。量化网格 1/16（240 tick），跨小节拆分。
 */
import {
  barTicks,
  normalizeSingleVoice,
  projectTotalTicks,
  type ChordBlock,
  type NoteEvent,
  type Project,
} from '@chordspec/core/project';
import {
  analyzeChord,
  formatChordSymbol,
  pitchToNoteName,
  prefersFlats,
  qualityById,
} from '@chordspec/core/theory';

const QUANT = 240;
const DIVISIONS = 4;

const KIND_MAP: Readonly<Record<string, string>> = {
  maj: 'major',
  min: 'minor',
  dim: 'diminished',
  aug: 'augmented',
  sus2: 'suspended-second',
  sus4: 'suspended-fourth',
  add9: 'major',
  '6': 'major-sixth',
  m6: 'minor-sixth',
  '7': 'dominant',
  maj7: 'major-seventh',
  m7: 'minor-seventh',
  dim7: 'diminished-seventh',
  m7b5: 'half-diminished',
  mMaj7: 'major-minor',
  '9': 'dominant-ninth',
  maj9: 'major-ninth',
  m9: 'minor-ninth',
  '11': 'dominant-11th',
  m11: 'minor-11th',
  '13': 'dominant-13th',
  '69': 'major-sixth',
  '7sus4': 'dominant',
};

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function quantize(tick: number): number {
  return Math.round(tick / QUANT) * QUANT;
}

interface XmlPart {
  id: string;
  name: string;
  clef: 'G' | 'F';
  staves: 1 | 2;
  notes: NoteEvent[];
}

interface HarmonyEntry {
  chord: ChordBlock['chord'];
  key: Project['key'];
}

function chordKind(chord: BoundingChord): { kind: string; text: string } {
  const quality = qualityById(chord.quality);
  const mapped = KIND_MAP[chord.quality];
  const text = formatChordSymbol(chord);
  if (!mapped) return { kind: 'other', text };
  if (quality.family === 'extended' && mapped === 'dominant') return { kind: 'dominant', text };
  return { kind: mapped, text };
}

type BoundingChord = ChordBlock['chord'];

function harmonyXml(entry: HarmonyEntry): string {
  const chord = entry.chord;
  const rootName = pitchToNoteName(60 + chord.rootPc, prefersFlats(entry.key));
  const m = /^([A-G])([#b]?)(-?\d+)$/.exec(rootName);
  const step = m?.[1] ?? 'C';
  const alter = m?.[2] === '#' ? 1 : m?.[2] === 'b' ? -1 : 0;
  const { kind, text } = chordKind(chord);
  const parts: string[] = [`<harmony>`];
  parts.push(`<root><root-step>${step}</root-step>${alter !== 0 ? `<root-alter>${alter}</root-alter>` : ''}</root>`);
  parts.push(`<kind text="${esc(text)}">${kind}</kind>`);
  if (chord.bassPc !== undefined && chord.bassPc !== null) {
    const bassName = pitchToNoteName(60 + chord.bassPc, prefersFlats(entry.key));
    const bm = /^([A-G])([#b]?)/.exec(bassName);
    parts.push(`<bass><bass-step>${bm?.[1] ?? 'C'}</bass-step>${bm?.[2] === '#' ? '<bass-alter>1</bass-alter>' : bm?.[2] === 'b' ? '<bass-alter>-1</bass-alter>' : ''}</bass>`);
  }
  parts.push('</harmony>');
  return parts.join('');
}

function pitchXml(pitch: number, key: Project['key']): string {
  const name = pitchToNoteName(pitch, prefersFlats(key));
  const match = /^([A-G])([#b]{0,2})(-?\d+)$/.exec(name);
  const step = match?.[1] ?? 'C';
  const accidental = match?.[2] ?? '';
  const alter = accidental === '#' ? 1 : accidental === '##' ? 2 : accidental === 'b' ? -1 : accidental === 'bb' ? -2 : 0;
  const octave = Number(match?.[3] ?? 4);
  return `<pitch><step>${step}</step>${alter !== 0 ? `<alter>${alter}</alter>` : ''}<octave>${octave}</octave></pitch>`;
}

function buildMeasure(
  part: XmlPart,
  measureIndex: number,
  measureStart: number,
  measureEnd: number,
  key: Project['key'],
  harmonies: HarmonyEntry[],
  isFirst: boolean,
  project: Project,
): string {
  const lines: string[] = [`<measure number="${measureIndex + 1}">`];
  if (isFirst) {
    lines.push('<attributes>');
    lines.push(`<divisions>${DIVISIONS}</divisions>`);
    lines.push(`<key><fifths>${keyFifthsSafe(project)}</fifths><mode>${project.key.mode === 'minor' || project.key.mode === 'aeolian' ? 'minor' : 'major'}</mode></key>`);
    lines.push(`<time><beats>${project.timeSignature.numerator}</beats><beat-type>${project.timeSignature.denominator}</beat-type></time>`);
    if (part.staves === 2) {
      lines.push('<staves>2</staves>');
      lines.push('<clef number="1"><sign>G</sign><line>2</line></clef>');
      lines.push('<clef number="2"><sign>F</sign><line>4</line></clef>');
    } else {
      lines.push(`<clef><sign>${part.clef}</sign><line>${part.clef === 'G' ? 2 : 4}</line></clef>`);
    }
    lines.push('</attributes>');
  }
  if (isFirst || harmonies.length > 0) {
    lines.push('<direction placement="above"><direction-type><words>♩ = ' + Math.round(project.tempo) + '</words></direction-type></direction>');
  }
  for (const harmony of harmonies) lines.push(harmonyXml(harmony));
  const measureUnits = Math.max(1, (measureEnd - measureStart) / QUANT);
  const events = part.notes
    .map((note) => {
      const start = Math.max(measureStart, quantize(note.startTick));
      const end = Math.min(measureEnd, quantize(note.startTick + note.durationTicks));
      return { start, end, pitch: note.pitch, velocity: note.velocity };
    })
    .filter((item) => item.end > item.start && item.start < measureEnd && item.end > measureStart)
    .sort((a, b) => a.start - b.start || a.pitch - b.pitch);
  const grouped = new Map<number, typeof events>();
  for (const item of events) {
    const list = grouped.get(item.start) ?? [];
    list.push(item);
    grouped.set(item.start, list);
  }
  const starts = [...grouped.keys()].sort((a, b) => a - b);
  let cursorUnits = 0;
  for (const start of starts) {
    const group = grouped.get(start) ?? [];
    const startUnits = Math.max(0, (start - measureStart) / QUANT);
    if (startUnits > cursorUnits) {
      lines.push(`<note><rest/><duration>${startUnits - cursorUnits}</duration><voice>1</voice></note>`);
      cursorUnits = startUnits;
    }
    const maxEnd = Math.max(...group.map((item) => item.end));
    const durUnits = Math.max(1, Math.min(measureUnits - cursorUnits, Math.round((maxEnd - start) / QUANT)));
    group.forEach((item, index) => {
      const chordTag = index > 0 ? '<chord/>' : '';
      lines.push(
        `<note>${chordTag}${pitchXml(item.pitch, key)}<duration>${durUnits}</duration><voice>1</voice><type>${durUnits >= 4 ? 'whole' : durUnits === 2 ? 'half' : durUnits === 3 ? 'half' : 'quarter'}</type></note>`,
      );
    });
    cursorUnits += durUnits;
  }
  if (cursorUnits < measureUnits) {
    lines.push(`<note><rest/><duration>${measureUnits - cursorUnits}</duration><voice>1</voice></note>`);
  }
  if (part.staves === 2) lines.push('<backup><duration>' + measureUnits + '</duration></backup>');
  lines.push('</measure>');
  return lines.join('\n');
}

function keyFifthsSafe(project: Project): number {
  const tonic = project.key.tonicName;
  const majorOrder: Record<string, number> = { C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6 };
  const base = majorOrder[tonic] ?? 0;
  const minorAdjust = project.key.mode === 'minor' || project.key.mode === 'aeolian' ? -3 : 0;
  return base + minorAdjust;
}

/** 生成 MusicXML 4.0 文本。 */
export function buildMusicXml(project: Project): string {
  const bar = barTicks(project.timeSignature);
  const totalBars = Math.max(project.phraseBars, Math.ceil(projectTotalTicks(project) / bar));
  const melodyNotes = project.melody.enabled ? normalizeSingleVoice(project.melody.notes) : [];
  const hasMelody = melodyNotes.length > 0;
  const chordNotes = project.blocks.flatMap((block) => block.notes);
  const hasBass = project.bass.enabled && project.bass.notes.length > 0;
  const parts: XmlPart[] = [];
  if (hasMelody) parts.push({ id: 'P1', name: 'Melody', clef: 'G', staves: 1, notes: melodyNotes });
  parts.push({ id: `P${parts.length + 1}`, name: 'Piano', clef: 'G', staves: 2, notes: chordNotes });
  if (hasBass) parts.push({ id: `P${parts.length + 1}`, name: 'Bass', clef: 'F', staves: 1, notes: project.bass.notes });
  const harmonyPartId = parts[0]?.id ?? 'P1';
  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push('<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">');
  lines.push('<score-partwise version="4.0">');
  lines.push(`<work><work-title>${esc(project.meta.name)}</work-title></work>`);
  lines.push(`<identification><creator type="composer">${esc(project.meta.name)}</creator><encoding><software>ChordSpectrum</software></encoding></identification>`);
  lines.push('<part-list>');
  for (const part of parts) lines.push(`<score-part id="${part.id}"><part-name>${esc(part.name)}</part-name></score-part>`);
  lines.push('</part-list>');
  for (const part of parts) {
    lines.push(`<part id="${part.id}">`);
    for (let m = 0; m < totalBars; m += 1) {
      const mStart = m * bar;
      const mEnd = mStart + bar;
      const harmonies: HarmonyEntry[] = part.id === harmonyPartId
        ? project.blocks
            .filter((block) => block.startTick >= mStart && block.startTick < mEnd)
            .sort((a, b) => a.startTick - b.startTick)
            .map((block) => ({ chord: block.chord, key: project.key }))
        : [];
      lines.push(buildMeasure(part, m, mStart, mEnd, project.key, harmonies, m === 0, project));
    }
    lines.push('</part>');
  }
  lines.push('</score-partwise>');
  return lines.join('\n');
}

export { analyzeChord };

/**
 * 快速分享辅助（设计稿 3.14、4.7.6）：内容范围、可复制文案与 STORE 方式 ZIP 分享包。
 */
import {
  barTicks,
  projectTotalTicks,
  type Project,
} from '@chordspec/core/project';
import { analyzeChord, formatChordSymbol } from '@chordspec/core/theory';
import { detectMotifs, type MotifGroup } from '@chordspec/core/melody';

export interface ShareRange {
  startTick: number;
  endTick: number;
}

/** 解析「有内容的范围」：自动排除空白首尾小节（设计稿 3.14 / 7.9）。 */
export function resolveContentRange(project: Project): ShareRange {
  const bar = barTicks(project.timeSignature);
  const starts: number[] = [];
  const ends: number[] = [];
  for (const block of project.blocks) {
    if (block.notes.length > 0 || block.chord) {
      starts.push(block.startTick);
      ends.push(block.startTick + block.durationTicks);
    }
  }
  if (project.melody.enabled) {
    for (const note of project.melody.notes) {
      starts.push(note.startTick);
      ends.push(note.startTick + note.durationTicks);
    }
  }
  if (project.bass.enabled) {
    for (const note of project.bass.notes) {
      starts.push(note.startTick);
      ends.push(note.startTick + note.durationTicks);
    }
  }
  if (starts.length === 0) return { startTick: 0, endTick: Math.min(bar, projectTotalTicks(project)) };
  const startTick = Math.max(0, Math.floor(Math.min(...starts) / bar) * bar);
  const endTick = Math.ceil(Math.max(...ends) / bar) * bar;
  return { startTick, endTick: Math.max(startTick + bar, endTick) };
}

export interface ShareSummaryOptions {
  includeChords?: boolean;
  includeMotifs?: boolean;
}

/** 生成可复制的分享文案（纯文本）。 */
export function buildShareSummary(project: Project, range: ShareRange, options: ShareSummaryOptions = {}): string {
  const includeChords = options.includeChords !== false;
  const includeMotifs = options.includeMotifs !== false;
  const bar = barTicks(project.timeSignature);
  const startBar = Math.floor(range.startTick / bar) + 1;
  const endBar = Math.max(startBar, Math.ceil(range.endTick / bar));
  const lines: string[] = [];
  lines.push(`《${project.meta.name}》`);
  lines.push(`${project.key.tonicName} ${project.key.mode} · ${project.tempo} BPM · ${project.timeSignature.numerator}/${project.timeSignature.denominator} · 第 ${startBar}–${endBar} 小节`);
  if (includeChords && project.blocks.length > 0) {
    const blocks = [...project.blocks]
      .filter((block) => block.startTick >= range.startTick && block.startTick < range.endTick)
      .sort((a, b) => a.startTick - b.startTick);
    const progression = blocks
      .map((block) => `${formatChordSymbol(block.chord)}(${analyzeChord(block.chord.rootPc, block.chord.quality, project.key).roman})`)
      .join(' – ');
    lines.push(`和弦进行：${progression}`);
  }
  if (project.melody.enabled && project.melody.notes.length > 0) {
    const notes = project.melody.notes.filter((note) => note.startTick >= range.startTick && note.startTick < range.endTick);
    const highest = notes.reduce((max, note) => Math.max(max, note.pitch), 0);
    const lowest = notes.reduce((min, note) => Math.min(min, note.pitch), 999);
    lines.push(`旋律：${notes.length} 个音，音域 MIDI ${lowest === 999 ? '-' : lowest}–${highest || '-'}`);
    if (includeMotifs) {
      const motifs = detectMotifs(project, range, 480);
      if (motifs.length > 0) {
        const labels = [...new Set(motifs.map((motif) => motif.label))].join(' · ');
        lines.push(`动机标记：${labels}`);
      }
    }
  }
  lines.push('由「和弦色谱 ChordSpectrum」本地生成');
  return lines.join('\n');
}

/** 按内容预设与范围生成快速 Demo 文件名（设计稿 5.3.2）。 */
export function demoFileName(
  project: Project,
  content: 'melody' | 'melody_chords' | 'melody_chords_bass' | 'backing',
  range: ShareRange,
): string {
  const bar = barTicks(project.timeSignature);
  const startBar = Math.floor(range.startTick / bar) + 1;
  const endBar = Math.max(startBar, Math.ceil(range.endTick / bar));
  const key = `${project.key.tonicName}${project.key.mode === 'minor' ? 'm' : ''}`.replace(/#/g, '');
  const name = project.meta.name.replace(/[\\/:*?"<>|]/g, '_');
  return `${name}_${content}_bars${startBar}-${endBar}_${Math.round(project.tempo)}bpm_${key}.wav`;
}

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    crc ^= data[i] ?? 0;
    for (let j = 0; j < 8; j += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipEntry {
  name: Uint8Array;
  data: Uint8Array;
  crc: number;
  offset: number;
}

function uint16(value: number): number[] {
  return [value & 0xff, (value >>> 8) & 0xff];
}

function uint32(value: number): number[] {
  return [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];
}

/** 打包 ZIP 分享包（STORE 无压缩，UTF-8 文件名，支持任意文件组合）。 */
export function buildShareZip(files: Record<string, Uint8Array | Blob>, zipName = 'chordspectrum-share.zip'): Uint8Array {
  void zipName;
  const encoder = new TextEncoder();
  const chunks: number[] = [];
  const entries: ZipEntry[] = [];
  for (const [fileName, content] of Object.entries(files)) {
    if (!(content instanceof Uint8Array)) continue;
    const name = encoder.encode(fileName);
    const crc = crc32(content);
    const offset = chunks.length;
    const header = [
      ...uint32(0x04034b50), ...uint16(20), ...uint16(0x0800), ...uint16(0), ...uint16(0), ...uint16(0),
      ...uint32(crc), ...uint32(content.length), ...uint32(content.length),
      ...uint16(name.length), ...uint16(0), ...name,
    ];
    chunks.push(...header, ...content);
    entries.push({ name, data: content, crc, offset });
  }
  const centralStart = chunks.length;
  for (const entry of entries) {
    chunks.push(
      ...uint32(0x02014b50), ...uint16(20), ...uint16(20), ...uint16(0x0800), ...uint16(0), ...uint16(0), ...uint16(0),
      ...uint32(entry.crc), ...uint32(entry.data.length), ...uint32(entry.data.length),
      ...uint16(entry.name.length), ...uint16(0), ...uint16(0), ...uint16(0), ...uint16(0), ...uint32(0),
      ...uint32(entry.offset), ...entry.name,
    );
  }
  const centralSize = chunks.length - centralStart;
  chunks.push(
    ...uint32(0x06054b50), ...uint16(0), ...uint16(0), ...uint16(entries.length), ...uint16(entries.length),
    ...uint32(centralSize), ...uint32(centralStart), ...uint16(0),
  );
  return new Uint8Array(chunks);
}

export { detectMotifs, type MotifGroup };

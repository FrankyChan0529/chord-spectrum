/**
 * PNG 分享卡片（设计稿 3.14）：深色卡片绘制标题、和弦进行、情绪曲线、旋律轮廓与动机标记。
 */
import {
  barTicks,
  projectTotalTicks,
  type Project,
} from '@chordspec/core/project';
import { analyzeChord, formatChordSymbol } from '@chordspec/core/theory';
import { sampleProjectCurves } from '@chordspec/core/emotion';
import { detectMotifs } from '@chordspec/core/melody';
import type { ShareRange } from '@chordspec/export';

export async function renderShareCardPng(project: Project, range: ShareRange): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  const width = 800;
  const height = 1000;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#0b0e14';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#11151d';
  roundRect(ctx, 32, 32, width - 64, height - 64, 20);
  ctx.fill();
  ctx.strokeStyle = '#252d3c';
  ctx.stroke();

  ctx.fillStyle = '#e9eef7';
  ctx.font = '700 34px "Noto Sans SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(truncate(project.meta.name, 18), 64, 96);
  ctx.font = '14px "Noto Sans SC", "Microsoft YaHei", sans-serif';
  ctx.fillStyle = '#a5b0c2';
  const bar = barTicks(project.timeSignature);
  const startBar = Math.floor(range.startTick / bar) + 1;
  const endBar = Math.max(startBar, Math.ceil(range.endTick / bar));
  ctx.fillText(`${project.key.tonicName} ${project.key.mode} · ${Math.round(project.tempo)} BPM · ${project.timeSignature.numerator}/${project.timeSignature.denominator} · 第 ${startBar}–${endBar} 小节`, 64, 126);

  // 和弦进行
  const blocks = [...project.blocks]
    .filter((block) => block.startTick >= range.startTick && block.startTick < range.endTick)
    .sort((a, b) => a.startTick - b.startTick);
  ctx.fillStyle = '#f2c14e';
  ctx.font = '600 16px "JetBrains Mono", Consolas, monospace';
  let x = 64;
  let y = 168;
  for (const block of blocks) {
    const symbol = formatChordSymbol(block.chord);
    const roman = analyzeChord(block.chord.rootPc, block.chord.quality, project.key).roman;
    const text = `${symbol} ${roman}`;
    const textWidth = ctx.measureText(text).width;
    if (x + textWidth > width - 64) {
      x = 64;
      y += 30;
    }
    ctx.fillStyle = '#e9eef7';
    ctx.fillText(symbol, x, y);
    ctx.fillStyle = '#7c9cff';
    ctx.font = '12px "JetBrains Mono", Consolas, monospace';
    ctx.fillText(roman, x, y + 16);
    ctx.font = '600 16px "JetBrains Mono", Consolas, monospace';
    x += Math.max(textWidth, ctx.measureText(roman).width) + 20;
  }

  // 情绪曲线
  const chartX = 64;
  const chartY = 260;
  const chartW = width - 128;
  const chartH = 230;
  ctx.strokeStyle = '#252d3c';
  ctx.lineWidth = 1;
  ctx.strokeRect(chartX, chartY, chartW, chartH);
  const curves = sampleProjectCurves(project, range.startTick, range.endTick);
  const total = Math.max(1, range.endTick - range.startTick);
  const drawCurve = (values: number[], color: string, dashed: boolean, yBase: number, h: number): void => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.setLineDash(dashed ? [6, 5] : []);
    ctx.beginPath();
    values.forEach((value, index) => {
      const px = chartX + ((curves.ticks[index] ?? 0) - range.startTick) / total * chartW;
      const py = yBase + (1 - value / 100) * h;
      if (index === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();
  };
  drawCurve(curves.targetV, '#f2c14e', true, chartY, chartH / 2 - 8);
  drawCurve(curves.realizedV, '#f2c14e', false, chartY, chartH / 2 - 8);
  drawCurve(curves.targetT, '#ff7d8a', true, chartY + chartH / 2 + 8, chartH / 2 - 8);
  drawCurve(curves.realizedT, '#ff7d8a', false, chartY + chartH / 2 + 8, chartH / 2 - 8);
  ctx.fillStyle = '#a5b0c2';
  ctx.font = '12px "Noto Sans SC", sans-serif';
  ctx.fillText('明暗 V（实线实际 / 虚线目标）', chartX + 8, chartY + 18);
  ctx.fillText('张力 T', chartX + 8, chartY + chartH / 2 + 26);

  // 旋律轮廓
  const melodyNotes = project.melody.enabled
    ? project.melody.notes.filter((note) => note.startTick >= range.startTick && note.startTick < range.endTick)
    : [];
  ctx.fillStyle = '#a5b0c2';
  ctx.font = '13px "Noto Sans SC", sans-serif';
  ctx.fillText(melodyNotes.length > 0 ? `旋律轮廓（${melodyNotes.length} 个音）` : '旋律：无', 64, 540);
  if (melodyNotes.length > 0) {
    const pitches = melodyNotes.map((note) => note.pitch);
    const lo = Math.min(...pitches) - 4;
    const hi = Math.max(...pitches) + 4;
    const top = 560;
    const h = 170;
    for (const note of melodyNotes) {
      const nx = 64 + ((note.startTick - range.startTick) / total) * (width - 128);
      const nw = Math.max(4, (note.durationTicks / total) * (width - 128));
      const ny = top + (1 - (note.pitch - lo) / Math.max(1, hi - lo)) * h;
      ctx.fillStyle = note.source === 'manual' ? '#7fddf7' : '#4fc3e8';
      ctx.globalAlpha = 0.82;
      ctx.fillRect(nx, ny, Math.max(3, nw - 2), 6);
      ctx.globalAlpha = 1;
    }
  }

  // 动机
  const motifs = melodyNotes.length > 0 ? detectMotifs(project, range, 480) : [];
  ctx.fillStyle = '#a5b0c2';
  ctx.font = '13px "Noto Sans SC", sans-serif';
  const motifText = motifs.length > 0 ? motifs.map((motif) => `${motif.label}(${Math.round((motif.startTick - range.startTick) / total * 100)}%)`).join('  ') : '无明显动机';
  ctx.fillText(`动机标记：${motifText}`, 64, 774);

  const summary = `${project.meta.name} · ${blocks.map((block) => formatChordSymbol(block.chord)).join(' – ')}`;
  ctx.fillStyle = '#6e7b90';
  ctx.font = '12px "Noto Sans SC", sans-serif';
  ctx.fillText(truncate(summary, 64), 64, 920);
  ctx.fillText(`由和弦色谱 ChordSpectrum 本地生成 · 情绪贴合 ${curves.fit}%`, 64, 942);

  void projectTotalTicks;
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

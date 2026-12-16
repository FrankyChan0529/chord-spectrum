import { useState } from 'react';
import { useProjectStore } from '../store/projectStore';
import { downloadBlob, downloadBytes, downloadText, copyText } from '../utils/files';
import { renderShareCardPng } from '../utils/shareCard';
import {
  buildMusicXml,
  buildShareSummary,
  buildShareZip,
  demoFileName,
  encodeWav,
  resolveContentRange,
  sanitizeFileName,
  serializeProject,
  writeMidi,
} from '@chordspec/export';
import { renderOffline, type TrackRole } from '@chordspec/audio';

type DemoContent = 'melody' | 'melody_chords' | 'melody_chords_bass' | 'backing';

const DEMO_TRACKS: Record<DemoContent, TrackRole[]> = {
  melody: ['melody'],
  melody_chords: ['melody', 'chords'],
  melody_chords_bass: ['melody', 'chords', 'bass'],
  backing: ['chords', 'bass'],
};

const DEMO_LABELS: Record<DemoContent, string> = {
  melody: '仅旋律',
  melody_chords: '旋律 + 和弦',
  melody_chords_bass: '旋律 + 和弦 + 低音',
  backing: '伴奏',
};

export function ShareExportPanel() {
  const store = useProjectStore();
  const project = store.project;
  const [content, setContent] = useState<DemoContent>('melody_chords_bass');
  const name = sanitizeFileName(project.meta.name);

  const exportJson = () => {
    downloadText(serializeProject(project), `${name}.csp.json`, 'application/json');
    store.showToast('已导出项目 JSON', 'success');
  };
  const exportMidi = () => {
    downloadBytes(writeMidi(project), `${name}.mid`, 'audio/midi');
    store.showToast('已导出 MIDI', 'success');
  };
  const exportXml = () => {
    downloadText(buildMusicXml(project), `${name}.musicxml`, 'application/vnd.recordare.musicxml+xml');
    store.showToast('已导出 MusicXML', 'success');
  };
  const renderStem = (tracks: TrackRole[], suffix: string, label: string) => {
    try {
      const rendered = renderOffline(project, { sampleRate: project.exportDefaults.sampleRate, tracks, tailBars: project.exportDefaults.tailBars });
      if (rendered.peak === 0) {
        store.showToast(`${label}没有可导出的音符`, 'error');
        return;
      }
      const wav = encodeWav(rendered.channels, { sampleRate: rendered.sampleRate, bitDepth: project.exportDefaults.bitDepth });
      downloadBytes(wav, `${name}_${suffix}.wav`, 'audio/wav');
      store.showToast(`已导出${label}`, 'success');
    } catch (error) {
      store.showToast(`导出失败：${(error as Error).message}`, 'error');
    }
  };

  const buildDemoWav = (): { bytes: Uint8Array; fileName: string } | null => {
    const range = resolveContentRange(project);
    const rendered = renderOffline(project, {
      sampleRate: 44100,
      tracks: DEMO_TRACKS[content],
      startTick: range.startTick,
      endTick: range.endTick,
      tailBars: 1,
      normalize: true,
    });
    if (rendered.peak === 0) {
      store.showToast('所选内容没有可导出的音符', 'error');
      return null;
    }
    const bytes = encodeWav(rendered.channels, { sampleRate: 44100, bitDepth: 16 });
    return { bytes, fileName: demoFileName(project, content, range) };
  };

  const exportDemo = () => {
    const demo = buildDemoWav();
    if (!demo) return;
    downloadBytes(demo.bytes, demo.fileName, 'audio/wav');
    store.showToast(`已生成 44.1kHz / 16-bit WAV Demo：${demo.fileName}`, 'success');
  };

  const copySummary = async () => {
    const range = resolveContentRange(project);
    const text = buildShareSummary(project, range, { includeChords: true, includeMotifs: true });
    const ok = await copyText(text);
    store.showToast(ok ? '分享文案已复制' : '复制失败，请检查剪贴板权限', ok ? 'success' : 'error');
  };

  const saveCard = async () => {
    const range = resolveContentRange(project);
    const blob = await renderShareCardPng(project, range);
    if (!blob) {
      store.showToast('当前环境不支持 Canvas 分享卡片', 'error');
      return;
    }
    downloadBlob(blob, `${name}_share_card.png`);
    store.showToast('已生成 PNG 分享卡片', 'success');
  };

  const saveZip = async () => {
    const range = resolveContentRange(project);
    const demo = buildDemoWav();
    if (!demo) return;
    const summary = buildShareSummary(project, range, { includeChords: true, includeMotifs: true });
    const encoder = new TextEncoder();
    const files: Record<string, Uint8Array | Blob> = {
      '分享文案.txt': encoder.encode(summary),
      '项目.csp.json': encoder.encode(serializeProject(project)),
      [demo.fileName]: demo.bytes,
    };
    const card = await renderShareCardPng(project, range);
    if (card) files['share-card.png'] = new Uint8Array(await card.arrayBuffer());
    const zip = buildShareZip(files);
    downloadBytes(zip, `${name}_share.zip`, 'application/zip');
    store.showToast('已打包分享包 ZIP', 'success');
  };

  return (
    <section className="panel">
      <h2>
        <span>导出与快速分享</span>
        <span className="hint">本地生成，不上传</span>
      </h2>
      <div className="row">
        <button onClick={exportJson}>项目 JSON</button>
        <button onClick={exportMidi}>MIDI</button>
        <button onClick={exportXml}>MusicXML</button>
        <button onClick={() => renderStem(['chords', 'bass', 'melody'], 'mix', '混音 WAV')}>混音 WAV</button>
      </div>
      <div className="row">
        <span className="dim">分轨 WAV：</span>
        <button className="small" onClick={() => renderStem(['chords'], 'chords', '和弦分轨')}>和弦</button>
        <button className="small" onClick={() => renderStem(['bass'], 'bass', '低音分轨')} disabled={!project.bass.enabled}>低音</button>
        <button className="small" onClick={() => renderStem(['melody'], 'melody', '旋律分轨')} disabled={!project.melody.enabled}>旋律</button>
      </div>
      <div className="candidate">
        <div className="section-title">快速导出 Demo WAV（44.1kHz / 16-bit / 归一化）</div>
        <div className="row">
          <select aria-label="Demo 内容预设" value={content} onChange={(event) => setContent(event.target.value as DemoContent)}>
            {(Object.keys(DEMO_TRACKS) as DemoContent[]).map((key) => (
              <option key={key} value={key}>{DEMO_LABELS[key]}</option>
            ))}
          </select>
          <button className="primary" onClick={exportDemo}>生成 WAV Demo</button>
        </div>
        <div className="row">
          <button onClick={copySummary}>复制分享文案</button>
          <button onClick={() => void saveCard()}>下载分享卡片 PNG</button>
          <button onClick={() => void saveZip()}>下载分享包 ZIP</button>
        </div>
        <span className="dim">范围自动取「有内容的小节」，不包含空白首尾小节。</span>
      </div>
      <div className="dim">当前导出默认：MIDI PPQ {project.exportDefaults.midiPpq} · WAV {project.exportDefaults.sampleRate}Hz / {project.exportDefaults.bitDepth}-bit · 尾部 {project.exportDefaults.tailBars} 小节</div>
    </section>
  );
}

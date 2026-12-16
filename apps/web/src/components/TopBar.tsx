import { useRef } from 'react';
import { useProjectStore } from '../store/projectStore';
import { downloadBytes, downloadText, readFileAsText } from '../utils/files';
import { writeMidi, buildMusicXml, encodeWav, serializeProject, sanitizeFileName } from '@chordspec/export';
import { renderOffline } from '@chordspec/audio';
import { projectScopeTicks } from '../store/model';
import type { KeySig, Tier, TimeSignature } from '@chordspec/core/project';

const TONICS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const MODES: { value: KeySig['mode']; label: string }[] = [
  { value: 'major', label: '大调' },
  { value: 'minor', label: '小调' },
  { value: 'dorian', label: 'Dorian' },
  { value: 'lydian', label: 'Lydian' },
  { value: 'mixolydian', label: 'Mixolydian' },
  { value: 'aeolian', label: 'Aeolian' },
];
const SIGNATURES: { label: string; value: TimeSignature }[] = [
  { label: '4/4', value: { numerator: 4, denominator: 4 } },
  { label: '3/4', value: { numerator: 3, denominator: 4 } },
  { label: '2/4', value: { numerator: 2, denominator: 4 } },
  { label: '6/8', value: { numerator: 6, denominator: 8 } },
];

export function TopBar() {
  const store = useProjectStore();
  const project = store.project;
  const fileRef = useRef<HTMLInputElement>(null);

  const handleImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await readFileAsText(file);
      const error = store.importProjectText(text);
      if (error) store.showToast(`导入失败：${error}`, 'error');
    } catch (error) {
      store.showToast((error as Error).message, 'error');
    }
  };

  const exportJson = () => {
    downloadText(serializeProject(project), `${sanitizeFileName(project.meta.name)}.csp.json`, 'application/json');
    store.showToast('已导出项目 JSON', 'success');
  };

  const exportMidi = () => {
    const bytes = writeMidi(project, { ppq: project.exportDefaults.midiPpq });
    downloadBytes(bytes, `${sanitizeFileName(project.meta.name)}.mid`, 'audio/midi');
    store.showToast('已导出 MIDI（含旋律轨时按固定顺序编号）', 'success');
  };

  const exportMixWav = () => {
    try {
      const rendered = renderOffline(project, {
        sampleRate: project.exportDefaults.sampleRate,
        tracks: ['chords', 'bass', 'melody'],
        tailBars: project.exportDefaults.tailBars,
      });
      const wav = encodeWav(rendered.channels, { sampleRate: rendered.sampleRate, bitDepth: project.exportDefaults.bitDepth });
      downloadBytes(wav, `${sanitizeFileName(project.meta.name)}_mix.wav`, 'audio/wav');
      store.showToast('已导出混音 WAV', 'success');
    } catch (error) {
      store.showToast(`导出失败：${(error as Error).message}`, 'error');
    }
  };

  const exportXml = () => {
    const xml = buildMusicXml(project);
    downloadText(xml, `${sanitizeFileName(project.meta.name)}.musicxml`, 'application/vnd.recordare.musicxml+xml');
    store.showToast('已导出 MusicXML', 'success');
  };

  const modeValue = project.key.mode;
  const sigValue = `${project.timeSignature.numerator}/${project.timeSignature.denominator}`;

  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark" />
        <span>和弦色谱</span>
      </div>
      <input
        aria-label="项目名称"
        value={project.meta.name}
        onChange={(event) => store.setName(event.target.value)}
        style={{ width: 150 }}
      />
      <label>
        调
        <select
          aria-label="主音"
          value={project.key.tonicName.replace('b', 'b')}
          onChange={(event) => store.setKey(event.target.value, modeValue)}
        >
          {TONICS.map((tonic) => (
            <option key={tonic} value={tonic}>{tonic.replace('b', '♭').replace('#', '♯')}</option>
          ))}
        </select>
      </label>
      <select aria-label="调式" value={modeValue} onChange={(event) => store.setKey(project.key.tonicName, event.target.value as KeySig['mode'])}>
        {MODES.map((mode) => (
          <option key={mode.value} value={mode.value}>{mode.label}</option>
        ))}
      </select>
      <label>
        BPM
        <input
          aria-label="BPM"
          type="number"
          min={30}
          max={280}
          value={project.tempo}
          onChange={(event) => store.setTempo(Number(event.target.value))}
          style={{ width: 62 }}
        />
      </label>
      <label>
        拍号
        <select
          aria-label="拍号"
          value={sigValue}
          onChange={(event) => {
            const found = SIGNATURES.find((item) => item.label === event.target.value);
            if (found) store.setTimeSignature(found.value);
          }}
        >
          {SIGNATURES.map((sig) => (
            <option key={sig.label} value={sig.label}>{sig.label}</option>
          ))}
        </select>
      </label>
      <label>
        档位
        <select aria-label="档位" value={project.tier} onChange={(event) => store.setTier(event.target.value as Tier)}>
          <option value="basic">基础</option>
          <option value="extended">扩展</option>
          <option value="advanced">高阶</option>
        </select>
      </label>
      <label>
        乐句
        <input
          aria-label="乐句小节数"
          type="number"
          min={1}
          max={32}
          value={project.phraseBars}
          onChange={(event) => store.setPhraseBars(Number(event.target.value))}
          style={{ width: 52 }}
        />
        小节
      </label>
      <button className="ghost" onClick={store.undo} disabled={store.past.length === 0} title="撤销 Ctrl+Z">撤销</button>
      <button className="ghost" onClick={store.redo} disabled={store.future.length === 0} title="重做 Ctrl+Y">重做</button>
      <div className="spacer" />
      <button onClick={store.loadStarterProject}>示例项目</button>
      <button onClick={store.newBlankProject}>新建</button>
      <button onClick={() => fileRef.current?.click()}>导入 JSON</button>
      <input
        ref={fileRef}
        type="file"
        accept=".json,.csp.json,application/json"
        style={{ display: 'none' }}
        onChange={(event) => {
          void handleImport(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      <button onClick={exportJson}>导出 JSON</button>
      <button onClick={exportMidi}>导出 MIDI</button>
      <button onClick={exportMixWav}>导出 WAV</button>
      <button onClick={exportXml}>导出 MusicXML</button>
      <span className="dim mono">{Math.round(projectScopeTicks(project) / 960)} 拍</span>
    </header>
  );
}

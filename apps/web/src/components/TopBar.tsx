import { useRef } from 'react';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { downloadBytes, downloadText, readFileAsText } from '../utils/files';
import { writeMidi, buildMusicXml, encodeWav, serializeProject, sanitizeFileName, importMidiProject } from '@chordspec/export';
import { renderOffline } from '@chordspec/audio';
import { Icon } from './Icon';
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

type ProjectStore = ReturnType<typeof useProjectStore.getState>;

async function importProjectFile(file: File | undefined, store: ProjectStore): Promise<void> {
  if (!file) return;
  try {
    if (/\.(mid|midi)$/i.test(file.name) || file.type === 'audio/midi' || file.type === 'audio/x-midi') {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const project = importMidiProject(bytes, { name: file.name.replace(/\.(mid|midi)$/i, '') || '导入的 MIDI 工程' });
      store.importProjectObject(project, `已导入 MIDI：${project.blocks.length} 个和弦槽位 · ${project.melody.notes.length} 个旋律音符`);
      return;
    }
    const text = await readFileAsText(file);
    const error = store.importProjectText(text);
    if (error) store.showToast(`导入失败：${error}`, 'error');
  } catch (error) {
    store.showToast((error as Error).message, 'error');
  }
}

/** 顶栏说明书入口：按部署 base 路径打开最新 PDF 使用说明书。 */
function ManualLink() {
  const href = `${import.meta.env.BASE_URL}ChordSpectrum-User-Manual.pdf`;
  return (
    <a className="icon-btn" href={href} target="_blank" rel="noreferrer" title="打开 PDF 使用说明书" data-testid="manual-link">
      <Icon name="book" size={14} />
      <span>说明书</span>
    </a>
  );
}

export function TopBar() {
  const store = useProjectStore();
  const ui = useUiStore();
  const project = store.project;
  const fileRef = useRef<HTMLInputElement>(null);
  const handleImport = (file: File | undefined) => importProjectFile(file, store);

  const exportJson = () => {
    downloadText(serializeProject(project), `${sanitizeFileName(project.meta.name)}.csp.json`, 'application/json');
    store.showToast('已导出项目 JSON', 'success');
  };
  const exportMidi = () => {
    downloadBytes(writeMidi(project, { ppq: project.exportDefaults.midiPpq }), `${sanitizeFileName(project.meta.name)}.mid`, 'audio/midi');
    store.showToast('已导出 MIDI', 'success');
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
    downloadText(buildMusicXml(project), `${sanitizeFileName(project.meta.name)}.musicxml`, 'application/vnd.recordare.musicxml+xml');
    store.showToast('已导出 MusicXML', 'success');
  };

  const scopeLabel = store.playScope === 'melody' ? '试听旋律中' : store.playScope === 'melody_chords' ? '试听旋律+和弦中' : null;

  return (
    <header className="topbar host-bar">
      <div className="brand">
        <img className="brand-mark" src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={24} height={24} />
        <div className="brand-text">
          <span>和弦色谱</span>
          <span className="brand-sub">ChordSpectrum</span>
        </div>
      </div>

      <div className="host-group project-group">
        <input
          aria-label="项目名称"
          className="project-name"
          value={project.meta.name}
          onChange={(event) => store.setName(event.target.value)}
        />
        <select
          aria-label="主音"
          value={project.key.tonicName}
          onChange={(event) => store.setKey(event.target.value, project.key.mode)}
          title="主音"
        >
          {TONICS.map((tonic) => (
            <option key={tonic} value={tonic}>{tonic.replace('b', '♭').replace('#', '♯')}</option>
          ))}
        </select>
        <select aria-label="调式" value={project.key.mode} onChange={(event) => store.setKey(project.key.tonicName, event.target.value as KeySig['mode'])}>
          {MODES.map((mode) => (
            <option key={mode.value} value={mode.value}>{mode.label}</option>
          ))}
        </select>
        <label className="compact-field" title="BPM（以四分音符计）">
          <input
            aria-label="BPM"
            type="number"
            min={30}
            max={280}
            value={project.tempo}
            onChange={(event) => store.setTempo(Number(event.target.value))}
          />
          <span>BPM</span>
        </label>
        <select
          aria-label="拍号"
          value={`${project.timeSignature.numerator}/${project.timeSignature.denominator}`}
          onChange={(event) => {
            const found = SIGNATURES.find((item) => item.label === event.target.value);
            if (found) store.setTimeSignature(found.value);
          }}
        >
          {SIGNATURES.map((sig) => (
            <option key={sig.label} value={sig.label}>{sig.label}</option>
          ))}
        </select>
        <select aria-label="档位" value={project.tier} onChange={(event) => store.setTier(event.target.value as Tier)} title="和弦档位">
          <option value="basic">基础档</option>
          <option value="extended">扩展档</option>
          <option value="advanced">高阶档</option>
        </select>
        <label className="compact-field" title="乐句长度（小节）">
          <input
            aria-label="乐句小节数"
            type="number"
            min={1}
            max={32}
            value={project.phraseBars}
            onChange={(event) => store.setPhraseBars(Number(event.target.value))}
          />
          <span>小节</span>
        </label>
      </div>

      <div className="host-group transport-group">
        <button
          className="icon-btn primary"
          onClick={() => (store.playing ? store.stop() : store.play())}
          title="播放 / 停止（Space）；有试听选择时从选择处播放，否则播放整句"
        >
          <Icon name={store.playing ? 'stop' : 'play'} size={15} />
          <span>{store.playing ? '停止' : '播放'}</span>
        </button>
        <button
          className="icon-btn ghost"
          onClick={() => store.stop()}
          title="停止（Esc）"
          disabled={!store.playing}
        >
          <Icon name="stop" size={14} />
        </button>
        {scopeLabel && <span className="chip accent live-chip">{scopeLabel}</span>}
      </div>

      <div className="spacer" />

      <div className="host-group icon-group">
        <button className="icon-btn" onClick={store.undo} disabled={store.past.length === 0} title="撤销（Ctrl/Cmd+Z）">
          <Icon name="undo" />
        </button>
        <button className="icon-btn" onClick={store.redo} disabled={store.future.length === 0} title="重做（Ctrl/Cmd+Y）">
          <Icon name="redo" />
        </button>
        <button
          className={`icon-btn${!ui.leftCollapsed ? ' active' : ''}`}
          onClick={ui.toggleLeft}
          title={ui.leftCollapsed ? '展开左侧插件栏' : '收起左侧插件栏'}
        >
          <Icon name={ui.leftCollapsed ? 'chevronRight' : 'chevronLeft'} />
          <span>插件栏</span>
        </button>
        <button
          className={`icon-btn${!ui.rightCollapsed ? ' active' : ''}`}
          onClick={ui.toggleRight}
          title={ui.rightCollapsed ? '展开右侧抽屉' : '收起右侧抽屉'}
        >
          <span>抽屉</span>
          <Icon name={ui.rightCollapsed ? 'chevronLeft' : 'chevronRight'} />
        </button>
      </div>

      <div className="host-group file-group">
        <button className="icon-btn" onClick={store.loadStarterProject} title="载入示例项目">
          <Icon name="spark" size={14} />
          <span>示例</span>
        </button>
        <button className="icon-btn" onClick={store.newBlankProject} title="新建空白项目">
          <Icon name="plus" size={14} />
          <span>新建</span>
        </button>
        <button className="icon-btn" onClick={() => fileRef.current?.click()} title="导入项目（JSON / MIDI）">
          <Icon name="import" size={14} />
          <span>导入</span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,.csp.json,.mid,.midi,application/json,audio/midi"
          style={{ display: 'none' }}
          onChange={(event) => {
            void handleImport(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
        <ManualLink />
        <details className="menu">
          <summary className="icon-btn" title="导出项目与音频（JSON / MIDI / WAV / MusicXML）">
            <Icon name="export" size={14} />
            <span>导出</span>
            <Icon name="chevronDown" size={12} />
          </summary>
          <div className="menu-pop">
            <button onClick={exportJson}>项目 JSON</button>
            <button onClick={exportMidi}>MIDI（.mid）</button>
            <button onClick={exportMixWav}>混音 WAV</button>
            <button onClick={exportXml}>MusicXML</button>
          </div>
        </details>
      </div>
    </header>
  );
}

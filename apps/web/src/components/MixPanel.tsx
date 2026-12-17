import { useProjectStore } from '../store/projectStore';
import { INSTRUMENT_PROFILES, effectiveInstrument, type InstrumentProfile } from '@chordspec/audio';
import type { MixTrackRole } from '../store/model';

const SYNTH_PROFILES = Object.values(INSTRUMENT_PROFILES).filter((profile) => profile.engine === 'synth');
const MELODY_OPTIONS = SYNTH_PROFILES.filter((profile) => !profile.id.includes('bass'));
const BASS_OPTIONS = SYNTH_PROFILES.filter((profile) => profile.id.includes('bass'));

const TRACK_META: Record<MixTrackRole, { label: string; hint: string }> = {
  chords: { label: '和弦伴奏', hint: '和弦块的全部音符（柱式 / 分解伴奏）' },
  melody: { label: '旋律', hint: '旋律轨音符，独立试听与混音同样生效' },
  bass: { label: '低音', hint: '低音轨音符，跟随和弦转位与斜线低音' },
};

function resolveInstrumentId(rawId: string, options: InstrumentProfile[]): string {
  if (options.some((option) => option.id === rawId)) return rawId;
  const effective = effectiveInstrument(rawId);
  return options.some((option) => option.id === effective.id) ? effective.id : options[0]?.id ?? rawId;
}

interface TrackCardProps {
  role: MixTrackRole;
  instrumentId: string;
  gainDb: number;
  muted: boolean;
  enabled?: boolean;
  options: InstrumentProfile[];
  onInstrument: (id: string) => void;
  onGain: (db: number) => void;
  onToggleMute: () => void;
}

function TrackCard({ role, instrumentId, gainDb, muted, enabled, options, onInstrument, onGain, onToggleMute }: TrackCardProps) {
  const store = useProjectStore();
  const meta = TRACK_META[role];
  const currentValue = resolveInstrumentId(instrumentId, options);
  const profile = effectiveInstrument(currentValue);
  const showEnable = role !== 'chords';
  const toggleEnabled = () => {
    if (role === 'melody') store.toggleMelodyEnabled();
    if (role === 'bass') store.toggleBass();
  };
  return (
    <div className={`mix-card${muted ? ' muted' : ''}`} data-testid={`mix-card-${role}`}>
      <div className="mix-head">
        <div>
          <div className="mix-title">{meta.label}</div>
          <div className="dim">{meta.hint}</div>
        </div>
        <div className="row tight">
          {showEnable && (
            <label className="row tight small" data-tip={enabled ? '关闭该音轨（保留音符，仅停止播放与导出）' : '启用该音轨'}>
              <input type="checkbox" checked={enabled ?? true} onChange={toggleEnabled} />
              启用
            </label>
          )}
          <button
            type="button"
            className={`small${muted ? ' primary' : ' ghost'}`}
            data-tip={muted ? '取消静音' : '静音该音轨（不删除音符）'}
            onClick={onToggleMute}
          >
            {muted ? '已静音' : '静音'}
          </button>
        </div>
      </div>
      <label className="field">
        音色（实际可发声）
        <select
          aria-label={`${meta.label}音色`}
          data-testid={`mix-instrument-${role}`}
          data-tip={`${meta.label}音色：仅列出可直接发声的合成音色，选择后立即用于播放、WAV 与 MIDI 导出`}
          value={currentValue}
          onChange={(event) => onInstrument(event.target.value)}
        >
          {options.map((option) => (
            <option key={option.id} value={option.id}>{option.name}</option>
          ))}
        </select>
      </label>
      <div className="mix-volume">
        <span className="mono">音量 {gainDb > 0 ? '+' : ''}{gainDb} dB</span>
        <input
          type="range"
          aria-label={`${meta.label}音量`}
          data-testid={`mix-gain-${role}`}
          data-tip={`拖动调整${meta.label}音量（-24 至 +6 dB）；同步写入项目并用于混音与导出`}
          min={-24}
          max={6}
          step={1}
          value={gainDb}
          onChange={(event) => onGain(Number(event.target.value))}
        />
        <button type="button" className="icon-btn tiny" data-tip="音量归零（0 dB）" onClick={() => onGain(0)}>
          0 dB
        </button>
      </div>
      <div className="dim">当前发声音色：{profile.name}（{profile.id}）</div>
    </div>
  );
}

export function MixPanel() {
  const store = useProjectStore();
  const project = store.project;
  return (
    <section className="panel">
      <h2>
        <span>音色与音量</span>
        <span className="hint">实时保存并用于导出</span>
      </h2>
      <div className="mix-panel" data-testid="mix-panel">
        <TrackCard
          role="chords"
          instrumentId={project.chords.instrumentId}
          gainDb={project.chords.gainDb}
          muted={project.chords.muted}
          options={MELODY_OPTIONS}
          onInstrument={(id) => store.setTrackInstrument('chords', id)}
          onGain={(db) => store.setTrackGain('chords', db)}
          onToggleMute={() => store.toggleTrackMuted('chords')}
        />
        <TrackCard
          role="melody"
          instrumentId={project.melody.instrumentId}
          gainDb={project.melody.gainDb}
          muted={project.melody.muted}
          enabled={project.melody.enabled}
          options={MELODY_OPTIONS}
          onInstrument={(id) => store.setTrackInstrument('melody', id)}
          onGain={(db) => store.setTrackGain('melody', db)}
          onToggleMute={() => store.toggleTrackMuted('melody')}
        />
        <TrackCard
          role="bass"
          instrumentId={project.bass.instrumentId}
          gainDb={project.bass.gainDb}
          muted={project.bass.muted}
          enabled={project.bass.enabled}
          options={BASS_OPTIONS}
          onInstrument={(id) => store.setTrackInstrument('bass', id)}
          onGain={(db) => store.setTrackGain('bass', db)}
          onToggleMute={() => store.toggleTrackMuted('bass')}
        />
      </div>
      <div className="dim" data-tip="修改会立即写入项目并随 JSON 保存；播放整句、旋律试听与 WAV 导出都会使用这里的音色和音量">
        提示：音色与音量设置会保存在项目 JSON 中；播放、旋律独立试听及 WAV 导出共用这些设置。采样音色（如原声钢琴 Lite）会自动回退到电钢琴，因此这里只列出可直接发声的合成音色。
      </div>
    </section>
  );
}

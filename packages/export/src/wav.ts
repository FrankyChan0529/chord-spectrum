/**
 * WAV 编码（设计稿 5.3.2）：16/24-bit PCM、立体声交织、16-bit TPDF 抖动、−1 dBFS 限幅辅助。
 */
export interface WavEncodeOptions {
  sampleRate: number;
  bitDepth: 16 | 24;
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
}

function clampSample(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

/** 确定性 TPDF 抖动（避免随机导致测试不确定）。 */
function dither(index: number): number {
  const a = Math.sin(index * 12.9898) * 43758.5453;
  const b = Math.sin((index + 1) * 78.233) * 43758.5453;
  const r1 = a - Math.floor(a);
  const r2 = b - Math.floor(b);
  return r1 - r2;
}

/** 峰值限幅到指定 dB（默认 −1 dBFS）；返回新数组。 */
export function limitPeak(channels: Float32Array[], peakDb = -1): Float32Array[] {
  const ceiling = 10 ** (peakDb / 20);
  let peak = 0;
  for (const channel of channels) {
    for (let i = 0; i < channel.length; i += 1) peak = Math.max(peak, Math.abs(channel[i] ?? 0));
  }
  if (peak <= ceiling || peak === 0) return channels.map((channel) => new Float32Array(channel));
  const gain = ceiling / peak;
  return channels.map((channel) => Float32Array.from(channel, (value) => value * gain));
}

/** 归一化到目标峰值（线性增益，不改变动态）。 */
export function normalizePeak(channels: Float32Array[], targetPeak = 0.891): Float32Array[] {
  let peak = 0;
  for (const channel of channels) {
    for (let i = 0; i < channel.length; i += 1) peak = Math.max(peak, Math.abs(channel[i] ?? 0));
  }
  if (peak === 0) return channels.map((channel) => new Float32Array(channel));
  const gain = targetPeak / peak;
  return channels.map((channel) => Float32Array.from(channel, (value) => value * gain));
}

/** 编码立体声 WAV；channels 为 1 或 2 个声道。 */
export function encodeWav(channels: readonly Float32Array[], options: WavEncodeOptions): Uint8Array {
  const channelCount = Math.max(1, Math.min(2, channels.length));
  const first = channels[0] ?? new Float32Array(0);
  const sampleCount = first.length;
  const bytesPerSample = options.bitDepth / 8;
  const dataSize = sampleCount * channelCount * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channelCount, true);
  view.setUint32(24, options.sampleRate, true);
  view.setUint32(28, options.sampleRate * channelCount * bytesPerSample, true);
  view.setUint16(32, channelCount * bytesPerSample, true);
  view.setUint16(34, options.bitDepth, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);
  let offset = 44;
  let sampleIndex = 0;
  for (let i = 0; i < sampleCount; i += 1) {
    for (let ch = 0; ch < channelCount; ch += 1) {
      const channel = channels[ch] ?? first;
      const value = clampSample(channel[i] ?? 0);
      if (options.bitDepth === 16) {
        const d = dither(sampleIndex) / 32768;
        const int = Math.max(-32768, Math.min(32767, Math.round((value + d) * 32767)));
        view.setInt16(offset, int, true);
        offset += 2;
      } else {
        const int = Math.max(-8388608, Math.min(8388607, Math.round(value * 8388607)));
        view.setUint8(offset, int & 0xff);
        view.setUint8(offset + 1, (int >> 8) & 0xff);
        view.setUint8(offset + 2, (int >> 16) & 0xff);
        offset += 3;
      }
      sampleIndex += 1;
    }
  }
  return new Uint8Array(buffer);
}

/** 读取 WAV 头信息（测试与展示用）。 */
export function parseWavHeader(bytes: Uint8Array): { sampleRate: number; bitDepth: number; channels: number; dataSize: number; sampleCount: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const channels = view.getUint16(22, true);
  const sampleRate = view.getUint32(24, true);
  const bitDepth = view.getUint16(34, true);
  const dataSize = view.getUint32(40, true);
  return { sampleRate, bitDepth, channels, dataSize, sampleCount: dataSize / channels / (bitDepth / 8) };
}

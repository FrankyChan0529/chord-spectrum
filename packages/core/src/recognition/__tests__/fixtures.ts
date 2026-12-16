import { createKey, pitchFromNoteName, type KeySig } from '../../theory';

/** 把音名串（如 'C4 E4 G4'）解析为 MIDI 音高数组；支持 ASCII 升降记号。 */
export function notes(text: string): number[] {
  return text.split(/\s+/).filter(Boolean).map((name) => pitchFromNoteName(name));
}

export const KEY_C: KeySig = createKey('C', 'major');
export const KEY_AM: KeySig = createKey('A', 'minor');
export const KEY_G: KeySig = createKey('G', 'major');
export const KEY_F: KeySig = createKey('F', 'major');
export const KEY_D: KeySig = createKey('D', 'major');
export const KEY_BB: KeySig = createKey('Bb', 'major');

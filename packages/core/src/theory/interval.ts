/**
 * 音程名称映射（设计稿 2.1、4.2.4）。用于部分选音（2 个音级）时的教学提示。
 */

const SIMPLE_NAMES: readonly string[] = [
  '纯一度',
  '小二度',
  '大二度',
  '小三度',
  '大三度',
  '纯四度',
  '增四度 / 减五度（三全音）',
  '纯五度',
  '小六度',
  '大六度',
  '小七度',
  '大七度',
];

/** 返回音程（半音数）的中文名称；超过八度按复音程标注。 */
export function intervalName(semitones: number): string {
  const abs = Math.abs(semitones);
  const octaves = Math.floor(abs / 12);
  const simple = abs % 12;
  const base = SIMPLE_NAMES[simple] ?? `${simple} 个半音`;
  if (octaves === 0) return base;
  if (simple === 0) return octaves === 1 ? '纯八度' : `${octaves} 个八度`;
  return `${base} + ${octaves} 个八度`;
}

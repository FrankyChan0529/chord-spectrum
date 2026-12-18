import type { ChordSymbol } from '@chordspec/core/theory';
import { useProjectStore } from './projectStore';
import { useUiStore } from './uiStore';
import type { InspectedChord } from './types';

/** 在右侧检视器中显示左栏和弦选项的分析，并展开检视器；不写入项目。 */
export function inspectChordOption(chord: ChordSymbol, label: string, source: InspectedChord['source']): void {
  useProjectStore.getState().inspectChord(chord, label, source);
  useUiStore.getState().setRightTab('inspector');
}

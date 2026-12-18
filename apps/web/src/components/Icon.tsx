/** 轻量内联 SVG 图标集（不引入图标库，保持零额外依赖）。 */
export type IconName =
  | 'piano'
  | 'library'
  | 'curve'
  | 'melody'
  | 'spark'
  | 'sliders'
  | 'share'
  | 'play'
  | 'stop'
  | 'undo'
  | 'redo'
  | 'chevronLeft'
  | 'chevronRight'
  | 'chevronDown'
  | 'import'
  | 'export'
  | 'plus'
  | 'book'
  | 'skipBack'
  | 'lock'
  | 'unlock'
  | 'trash'
  | 'headphones';

const PATHS: Record<IconName, string> = {
  piano: 'M4 5h16v14H4zM8 5v9M12 5v9M16 5v9',
  library: 'M5 4h4v16H5zM10 4h4v16h-4zM16 5l3-1 3 15-3 1z',
  curve: 'M3 17c3-8 6 2 9-4s6-2 9-7',
  melody: 'M9 18V6l10-2v11M9 18a3 3 0 1 1-3-3M19 15a3 3 0 1 1-3-3',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z',
  sliders: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M8 14v6',
  share: 'M12 16V4M8 8l4-4 4 4M5 14v6h14v-6',
  play: 'M8 5l11 7-11 7z',
  stop: 'M6 6h12v12H6z',
  undo: 'M9 7L4 12l5 5M4 12h10a5 5 0 0 1 0 10h-2',
  redo: 'M15 7l5 5-5 5M20 12H10a5 5 0 0 0 0 10h2',
  chevronLeft: 'M14 6l-6 6 6 6',
  chevronRight: 'M10 6l6 6-6 6',
  chevronDown: 'M6 10l6 6 6-6',
  import: 'M12 4v12M8 12l4 4 4-4M5 20h14',
  export: 'M12 16V4M8 8l4-4 4 4M5 20h14',
  plus: 'M12 5v14M5 12h14',
  book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5zM8 7h7M8 11h7',
  skipBack: 'M19 5v14L8 12l11-7zM5 5v14',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z',
  unlock: 'M7 11V8a5 5 0 0 1 9.5-2M5 11h14v9H5z',
  trash: 'M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5',
  headphones: 'M4 14a8 8 0 0 1 16 0M4 14v4a2 2 0 0 0 2 2h2v-6H4M20 14v4a2 2 0 0 1-2 2h-2v-6h4',
};

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

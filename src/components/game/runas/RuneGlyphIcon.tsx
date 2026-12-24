import type { ElementKey } from '../types';
import { RUNE_GLYPHS, glyphPath } from './runeGlyphs';

export default function RuneGlyphIcon({ element, size = 24, className }: { element: ElementKey; size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <path
        d={glyphPath(element)}
        pathLength={1}
        fill="none"
        stroke={RUNE_GLYPHS[element].ink}
        strokeWidth={7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

import type { Beat } from '@coderline/alphatab/model/Beat';
import { NotationElement } from '@coderline/alphatab/NotationSettings';
import type { BarRendererBase } from '@coderline/alphatab/rendering/BarRendererBase';
import { EffectBarGlyphSizing } from '@coderline/alphatab/rendering/EffectBarGlyphSizing';
import { EffectBandPlacementCategory, type EffectInfo } from '@coderline/alphatab/rendering/EffectInfo';
import { BarNumberGlyph } from '@coderline/alphatab/rendering/glyphs/BarNumberGlyph';
import type { EffectGlyph } from '@coderline/alphatab/rendering/glyphs/EffectGlyph';
import type { LineBarRenderer } from '@coderline/alphatab/rendering/LineBarRenderer';

/**
 * The number of a bar counted from `display.firstBarNumber`, `NaN` when the numbering of the score applies.
 */
function positionalBarNumber(renderer: BarRendererBase, beat: Beat): number {
    const masterBar = beat.voice.bar.masterBar;
    return masterBar.customBarNumberText !== undefined
        ? Number.NaN
        : masterBar.index + renderer.settings.display.firstBarNumber;
}

/**
 * @internal
 */
export const barNumberEffectInfo: EffectInfo = {
    effectId: 'BarNumber',
    notationElement: NotationElement.BarNumber,
    // created on every track: whether it shows depends on the first visible staff of the system (hideEmptyStaves)
    hideOnMultiTrack: false,
    sizingMode: EffectBarGlyphSizing.SingleStartBar,
    shouldCreateGlyph: (renderer: BarRendererBase, beat: Beat): boolean => {
        return (
            beat.voice.index === 0 &&
            beat.index === 0 &&
            (renderer as LineBarRenderer).hasBarNumber &&
            // bar 0 is the pick-up bar, which shows no number (like in the numbering of the score)
            positionalBarNumber(renderer, beat) !== 0
        );
    },
    createNewGlyph: (renderer: BarRendererBase, beat: Beat): EffectGlyph => {
        const barNumber = positionalBarNumber(renderer, beat);
        const text = Number.isNaN(barNumber) ? beat.voice.bar.masterBar.barNumberText : barNumber.toString();
        return new BarNumberGlyph(0, 0, text);
    },
    canExpand: (_from: Beat, _to: Beat): boolean => false,
    placementCategory: EffectBandPlacementCategory.NoteAttached,
    // A bar number sits at the barline over the clef/key/time; those are fixed
    // fixtures already accounted for in the staff's vertical layout, so the
    // number is placed against content only and never shoved up by them.
    ignoresStructuralHeader: true
};

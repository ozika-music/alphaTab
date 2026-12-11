import { describe, expect, it } from 'vitest';
import { ScoreLoader } from '@coderline/alphatab/importer/ScoreLoader';
import { LayoutMode } from '@coderline/alphatab/LayoutMode';
import { JsonConverter } from '@coderline/alphatab/model/JsonConverter';
import { ScoreRenderer } from '@coderline/alphatab/rendering/ScoreRenderer';
import { Settings } from '@coderline/alphatab/Settings';

// Covers display.firstBarNumber: the bar at index i is numbered firstBarNumber + i,
// e.g. 0 for a song starting with an anacrusis (pickup bar), whose own number is not displayed.
describe('FirstBarNumber', () => {
    function renderBarNumbers(configure: (settings: Settings) => void, staff: string = ''): number[] {
        const settings = new Settings();
        settings.core.engine = 'svg';
        settings.core.enableLazyLoading = false;
        settings.display.layoutMode = LayoutMode.Horizontal;
        configure(settings);

        const score = ScoreLoader.loadAlphaTex(
            `
            \\defaultBarNumberDisplay allBars
            ${staff}
            C4.1 | C4.1 | C4.1
            `,
            settings
        );

        const renderer = new ScoreRenderer(settings);
        let error: Error | null = null;
        let svg = '';
        renderer.partialRenderFinished.on(r => {
            svg += r.renderResult as string;
        });
        renderer.error.on(e => {
            error = e;
        });
        renderer.width = 1300;
        renderer.renderScore(score, [0]);

        // https://github.com/microsoft/TypeScript/issues/61313
        error = error as Error | null;
        if (error != null) {
            throw error;
        }

        // BarNumberGlyph paints with a top (hanging) baseline, which tells it apart
        // from other numeric texts (e.g. the digits of numbered notation).
        return Array.from(svg.matchAll(/<text[^>]*dominant-baseline: hanging[^>]*>(\d+)<\/text>/g)).map(m =>
            Number.parseInt(m[1], 10)
        );
    }

    it('defaults to the score numbering', () => {
        expect(Number.isNaN(new Settings().display.firstBarNumber)).toBe(true);
        expect(renderBarNumbers(() => {})).toEqual([1, 2, 3]);
    });

    it('numbers the bars by position when set', () => {
        expect(
            renderBarNumbers(s => {
                s.display.firstBarNumber = 1;
            })
        ).toEqual([1, 2, 3]);
        expect(
            renderBarNumbers(s => {
                s.display.firstBarNumber = 10;
            })
        ).toEqual([10, 11, 12]);
    });

    it('numbers from 0 for an anacrusis without displaying the 0', () => {
        expect(
            renderBarNumbers(s => {
                s.display.firstBarNumber = 0;
            })
        ).toEqual([1, 2]);
    });

    it('applies to numbered notation', () => {
        expect(
            renderBarNumbers(s => {
                s.display.firstBarNumber = 0;
            }, '\\staff {numbered}')
        ).toEqual([1, 2]);
    });

    it('is serialized to the render worker', () => {
        const settings = new Settings();
        settings.display.firstBarNumber = 0;
        const transported = JsonConverter.jsObjectToSettings(JsonConverter.settingsToJsObject(settings));
        expect(transported.display.firstBarNumber).toBe(0);
    });
});

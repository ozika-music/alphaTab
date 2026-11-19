import { describe, expect, it } from 'vitest';
import { ScoreLoader } from '@coderline/alphatab/importer/ScoreLoader';
import { LayoutMode } from '@coderline/alphatab/LayoutMode';
import type { RenderFinishedEventArgs } from '@coderline/alphatab/rendering/RenderFinishedEventArgs';
import { ScoreRenderer } from '@coderline/alphatab/rendering/ScoreRenderer';
import { Settings } from '@coderline/alphatab/Settings';

// Covers display.scale in the horizontal layout: the total width reported at the end of the
// rendering (used to size the surface element) is in scaled pixels, like the partials.
describe('HorizontalLayoutScale', () => {
    // left, top, right, bottom, in scaled pixels
    const padding = [10, 20, 30, 40];

    function render(scale: number): { totalWidth: number; partialsRight: number } {
        const settings = new Settings();
        settings.core.engine = 'svg';
        settings.core.enableLazyLoading = false;
        settings.display.layoutMode = LayoutMode.Horizontal;
        settings.display.barCountPerPartial = 2;
        settings.display.scale = scale;
        settings.display.padding = padding;

        const score = ScoreLoader.loadAlphaTex('C4.1 | C4.1 | C4.1 | C4.1 | C4.1 | C4.1', settings);

        const renderer = new ScoreRenderer(settings);
        let error: Error | null = null;
        const partials: RenderFinishedEventArgs[] = [];
        let totalWidth = 0;
        renderer.partialRenderFinished.on(r => {
            partials.push(r);
        });
        renderer.renderFinished.on(r => {
            totalWidth = r.totalWidth;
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

        const barPartials = partials.filter(p => p.firstMasterBarIndex >= 0);
        expect(barPartials.length).toBeGreaterThan(1);
        for (const p of partials) {
            // each partial knows the same total width as the final result
            expect(p.totalWidth).toBeCloseTo(totalWidth, 0);
        }
        const partialsRight = Math.max(...barPartials.map(p => p.x + p.width));
        return { totalWidth, partialsRight };
    }

    for (const scale of [1, 2, 0.5]) {
        it(`total width covers the partials at scale ${scale}`, () => {
            const { totalWidth, partialsRight } = render(scale);
            expect(totalWidth).toBeGreaterThanOrEqual(Math.floor(partialsRight));
            // only the right page padding may remain past the last partial
            expect(totalWidth - partialsRight).toBeLessThan(padding[2] + 1);
        });
    }

    it('scales the total width with display.scale', () => {
        const contentWidth = (scale: number) => render(scale).totalWidth - padding[0] - padding[2];
        expect(contentWidth(2)).toBeCloseTo(contentWidth(1) * 2, 0);
    });
});

import { describe, expect, it } from 'vitest';
import type { AlphaTabApiBase } from '@coderline/alphatab/AlphaTabApiBase';
import { MidiTickLookupFindBeatResultCursorMode } from '@coderline/alphatab/midi/MidiTickLookup';
import { HorizontalSmoothScrollHandler } from '@coderline/alphatab/ScrollHandlers';
import { BeatBounds } from '@coderline/alphatab/rendering/utils/BeatBounds';
import { Settings } from '@coderline/alphatab/Settings';
import { TestUiFacade } from 'test/visualTests/TestUiFacade';

// Covers api.scrollToCursor() in a horizontal layout with ScrollMode.Smooth: the handler
// scrolls on x, offset by player.scrollOffsetX, like its onBeatCursorUpdating.
describe('HorizontalSmoothScrollHandler', () => {
    function createHandler() {
        const settings = new Settings();
        settings.player.scrollOffsetX = -50;
        settings.player.scrollOffsetY = 30;
        const uiFacade = new TestUiFacade();
        // only the members the handler uses
        const api = {
            uiFacade,
            settings,
            canvasElement: uiFacade.createSelectionElement()
        } as unknown as AlphaTabApiBase<unknown>;
        return { handler: new HorizontalSmoothScrollHandler(api), scroll: uiFacade.getScrollContainer() };
    }

    it('forceScrollTo scrolls horizontally to the beat with scrollOffsetX', () => {
        const { handler, scroll } = createHandler();
        const beat = new BeatBounds();
        beat.onNotesX = 400;

        handler.forceScrollTo(beat);

        expect(scroll.scrollLeft).toBe(350);
        expect(scroll.scrollTop).toBe(0);
        handler[Symbol.dispose]();
    });

    it('forceScrollTo matches the start position of onBeatCursorUpdating', () => {
        const { handler, scroll } = createHandler();
        const beat = new BeatBounds();
        beat.onNotesX = 400;

        handler.onBeatCursorUpdating(beat, undefined, MidiTickLookupFindBeatResultCursorMode.ToNextBext, 400, 400, 0);
        const cursorUpdatingScroll = scroll.scrollLeft;
        scroll.scrollLeft = 0;
        handler.forceScrollTo(beat);

        expect(scroll.scrollLeft).toBe(cursorUpdatingScroll);
        handler[Symbol.dispose]();
    });
});

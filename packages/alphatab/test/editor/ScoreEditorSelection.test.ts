import { AlphaTabApiBase } from '@coderline/alphatab/AlphaTabApiBase';
import type { EventEmitterOfT } from '@coderline/alphatab/EventEmitter';
import type { ScoreEditor } from '@coderline/alphatab/editor/ScoreEditor';
import { ScoreLoader } from '@coderline/alphatab/importer/ScoreLoader';
import type { Beat } from '@coderline/alphatab/model/Beat';
import type { IContainer } from '@coderline/alphatab/platform/IContainer';
import type { IMouseEventArgs } from '@coderline/alphatab/platform/IMouseEventArgs';
import { Settings } from '@coderline/alphatab/Settings';
import { TestUiFacade } from 'test/visualTests/TestUiFacade';
import { describe, expect, it } from 'vitest';

/**
 * @internal
 */
class TestMouseEventArgs implements IMouseEventArgs {
    private readonly _x: number;
    private readonly _y: number;

    public readonly isLeftMouseButton: boolean = true;
    public readonly shiftKey: boolean;

    public constructor(x: number, y: number, shiftKey: boolean) {
        this._x = x;
        this._y = y;
        this.shiftKey = shiftKey;
    }

    public getX(_relativeTo: IContainer): number {
        return this._x;
    }

    public getY(_relativeTo: IContainer): number {
        return this._y;
    }

    public preventDefault(): void {}
}

describe('ScoreEditorSelectionTests', () => {
    const twoTracks = '\\track "A" C4 D4 E4 F4 | G4 A4 B4 C5 \\track "B" C4 D4 E4 F4 | G4 A4 B4 C5';

    async function createApi(): Promise<AlphaTabApiBase<unknown>> {
        const settings = new Settings();
        settings.core.engine = 'svg';
        settings.editor.enabled = true;

        const score = ScoreLoader.loadAlphaTex(twoTracks, settings);

        const facade = new TestUiFacade();
        facade.rootContainer.width = 1300;
        const api = new AlphaTabApiBase<unknown>(facade, settings);
        const rendered = Promise.withResolvers<boolean>();
        api.postRenderFinished.on(() => rendered.resolve(true));
        api.error.on(e => rendered.reject(e));
        api.renderScore(score, [0, 1]);
        await rendered.promise;
        return api;
    }

    function beatAt(api: AlphaTabApiBase<unknown>, trackIndex: number, barIndex: number, beatIndex: number): Beat {
        return api.score!.tracks[trackIndex].staves[0].bars[barIndex].voices[0].beats[beatIndex];
    }

    // compares positions, not Beat objects: a failing deep comparison of the
    // cyclic model would flood the diff output.
    function where(beat: Beat | null): string {
        return beat ? `${beat.voice.bar.staff.track.index}:${beat.voice.bar.index}:${beat.index}` : 'none';
    }

    function range(editor: ScoreEditor<unknown>): string[] | null {
        const selection = editor.selectionRange;
        return selection ? selection.map(where) : null;
    }

    function trackEvents(editor: ScoreEditor<unknown>): string[] {
        const events: string[] = [];
        editor.cursorChanged.on(() => events.push('cursor'));
        editor.selectionChanged.on(() => events.push('selection'));
        return events;
    }

    function shiftClick(api: AlphaTabApiBase<unknown>, beat: Beat): void {
        const bounds = api.boundsLookup!.findBeat(beat)!.realBounds;
        const args = new TestMouseEventArgs(bounds.x + bounds.w / 2, bounds.y + bounds.h / 2, true);
        (api.canvasElement.mouseDown as EventEmitterOfT<IMouseEventArgs>).trigger(args);
    }

    it('extend-without-selection-anchors-at-cursor', async () => {
        const api = await createApi();
        const editor = api.editor!;
        editor.moveCursorToLocation(0, 0, 0, 0, 1);
        expect(range(editor)).toBeNull();
        const events = trackEvents(editor);

        editor.extendSelectionTo(beatAt(api, 0, 0, 3));

        expect(events).toEqual(['cursor', 'selection']);
        expect(where(editor.cursor.beat)).toBe('0:0:3');
        expect(range(editor)).toEqual(['0:0:1', '0:0:3']);

        api.destroy();
    });

    it('extend-with-selection-keeps-anchor', async () => {
        const api = await createApi();
        const editor = api.editor!;
        editor.moveCursorToLocation(0, 0, 0, 0, 1);
        editor.extendSelectionTo(beatAt(api, 0, 0, 2));
        const events = trackEvents(editor);

        // forward across the bar line
        editor.extendSelectionTo(beatAt(api, 0, 1, 1));
        expect(where(editor.cursor.beat)).toBe('0:1:1');
        expect(range(editor)).toEqual(['0:0:1', '0:1:1']);

        // backwards before the anchor
        editor.extendSelectionTo(beatAt(api, 0, 0, 0));
        expect(where(editor.cursor.beat)).toBe('0:0:0');
        expect(range(editor)).toEqual(['0:0:0', '0:0:1']);

        expect(events).toEqual(['cursor', 'selection', 'cursor', 'selection']);

        api.destroy();
    });

    it('extend-into-other-staff-re-anchors', async () => {
        const api = await createApi();
        const editor = api.editor!;
        editor.moveCursorToLocation(0, 0, 0, 0, 1);
        editor.extendSelectionTo(beatAt(api, 0, 0, 3));
        const events = trackEvents(editor);

        editor.extendSelectionTo(beatAt(api, 1, 0, 2));
        expect(events).toEqual(['cursor', 'selection']);
        expect(where(editor.cursor.beat)).toBe('1:0:2');
        expect(range(editor)).toBeNull();

        // the touched beat is the new anchor
        editor.extendSelectionTo(beatAt(api, 1, 1, 0));
        expect(range(editor)).toEqual(['1:0:2', '1:1:0']);

        api.destroy();
    });

    it('shift-click-extends-like-extend-selection-to', async () => {
        const api = await createApi();
        const editor = api.editor!;
        editor.moveCursorToLocation(0, 0, 0, 0, 1);
        const events = trackEvents(editor);

        shiftClick(api, beatAt(api, 0, 1, 2));

        expect(events).toEqual(['cursor', 'selection']);
        expect(where(editor.cursor.beat)).toBe('0:1:2');
        expect(range(editor)).toEqual(['0:0:1', '0:1:2']);

        api.destroy();
    });
});

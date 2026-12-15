import { AlphaTabApiBase } from '@coderline/alphatab/AlphaTabApiBase';
import type { EventEmitterOfT } from '@coderline/alphatab/EventEmitter';
import { ScoreLoader } from '@coderline/alphatab/importer/ScoreLoader';
import type { Beat } from '@coderline/alphatab/model/Beat';
import { Cursors } from '@coderline/alphatab/platform/Cursors';
import type { IContainer } from '@coderline/alphatab/platform/IContainer';
import type { IKeyboardEventArgs } from '@coderline/alphatab/platform/IKeyboardEventArgs';
import type { IMouseEventArgs } from '@coderline/alphatab/platform/IMouseEventArgs';
import type { ScoreRenderer } from '@coderline/alphatab/rendering/ScoreRenderer';
import type { ScoreRendererWrapper } from '@coderline/alphatab/rendering/ScoreRendererWrapper';
import type { BarBounds } from '@coderline/alphatab/rendering/utils/BarBounds';
import type { BeatBounds } from '@coderline/alphatab/rendering/utils/BeatBounds';
import { Bounds } from '@coderline/alphatab/rendering/utils/Bounds';
import { BoundsLookupWire } from '@coderline/alphatab/rendering/utils/BoundsLookupWire';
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

/**
 * @internal
 */
class TestKeyboardEventArgs implements IKeyboardEventArgs {
    public readonly key: string;
    public readonly ctrlKey: boolean = false;
    public readonly metaKey: boolean = false;
    public readonly shiftKey: boolean = false;
    public readonly altKey: boolean = false;

    public constructor(key: string) {
        this.key = key;
    }

    public preventDefault(): void {}
}

/**
 * Records the bounds the editor places the edit cursor at.
 * @internal
 */
class TestEditCursor {
    public bounds: Bounds = new Bounds();

    public setBounds(x: number, y: number, w: number, h: number): void {
        this.bounds = new Bounds(x, y, w, h);
    }
}

describe('ScoreEditorHitTestingTests', () => {
    // track 0: a piano with two staves, the second starting with a whole bar rest;
    // track 1: a guitar shown as standard notation and tablature (rests on beats 2 and 4),
    // its first note on the A string (alphaTex counts strings from the top: model string 2).
    const tex =
        '\\track "Piano" \\staff {score} C4.4 D4 E4 F4 | G4 A4 B4 C5 \\staff {score} \\clef F4 r.1 | C3.2 D3 ' +
        '\\track "Guitar" \\staff {score tabs} 3.5.4 r 5.1 r | 0.6.1';

    async function createApi(source: string = tex): Promise<AlphaTabApiBase<unknown>> {
        const settings = new Settings();
        settings.core.engine = 'svg';
        settings.core.includeNoteBounds = true;
        settings.editor.enabled = true;

        const score = ScoreLoader.loadAlphaTex(source, settings);

        const facade = new TestUiFacade();
        facade.rootContainer.width = 1300;
        const api = new AlphaTabApiBase<unknown>(facade, settings);
        const rendered = Promise.withResolvers<boolean>();
        api.postRenderFinished.on(() => rendered.resolve(true));
        api.error.on(e => rendered.reject(e));
        api.renderScore(score, score.tracks.map(t => t.index));
        await rendered.promise;
        return api;
    }

    function beatAt(
        api: AlphaTabApiBase<unknown>,
        trackIndex: number,
        staffIndex: number,
        barIndex: number,
        beatIndex: number
    ): Beat {
        return api.score!.tracks[trackIndex].staves[staffIndex].bars[barIndex].voices[0].beats[beatIndex];
    }

    // compares positions, not Beat objects: a failing deep comparison of the
    // cyclic model would flood the diff output.
    function where(beat: Beat | null): string {
        return beat
            ? `${beat.voice.bar.staff.track.index}:${beat.voice.bar.staff.index}:${beat.voice.bar.index}:${beat.index}`
            : 'none';
    }

    /** The bounds of the beat in its notation (first) or tablature (last) rendering. */
    function beatBounds(api: AlphaTabApiBase<unknown>, beat: Beat, tablature: boolean): BeatBounds {
        const all = api.boundsLookup!.findBeats(beat)!;
        const bounds = all.find(b => b.barBounds.isTablature === tablature);
        expect(bounds).toBeDefined();
        return bounds!;
    }

    /** The y of a tablature string line (string 1 = lowest = bottom line). */
    function stringLineY(bar: BarBounds, stringCount: number, string: number): number {
        const lineHeight = (bar.lastLineY - bar.firstLineY) / (stringCount - 1);
        return bar.firstLineY + (stringCount - string) * lineHeight;
    }

    function click(api: AlphaTabApiBase<unknown>, x: number, y: number, shiftKey: boolean = false): void {
        (api.canvasElement.mouseDown as EventEmitterOfT<IMouseEventArgs>).trigger(
            new TestMouseEventArgs(x, y, shiftKey)
        );
    }

    function centerX(bounds: BeatBounds): number {
        return bounds.visualBounds.x + bounds.visualBounds.w / 2;
    }

    function centerY(bar: BarBounds): number {
        return bar.realBounds.y + bar.realBounds.h / 2;
    }

    function attachEditCursor(api: AlphaTabApiBase<unknown>): TestEditCursor {
        const editCursor = new TestEditCursor();
        const container = editCursor as unknown as IContainer;
        api.editor!.onCursorsCreated(new Cursors(container, container, container, container, container));
        return editCursor;
    }

    it('records-the-tablature-rendering-in-the-bounds', async () => {
        const api = await createApi();
        const guitarBeat = beatAt(api, 1, 0, 0, 0);
        const all = api.boundsLookup!.findBeats(guitarBeat)!;
        expect(all.map(b => b.barBounds.isTablature)).toEqual([false, true]);
        expect(beatBounds(api, beatAt(api, 0, 1, 0, 0), false).barBounds.isTablature).toBe(false);
        api.destroy();
    });

    it('get-beat-bounds-at-pos-respects-the-staff-under-the-pointer', async () => {
        const api = await createApi();
        const lookup = api.boundsLookup!;
        // the C3 of the second staff, at the same x as the G4 of the first staff.
        const c3 = beatBounds(api, beatAt(api, 0, 1, 1, 0), false);
        const x = centerX(c3);
        const y = centerY(c3.barBounds);

        // upstream semantics kept: y only selects the staff system.
        expect(where(lookup.getBeatAtPos(x, y))).toBe('0:0:1:0');
        expect(where(lookup.getBeatBoundsAtPos(x, y)!.beat)).toBe('0:1:1:0');

        // above the first staff of the system: the closest staff.
        const first = beatBounds(api, beatAt(api, 0, 0, 0, 0), false).barBounds;
        expect(where(lookup.getBeatBoundsAtPos(x, first.realBounds.y - 1)!.beat)).toBe('0:0:1:0');

        // the tablature rendering of the guitar staff.
        const tab = beatBounds(api, beatAt(api, 1, 0, 0, 0), true);
        expect(lookup.getBeatBoundsAtPos(centerX(tab), centerY(tab.barBounds))).toBe(tab);
        api.destroy();
    });

    it('click-on-second-staff-places-the-cursor-on-it', async () => {
        const api = await createApi();
        const editor = api.editor!;
        editor.moveCursorToLocation(0, 0, 0, 0, 2);

        // the whole bar rest of the second staff, at the x of the first staff's first beat.
        const rest = beatBounds(api, beatAt(api, 0, 1, 0, 0), false);
        click(api, centerX(rest), centerY(rest.barBounds));
        expect(where(editor.cursor.beat)).toBe('0:1:0:0');

        // second beat of the second staff in bar 2 (x between beats of the first staff).
        const d3 = beatBounds(api, beatAt(api, 0, 1, 1, 1), false);
        click(api, centerX(d3), centerY(d3.barBounds));
        expect(where(editor.cursor.beat)).toBe('0:1:1:1');

        // between the staves, closer to the second one.
        const top = beatBounds(api, beatAt(api, 0, 0, 0, 0), false).barBounds;
        const gapTop = top.realBounds.y + top.realBounds.h;
        const gapBottom = rest.barBounds.realBounds.y;
        click(api, centerX(rest), gapBottom - (gapBottom - gapTop) / 4);
        expect(where(editor.cursor.beat)).toBe('0:1:0:0');

        api.destroy();
    });

    it('shift-click-on-second-staff-extends-on-it', async () => {
        const api = await createApi();
        const editor = api.editor!;
        editor.moveCursorToLocation(0, 1, 1, 0, 0);

        const d3 = beatBounds(api, beatAt(api, 0, 1, 1, 1), false);
        click(api, centerX(d3), centerY(d3.barBounds), true);
        expect(where(editor.cursor.beat)).toBe('0:1:1:1');
        expect(editor.selectionRange!.map(where)).toEqual(['0:1:1:0', '0:1:1:1']);

        const rest = beatBounds(api, beatAt(api, 0, 1, 0, 0), false);
        click(api, centerX(rest), centerY(rest.barBounds), true);
        expect(where(editor.cursor.beat)).toBe('0:1:0:0');
        expect(editor.selectionRange!.map(where)).toEqual(['0:1:0:0', '0:1:1:0']);

        api.destroy();
    });

    it('click-on-tablature-string-without-note-sets-the-string', async () => {
        const api = await createApi();
        const editor = api.editor!;
        editor.moveCursorToLocation(0, 0, 0, 0, 0);

        // the rest on beat 2, on the line of string 4.
        const rest = beatBounds(api, beatAt(api, 1, 0, 0, 1), true);
        click(api, centerX(rest), stringLineY(rest.barBounds, 6, 4) + 1);
        expect(where(editor.cursor.beat)).toBe('1:0:0:1');
        expect(editor.cursor.string).toBe(4);

        // beat 1 holds a note on string 2 only: a click on the line of string 5 targets string 5.
        const note = beatBounds(api, beatAt(api, 1, 0, 0, 0), true);
        expect(note.notes!.map(n => n.note.string)).toEqual([2]);
        click(api, centerX(note), stringLineY(note.barBounds, 6, 5) - 1);
        expect(where(editor.cursor.beat)).toBe('1:0:0:0');
        expect(editor.cursor.string).toBe(5);

        // on the fret number of the note: its string.
        click(api, centerX(note), stringLineY(note.barBounds, 6, 2));
        expect(editor.cursor.string).toBe(2);

        // below the last line: the lowest string.
        click(api, centerX(rest), note.barBounds.lastLineY + 5);
        expect(editor.cursor.string).toBe(1);

        api.destroy();
    });

    it('click-on-notation-of-double-staff-keeps-note-string-behavior', async () => {
        const api = await createApi();
        const editor = api.editor!;
        editor.moveCursorToLocation(1, 0, 0, 0, 1, 4);

        // on the notation note head of the note on string 2.
        const notation = beatBounds(api, beatAt(api, 1, 0, 0, 0), false);
        expect(notation.notes!.map(n => n.note.string)).toEqual([2]);
        const head = notation.notes![0].noteHeadBounds;
        click(api, head.x + head.w / 2, head.y + head.h / 2);
        expect(where(editor.cursor.beat)).toBe('1:0:0:0');
        expect(editor.cursor.string).toBe(2);

        // on the notation of the rest: the string is kept.
        editor.moveCursorToLocation(1, 0, 0, 0, 0, 4);
        const rest = beatBounds(api, beatAt(api, 1, 0, 0, 1), false);
        click(api, centerX(rest), rest.barBounds.firstLineY);
        expect(where(editor.cursor.beat)).toBe('1:0:0:1');
        expect(editor.cursor.string).toBe(4);

        api.destroy();
    });

    it('edit-cursor-is-drawn-on-the-tablature-of-a-double-staff', async () => {
        const api = await createApi();
        const editor = api.editor!;
        const editCursor = attachEditCursor(api);

        // the note on string 2: framed around its fret number on the tablature.
        editor.moveCursorToLocation(1, 0, 0, 0, 0, 2);
        const note = beatBounds(api, beatAt(api, 1, 0, 0, 0), true);
        const fret = note.notes![0].noteHeadBounds;
        expect(editCursor.bounds).toEqual(new Bounds(fret.x - 2, fret.y - 2, fret.w + 4, fret.h + 4));

        // no note on string 5: a box centered on the string 5 line of the tablature.
        editor.moveCursorToLocation(1, 0, 0, 0, 1, 5);
        const rest = beatBounds(api, beatAt(api, 1, 0, 0, 1), true);
        const lineHeight = (rest.barBounds.lastLineY - rest.barBounds.firstLineY) / 5;
        const lineY = stringLineY(rest.barBounds, 6, 5);
        expect(editCursor.bounds.x).toBeCloseTo(rest.visualBounds.x - 2);
        expect(editCursor.bounds.y).toBeCloseTo(lineY - lineHeight / 2);
        expect(editCursor.bounds.w).toBeCloseTo(rest.visualBounds.w + 4);
        expect(editCursor.bounds.h).toBeCloseTo(lineHeight);

        // a staff without strings: the full bar height of its own staff.
        editor.moveCursorToLocation(0, 1, 0, 0, 0);
        const pianoRest = beatBounds(api, beatAt(api, 0, 1, 0, 0), false);
        const bar = pianoRest.barBounds.visualBounds;
        expect(editCursor.bounds).toEqual(
            new Bounds(pianoRest.visualBounds.x - 2, bar.y, pianoRest.visualBounds.w + 4, bar.h)
        );

        api.destroy();
    });

    it('get-staff-position-at-reads-the-rendering-under-the-pointer', async () => {
        const api = await createApi();
        const editor = api.editor!;

        // tablature: the string line under the pointer.
        const tab = beatBounds(api, beatAt(api, 1, 0, 0, 1), true);
        const onTab = editor.getStaffPositionAt(centerX(tab), stringLineY(tab.barBounds, 6, 3) + 2)!;
        expect(where(onTab.beat)).toBe('1:0:0:1');
        expect(onTab.isStringed).toBe(true);
        expect(onTab.string).toBe(3);
        expect(onTab.midi).toBe(-1);
        expect(onTab.snapY).toBeCloseTo(stringLineY(tab.barBounds, 6, 3));

        // notation of the same staff: a diatonic pitch (G2 clef, top line F5).
        const notation = beatBounds(api, beatAt(api, 1, 0, 0, 1), false);
        const onNotation = editor.getStaffPositionAt(centerX(notation), notation.barBounds.firstLineY + 1)!;
        expect(where(onNotation.beat)).toBe('1:0:0:1');
        expect(onNotation.isStringed).toBe(false);
        expect(onNotation.string).toBe(0);
        expect(onNotation.midi).toBe(77);
        expect(onNotation.snapY).toBeCloseTo(notation.barBounds.firstLineY);

        // second piano staff (F4 clef, bottom line G2).
        const pianoRest = beatBounds(api, beatAt(api, 0, 1, 0, 0), false);
        const onPiano = editor.getStaffPositionAt(centerX(pianoRest), pianoRest.barBounds.lastLineY)!;
        expect(where(onPiano.beat)).toBe('0:1:0:0');
        expect(onPiano.isStringed).toBe(false);
        expect(onPiano.midi).toBe(43);

        api.destroy();
    });

    it('worker-decoded-bounds-still-find-the-tablature', async () => {
        const api = await createApi();
        const editor = api.editor!;
        const tab = beatBounds(api, beatAt(api, 1, 0, 0, 1), true);
        const notation = beatBounds(api, beatAt(api, 1, 0, 0, 1), false);
        const tabPoint = [centerX(tab), centerY(tab.barBounds)];
        const notationPoint = [centerX(notation), notation.barBounds.firstLineY + 1];

        // bounds handed over by a rendering worker: no staff lines, no tablature flag.
        const renderer = (api.renderer as ScoreRendererWrapper).instance as ScoreRenderer;
        renderer.boundsLookup = BoundsLookupWire.decode(BoundsLookupWire.encode(renderer.boundsLookup!), api.score!);
        expect(api.boundsLookup!.findBeats(beatAt(api, 1, 0, 0, 1))!.map(b => b.barBounds.isTablature)).toEqual([
            false,
            false
        ]);

        const onTab = editor.getStaffPositionAt(tabPoint[0], tabPoint[1])!;
        expect(onTab.isStringed).toBe(true);
        expect(onTab.string).toBeGreaterThan(0);
        const onNotation = editor.getStaffPositionAt(notationPoint[0], notationPoint[1])!;
        expect(onNotation.isStringed).toBe(false);

        api.destroy();
    });

    function pressKey(api: AlphaTabApiBase<unknown>, key: string): void {
        (api.container.keyDown as EventEmitterOfT<IKeyboardEventArgs>).trigger(new TestKeyboardEventArgs(key));
    }

    /** The bar-height box a standard staff draws around the beat. */
    function staffBox(bounds: BeatBounds): Bounds {
        const bar = bounds.barBounds.visualBounds;
        return new Bounds(bounds.visualBounds.x - 2, bar.y, bounds.visualBounds.w + 4, bar.h);
    }

    /** Whether the edit cursor box is centered within the staff lines of the bar bounds. */
    function within(cursor: Bounds, bar: BarBounds): boolean {
        const center = cursor.y + cursor.h / 2;
        return center >= bar.firstLineY - 1 && center <= bar.lastLineY + 1;
    }

    it('edit-cursor-follows-the-clicked-rendering-of-a-double-staff', async () => {
        const api = await createApi();
        const editor = api.editor!;
        const editCursor = attachEditCursor(api);

        // default: the tablature.
        editor.moveCursorToLocation(1, 0, 0, 0, 1);
        expect(editor.cursor.onTablature).toBe(true);

        // a click on the notation of the rest: the cursor is drawn on the notation, like a standard staff.
        const notationRest = beatBounds(api, beatAt(api, 1, 0, 0, 1), false);
        click(api, centerX(notationRest), notationRest.barBounds.firstLineY + 1);
        expect(where(editor.cursor.beat)).toBe('1:0:0:1');
        expect(editor.cursor.onTablature).toBe(false);
        expect(editCursor.bounds).toEqual(staffBox(notationRest));

        // a click on the note head of the notation: still the bar-height box of the notation.
        const notationNote = beatBounds(api, beatAt(api, 1, 0, 0, 0), false);
        const head = notationNote.notes![0].noteHeadBounds;
        click(api, head.x + head.w / 2, head.y + head.h / 2);
        expect(editor.cursor.string).toBe(2);
        expect(editor.cursor.onTablature).toBe(false);
        expect(editCursor.bounds).toEqual(staffBox(notationNote));

        // a click on the tablature: back to the string box / fret frame.
        const tabNote = beatBounds(api, beatAt(api, 1, 0, 0, 0), true);
        click(api, centerX(tabNote), stringLineY(tabNote.barBounds, 6, 2));
        expect(editor.cursor.onTablature).toBe(true);
        const fret = tabNote.notes![0].noteHeadBounds;
        expect(editCursor.bounds).toEqual(new Bounds(fret.x - 2, fret.y - 2, fret.w + 4, fret.h + 4));

        // a shift+click on the notation extends the selection without changing the rendering.
        click(api, centerX(notationRest), notationRest.barBounds.firstLineY + 1, true);
        expect(where(editor.cursor.beat)).toBe('1:0:0:1');
        expect(editor.cursor.onTablature).toBe(true);
        expect(within(editCursor.bounds, beatBounds(api, beatAt(api, 1, 0, 0, 1), true).barBounds)).toBe(true);

        // staves with a single rendering are not affected.
        const pianoRest = beatBounds(api, beatAt(api, 0, 1, 0, 0), false);
        click(api, centerX(pianoRest), centerY(pianoRest.barBounds));
        expect(editor.cursor.onTablature).toBe(false);
        expect(editCursor.bounds).toEqual(staffBox(pianoRest));

        api.destroy();
    });

    it('navigation-keeps-the-rendering-of-the-cursor', async () => {
        const api = await createApi();
        const editor = api.editor!;
        const editCursor = attachEditCursor(api);

        const notationNote = beatBounds(api, beatAt(api, 1, 0, 0, 0), false);
        click(api, centerX(notationNote), notationNote.barBounds.firstLineY + 1);
        expect(editor.cursor.onTablature).toBe(false);

        pressKey(api, 'ArrowRight');
        expect(where(editor.cursor.beat)).toBe('1:0:0:1');
        expect(editor.cursor.onTablature).toBe(false);
        expect(editCursor.bounds).toEqual(staffBox(beatBounds(api, beatAt(api, 1, 0, 0, 1), false)));

        editor.moveCursorNextBeat();
        expect(where(editor.cursor.beat)).toBe('1:0:0:2');
        expect(editor.cursor.onTablature).toBe(false);
        expect(editCursor.bounds).toEqual(staffBox(beatBounds(api, beatAt(api, 1, 0, 0, 2), false)));

        // across the bar line
        pressKey(api, 'ArrowRight');
        pressKey(api, 'ArrowRight');
        expect(where(editor.cursor.beat)).toBe('1:0:1:0');
        expect(editor.cursor.onTablature).toBe(false);

        api.destroy();
    });

    it('move-cursor-to-location-keeps-or-sets-the-rendering', async () => {
        const api = await createApi();
        const editor = api.editor!;
        const editCursor = attachEditCursor(api);

        // explicit notation
        editor.moveCursorToLocation(1, 0, 0, 0, 1, 0, false);
        expect(editor.cursor.onTablature).toBe(false);
        expect(editCursor.bounds).toEqual(staffBox(beatBounds(api, beatAt(api, 1, 0, 0, 1), false)));

        // same staff without the parameter: kept
        editor.moveCursorToLocation(1, 0, 0, 0, 2);
        expect(editor.cursor.onTablature).toBe(false);
        expect(editCursor.bounds).toEqual(staffBox(beatBounds(api, beatAt(api, 1, 0, 0, 2), false)));

        // explicit tablature
        editor.moveCursorToLocation(1, 0, 0, 0, 2, 0, true);
        expect(editor.cursor.onTablature).toBe(true);
        expect(within(editCursor.bounds, beatBounds(api, beatAt(api, 1, 0, 0, 2), true).barBounds)).toBe(true);

        // another staff and back without the parameter: the default (tablature)
        editor.moveCursorToLocation(1, 0, 0, 0, 2, 0, false);
        editor.moveCursorToLocation(0, 0, 0, 0, 0);
        expect(editor.cursor.onTablature).toBe(false);
        editor.moveCursorToLocation(1, 0, 0, 0, 0);
        expect(editor.cursor.onTablature).toBe(true);

        // the parameter is ignored on a staff without tablature
        editor.moveCursorToLocation(0, 1, 0, 0, 0, 0, true);
        expect(editor.cursor.onTablature).toBe(false);

        api.destroy();
    });

    it('pitch-from-notation-takes-the-lowest-fret', async () => {
        const api = await createApi();
        const editor = api.editor!;
        const staff = api.score!.tracks[1].staves[0];
        // written value sounding as C4 (midi 60): E2 string 20, A2 15, D3 10, G3 5, B3 1, E4 none.
        const c4 = 60 - staff.displayTranspositionPitch;

        editor.moveCursorToLocation(1, 0, 0, 0, 1, 1, false);
        editor.setPitchAtCursor(c4);
        const notes = beatAt(api, 1, 0, 0, 1).notes;
        expect(notes.map(n => `${n.string}/${n.fret}`)).toEqual(['5/1']);
        expect(editor.cursor.string).toBe(5);
        expect(editor.cursor.onTablature).toBe(false);

        api.destroy();
    });

    it('pitch-from-tablature-tries-the-cursor-string-first', async () => {
        const api = await createApi();
        const editor = api.editor!;
        const staff = api.score!.tracks[1].staves[0];
        const c4 = 60 - staff.displayTranspositionPitch;

        editor.moveCursorToLocation(1, 0, 0, 0, 1, 1, true);
        editor.setPitchAtCursor(c4);
        const notes = beatAt(api, 1, 0, 0, 1).notes;
        expect(notes.map(n => `${n.string}/${n.fret}`)).toEqual(['1/20']);
        expect(editor.cursor.string).toBe(1);

        api.destroy();
    });

    it('arrow-up-down-repitch-on-notation-and-change-string-on-tablature', async () => {
        const api = await createApi();
        const editor = api.editor!;
        const note = beatAt(api, 1, 0, 0, 0).notes[0];
        expect(`${note.string}/${note.fret}`).toBe('2/3');

        // notation: a semitone up/down on the note under the cursor, string kept.
        editor.moveCursorToLocation(1, 0, 0, 0, 0, 2, false);
        pressKey(api, 'ArrowUp');
        expect(`${note.string}/${note.fret}`).toBe('2/4');
        expect(editor.cursor.string).toBe(2);
        pressKey(api, 'ArrowDown');
        pressKey(api, 'ArrowDown');
        expect(`${note.string}/${note.fret}`).toBe('2/2');
        expect(editor.cursor.string).toBe(2);

        // tablature: the cursor changes string, the note stays.
        editor.moveCursorToLocation(1, 0, 0, 0, 0, 2, true);
        pressKey(api, 'ArrowUp');
        expect(`${note.string}/${note.fret}`).toBe('2/2');
        expect(editor.cursor.string).toBe(3);

        api.destroy();
    });

    it('click-on-a-note-head-of-a-chord-chooses-the-note', async () => {
        // a chord on a bass staff whose lower note sits far below the staff, on ledger lines.
        const api = await createApi('\\track "Piano" \\staff {score} \\clef F4 (D3 C1).1 | C3.1');
        const editor = api.editor!;
        const beat = beatAt(api, 0, 0, 0, 0);
        const bounds = beatBounds(api, beat, false);
        const head = (value: number) => {
            const found = bounds.notes!.find(n => n.note.realValue === value);
            expect(found).toBeDefined();
            return found!;
        };
        const centerOf = (b: Bounds) => [b.x + b.w / 2, b.y + b.h / 2] as const;
        const d3 = head(50);
        const c1 = head(24);
        // without a click, the first note of the beat
        editor.moveCursorToLocation(0, 0, 0, 0, 0);
        expect(editor.cursor.note?.realValue).toBe(50);

        // the note below the staff
        click(api, ...centerOf(c1.noteHeadBounds));
        expect(where(editor.cursor.beat)).toBe('0:0:0:0');
        expect(editor.cursor.note?.realValue).toBe(c1.note.realValue);

        // beside the heads (top of the staff, D3 sits on its middle line): the chosen note stays
        click(api, centerX(bounds), bounds.barBounds.firstLineY + 1);
        expect(editor.cursor.note?.realValue).toBe(c1.note.realValue);

        // the note in the staff
        click(api, ...centerOf(d3.noteHeadBounds));
        expect(editor.cursor.note?.realValue).toBe(d3.note.realValue);

        // another beat, then back by the keyboard: the chosen note is no longer in the beat
        editor.moveCursorToLocation(0, 0, 1, 0, 0);
        expect(editor.cursor.note!.realValue).toBe(48);

        // Delete removes the chosen note
        click(api, ...centerOf(c1.noteHeadBounds));
        editor.removeNoteAtCursor();
        expect(beat.notes.map(n => n.realValue)).toEqual([50]);

        api.destroy();
    });
});


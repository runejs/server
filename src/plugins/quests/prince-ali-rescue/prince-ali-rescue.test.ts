import { journalEntryFor } from '@engine/world/actor/player/quest';
import { PRINCE_ALI_RESCUE_JOURNAL, gatheringJournal } from './journal';
import {
    type Holdings,
    canMakeRope,
    canMakeWig,
    enoughBeerForJoe,
    hasDisguise,
    hasEscapeKit,
    lostTheKey,
    osmanCanMakeKey,
    pasteIngredients,
} from './recipes';
import { KeyStatus, Stage } from './stages';

/** An inventory holding the given items, so many of each. */
const holding = (items: { [itemKey: string]: number }): Holdings => ({ amount: itemKey => items[itemKey] ?? 0 });

describe('Prince Ali Rescue', () => {
    it('keeps the stages the toll gate reads: the prince is saved at 100', () => {
        expect(Stage).toMatchObject({ started: 10, spokenOsman: 20, prepFinished: 30, guardDrunk: 40, tiedKeli: 50, saved: 100 });
    });

    it('mixes Aggie’s paste from ash, flour, redberries and water, a bucket before a jug', () => {
        const base = { 'rs:ashes': 1, 'rs:pot_of_flour': 1, 'rs:redberries': 1 };
        expect(pasteIngredients(holding(base))).toBeNull();
        expect(pasteIngredients(holding({ ...base, 'rs:jug_of_water': 1 }))).toEqual([
            'rs:redberries',
            'rs:pot_of_flour',
            'rs:ashes',
            'rs:jug_of_water',
        ]);
        expect(pasteIngredients(holding({ ...base, 'rs:jug_of_water': 1, 'rs:bucket_of_water': 1 }))).toContain('rs:bucket_of_water');
        expect(pasteIngredients(holding({ 'rs:ashes': 1, 'rs:pot_of_flour': 1, 'rs:bucket_of_water': 1 }))).toBeNull();
    });

    it('has Ned make a wig of 3 balls of wool and a rope of 4', () => {
        expect([canMakeWig(holding({ 'rs:ball_of_wool': 2 })), canMakeWig(holding({ 'rs:ball_of_wool': 3 }))]).toEqual([false, true]);
        expect([canMakeRope(holding({ 'rs:ball_of_wool': 3 })), canMakeRope(holding({ 'rs:ball_of_wool': 4 }))]).toEqual([false, true]);
    });

    it('calls the blonde wig, not the plain one, part of the disguise, and wants the key too for the escape', () => {
        const disguise = { 'rs:wig': 1, 'rs:pink_skirt': 1, 'rs:paste': 1 };
        expect(hasDisguise(holding(disguise))).toBe(true);
        expect(hasDisguise(holding({ ...disguise, 'rs:wig': 0, 'rs:wig:2421': 1 }))).toBe(false);
        expect(hasEscapeKit(holding(disguise))).toBe(false);
        expect(hasEscapeKit(holding({ ...disguise, 'rs:bronze_key': 1 }))).toBe(true);
    });

    it('has Osman make the key once, from a print and a bronze bar', () => {
        const both = holding({ 'rs:key_print': 1, 'rs:bronze_bar': 1 });
        expect(osmanCanMakeKey(KeyStatus.none, both)).toBe(true);
        expect(osmanCanMakeKey(KeyStatus.none, holding({ 'rs:key_print': 1 }))).toBe(false);
        expect(osmanCanMakeKey(KeyStatus.made, both)).toBe(false);
        expect(osmanCanMakeKey(KeyStatus.claimed, both)).toBe(false);
    });

    it('counts a key lost only once Leela has handed it over and it is neither carried nor banked', () => {
        expect(lostTheKey(KeyStatus.claimed, false)).toBe(true);
        expect(lostTheKey(KeyStatus.claimed, true)).toBe(false);
        expect(lostTheKey(KeyStatus.made, false)).toBe(false);
        expect(lostTheKey(KeyStatus.none, false)).toBe(false);
    });

    it('gets Joe drunk on three beers, not two', () => {
        expect([enoughBeerForJoe(2), enoughBeerForJoe(3)]).toEqual([false, true]);
    });

    it('writes the key’s journal line by the key’s status, and strikes the kit carried', () => {
        const carrying = (items: string[]) => (itemKey: string) => items.includes(itemKey);
        // The page as filmed in October 2008, under Hassan's and Osman's lines
        const none = gatheringJournal(KeyStatus.none, carrying([]));
        expect(none).toContain('<str>I started this quest by speaking to Hassan');
        expect(none).toContain('<col=800000>Prince Ali</col> has been <col=800000>kidnapped</col>');
        expect(none).toContain('Talk to <col=800000>Leela</col> near <col=800000>Draynor Village</col> for advice.\n');
        expect(none).toContain('Get a <col=800000>duplicate</col> of the <col=800000>key</col>');
        expect(none).toContain("Get some <col=800000>rope</col> to tie up the Princes' <col=800000>kidnapper</col>.\n");
        const made = gatheringJournal(KeyStatus.made, carrying(['rs:rope', 'rs:wig']));
        expect(made).toContain('I have duplicated a key, I need to get it from <col=800000>Leela</col>.');
        expect(made).toContain('<str>I have some rope with me</str>');
        expect(made).toContain('<str>I have a wig suitable for disguise with me.</str>');
        expect(made).not.toContain('Get a <col=800000>Wig');
        expect(gatheringJournal(KeyStatus.claimed, carrying([]))).toContain(
            '<str>I have duplicated a key, I need to get it from Leela.</str>',
        );
    });

    it('has a journal entry for every stage and for the quest complete', () => {
        for (const stage of [...Object.values(Stage), 'complete' as const]) {
            expect(journalEntryFor(PRINCE_ALI_RESCUE_JOURNAL, stage)).toBeDefined();
        }
        expect(PRINCE_ALI_RESCUE_JOURNAL.complete).toContain('QUEST COMPLETE!');
        expect(PRINCE_ALI_RESCUE_JOURNAL[Stage.saved]).toContain('<col=800000>Hassan</col> to claim my reward.');
    });
});

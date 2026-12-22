import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { journalEntryFor } from '@engine/world/actor/player/quest';
import { layOut } from '@plugins/items/books/book-reader';
import { type Carried, SHIELD_OF_ARRAV_JOURNAL, arravJournal } from './journal';
import { claimFor } from './king-roald';
import { BlackArm, type Gang, Phoenix, gangsFor, gangsOf, isBlackArm, isPhoenix, progressFor } from './stages';

/** A player at a progress number, as far as the quest's stage helpers look. */
const playerAt = (progress: QuestKey, completedAs?: Gang): Player =>
    ({
        getQuest: () => ({ progress, complete: progress === 'complete', metadata: completedAs ? { completedAs } : {} }),
    }) as unknown as Player;

const nothing: Carried = { report: 0, certificates: 0, phoenixHalf: 0, blackArmHalf: 0, crossbows: 0, key: 0 };

describe('Shield of Arrav', () => {
    it("keeps Lost City 377's two varps for its stages", () => {
        expect(Phoenix).toEqual({
            notStarted: 0,
            started: 1,
            readBook: 2,
            spokenReldo: 3,
            spokenBaraek: 4,
            spokenStraven: 8,
            joined: 9,
            complete: 10,
        });
        expect(BlackArm).toEqual({ notStarted: 0, started: 1, spokenKatrine: 2, joined: 3, complete: 4 });
    });

    it('holds both routes in one progress number, and gives them back', () => {
        expect(progressFor({ phoenix: 0, blackArm: 0 })).toBe(0);
        expect(progressFor({ phoenix: Phoenix.readBook, blackArm: BlackArm.joined })).toBe(302);
        for (let phoenix = 0; phoenix < Phoenix.complete; phoenix++) {
            for (let blackArm = 0; blackArm < BlackArm.complete; blackArm++) {
                expect(gangsFor(progressFor({ phoenix, blackArm }), undefined)).toEqual({ phoenix, blackArm });
            }
        }
        expect(gangsFor('complete', 'phoenix')).toEqual({ phoenix: Phoenix.complete, blackArm: 0 });
        expect(gangsFor('complete', 'blackArm')).toEqual({ phoenix: 0, blackArm: BlackArm.complete });
    });

    it('colours the quest tab as 377 does: started on either route is under way, either completion complete', () => {
        // The engine's colours: red at 0, yellow above, green once complete
        expect(progressFor({ phoenix: 0, blackArm: 0 })).toBe(0);
        expect(progressFor({ phoenix: Phoenix.started, blackArm: 0 })).toBeGreaterThan(0);
        expect(progressFor({ phoenix: 0, blackArm: BlackArm.started })).toBeGreaterThan(0);
    });

    it('makes a gang member of a player who joined or finished as one, and of no one else', () => {
        expect([isPhoenix(playerAt(Phoenix.spokenStraven)), isPhoenix(playerAt(Phoenix.joined))]).toEqual([false, true]);
        expect(isPhoenix(playerAt('complete', 'phoenix'))).toBe(true);
        expect(isBlackArm(playerAt('complete', 'phoenix'))).toBe(false);
        expect(isBlackArm(playerAt(progressFor({ phoenix: Phoenix.spokenBaraek, blackArm: BlackArm.joined })))).toBe(true);
        expect(isPhoenix(playerAt(progressFor({ phoenix: Phoenix.spokenBaraek, blackArm: BlackArm.joined })))).toBe(false);
        expect(gangsOf(playerAt('complete', 'blackArm'))).toEqual({ phoenix: 0, blackArm: BlackArm.complete });
    });

    it('shuts the other route in the journal once a gang is joined', () => {
        const both = arravJournal({ phoenix: Phoenix.spokenBaraek, blackArm: BlackArm.spokenKatrine }, nothing);
        expect(both).toContain('Baraek told me that the');
        expect(both).toContain('<str>I also spoke to the Tramp in Varrock.</str>');
        const phoenix = arravJournal({ phoenix: Phoenix.joined, blackArm: BlackArm.spokenKatrine }, nothing);
        expect(phoenix).toContain('I can now search the <col=800000>Gang Headquarters</col>');
        expect(phoenix).not.toContain('Katrine');
        const blackArm = arravJournal({ phoenix: Phoenix.spokenBaraek, blackArm: BlackArm.joined }, nothing);
        expect(blackArm).toContain('she allowed me to join the <col=800000>Black Arm Gang</col>');
        expect(blackArm).not.toContain('Baraek');
    });

    it('writes the journal by what the player carries, as 377 does', () => {
        const straven = { phoenix: Phoenix.spokenStraven, blackArm: 0 };
        expect(arravJournal(straven, nothing)).toContain('I can find <col=800000>Jonny</col> in the');
        expect(arravJournal(straven, { ...nothing, report: 1 })).toContain('I should take this <col=800000>Report</col>');
        const katrine = { phoenix: 0, blackArm: BlackArm.spokenKatrine };
        expect(arravJournal(katrine, nothing)).toContain('to infiltrate the Phoenix Gang.');
        expect(arravJournal(katrine, { ...nothing, key: 1 })).toContain("<col=800000>Phoenix Gang's Weapon Stash</col>");
        expect(arravJournal(katrine, { ...nothing, crossbows: 2 })).toContain('I should now return them to');
        const joined = { phoenix: Phoenix.joined, blackArm: 0 };
        expect(arravJournal(joined, { ...nothing, phoenixHalf: 1 })).toContain('I should see if a <col=800000>Fellow Adventurer</col>');
        expect(arravJournal(joined, { ...nothing, phoenixHalf: 1, blackArmHalf: 1 })).toContain('to see if they');
        expect(arravJournal(joined, { ...nothing, certificates: 2 })).toContain('gave me two <col=800000>Certificates</col>');
        expect(arravJournal(joined, { ...nothing, certificates: 1 })).toContain('gave us a <col=800000>Certificate</col> each');
    });

    it('opens the journal with how to start, and ends a finished one struck through and complete', () => {
        expect(arravJournal({ phoenix: 0, blackArm: 0 }, nothing)).toContain(
            'I can start this quest by speaking to <col=800000>Reldo</col>',
        );
        const done = arravJournal({ phoenix: 0, blackArm: BlackArm.complete }, nothing);
        expect(done).toContain('<str>I took my Certificate to King Roald in Varrock Palace');
        expect(done.endsWith('QUEST COMPLETE!</col>')).toBe(true);
        for (const stage of [0, 1, 4, 100, 302, 'complete' as const]) {
            expect(journalEntryFor(SHIELD_OF_ARRAV_JOURNAL, stage)).toBeDefined();
        }
    });

    it('pays a gang member once, and nobody else', () => {
        expect(claimFor(false, false)).toBe('notYours');
        expect(claimFor(true, false)).toBe('paid');
        expect(claimFor(true, true)).toBe('claimed');
    });

    it("lays the book's pages out over the interface's, a long one running on", () => {
        const words = (line: string) => line.split(' ');
        expect(layOut(['a b|c', 'd'], words)).toEqual([['a', 'b', 'c'], ['d']]);
        expect(layOut(['a||b'], line => [line])).toEqual([['a', '', 'b']]);
        const long = Array.from({ length: 20 }, (_, i) => `${i}`).join('|');
        expect(layOut([long], line => [line]).map(page => page.length)).toEqual([15, 5]);
    });
});

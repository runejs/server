import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { journalEntryFor } from '@engine/world/actor/player/quest';
import { layOut } from '@plugins/items/books/book-reader';
import { walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { openBlackArmDoor } from './black-arm-hideout';
import { type Carried, SHIELD_OF_ARRAV_JOURNAL, arravJournal } from './journal';
import { claimFor } from './king-roald';
import { arravReldoBranches } from './reldo-branch';
import { BlackArm, type Gang, Phoenix, completeQuest, gangsFor, gangsOf, isBlackArm, isPhoenix, progressFor } from './stages';
import { reportOnStraven } from './straven';

/** A player at a progress number, as far as the quest's stage helpers look. */
const playerAt = (progress: QuestKey, completedAs?: Gang): Player =>
    ({
        getQuest: () => ({ progress, complete: progress === 'complete', metadata: completedAs ? { completedAs } : {} }),
    }) as unknown as Player;

jest.mock('@engine/world/actor/dialogue', () => ({
    ...jest.requireActual('@engine/world/actor/dialogue'),
    dialogue: jest.fn(async () => true),
}));
jest.mock('@plugins/objects/doors/walk-through-door', () => ({
    ...jest.requireActual('@plugins/objects/doors/walk-through-door'),
    walkThroughDoor: jest.fn(),
}));
const talk = dialogue as jest.Mock;

/** The same with Jonny's report in the pack. */
const withReport = (progress: number): Player =>
    Object.assign(playerAt(progress), { inventory: { amount: (itemId: number) => (itemId === gameId('rs:scroll') ? 1 : 0) } });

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
                const isInBoth = phoenix === Phoenix.joined && blackArm === BlackArm.joined;
                expect(gangsFor(progressFor({ phoenix, blackArm }), undefined)).toEqual({ phoenix, blackArm: isInBoth ? 0 : blackArm });
            }
        }
        expect(gangsFor('complete', 'phoenix')).toEqual({ phoenix: Phoenix.complete, blackArm: 0 });
        expect(gangsFor('complete', 'blackArm')).toEqual({ phoenix: 0, blackArm: BlackArm.complete });
    });

    it('makes a Phoenix alone of whoever a save has in both gangs, and lets them finish as one', () => {
        const both = playerAt(progressFor({ phoenix: Phoenix.joined, blackArm: BlackArm.joined }));
        expect([isPhoenix(both), isBlackArm(both)]).toEqual([true, false]);
        expect(claimFor(isPhoenix(both) || isBlackArm(both), false)).toBe('paid');
        const quest = both.getQuest('');
        const finishes = { getQuest: () => quest, setQuestProgress: jest.fn() } as unknown as Player;
        completeQuest(finishes);
        expect(quest.metadata.completedAs).toBe('phoenix');
    });

    it('has Straven take the report from whoever is on his mission, and never from a Black Arm', async () => {
        const uses = async (progress: number) => {
            talk.mockClear();
            await reportOnStraven({ player: withReport(progress), npc: {} } as never);
            return JSON.stringify(talk.mock.calls.map(([, tree]) => (tree as unknown[]).map(String)));
        };
        const onMission = { phoenix: Phoenix.spokenStraven, blackArm: BlackArm.spokenKatrine };
        expect(await uses(progressFor(onMission))).toContain('I have the intelligence report!');
        const refused = await uses(progressFor({ ...onMission, blackArm: BlackArm.joined }));
        expect(refused).toContain('Black Arm dog!');
        expect(refused).not.toContain('report');
    });

    it('has Reldo offer the quest to a Black Arm under way, and to nobody who is done', () => {
        const offers = (...who: Parameters<typeof playerAt>) => arravReldoBranches(playerAt(...who)).length;
        expect([offers(0), offers(progressFor({ phoenix: 0, blackArm: BlackArm.joined }))]).toEqual([1, 1]);
        expect([offers('complete', 'blackArm'), offers('complete', 'phoenix')]).toEqual([0, 0]);
    });

    it('bolts the Black Arms’ door from without alone', async () => {
        const door = { objectId: 2399, x: 3185, y: 3388, level: 0, type: 0, orientation: 3 };
        const opens = async (progress: number, y: number) => {
            (walkThroughDoor as jest.Mock).mockClear();
            const player = Object.assign(playerAt(progress), { position: { x: door.x, y, level: 0 }, sendMessage: jest.fn() });
            await openBlackArmDoor({ player, object: door } as never);
            return (walkThroughDoor as jest.Mock).mock.calls.length === 1;
        };
        const [inside, outside] = [door.y, door.y - 1];
        const member = progressFor({ phoenix: 0, blackArm: BlackArm.joined });
        expect([await opens(member, outside), await opens(member, inside)]).toEqual([true, true]);
        expect([await opens(Phoenix.joined, outside), await opens(Phoenix.joined, inside)]).toEqual([false, true]);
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

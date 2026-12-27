import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { journalEntryFor } from '@engine/world/actor/player/quest';
import { Position } from '@engine/world/position';
import { atDigSpot, digOutcome, digWithSpade } from './dig';
import { MESSAGE } from './hectors-chest';
import { PIRATES_TREASURE_JOURNAL, fetchRumJournal, keyJournal } from './journal';
import { paidFor } from './luthas';
import { crateContents, rumIntoCrate } from './plantation';
import { CrateRum, Employer, Stage } from './stages';

jest.mock('@engine/world', () => ({ activeWorld: { spawnNpc: jest.fn(), findPlayer: () => undefined } }));
jest.mock('@plugins/combat/core/turn-on', () => ({ turnOn: jest.fn() }));

/** The journal's text without its line breaks. */
const unbroken = (text: string): string => text.replace(/\n/g, ' ');
/** Nor its colours. */
const plain = (text: string): string => unbroken(text).replace(/<\/?(col|str)[^>]*>/g, '');

describe("Pirate's Treasure", () => {
    it("keeps 2004scape's hunt varp for its stages, its bits for the employers and its values for the rum", () => {
        expect(Stage).toEqual({ notStarted: 0, fetchRum: 1, receivedKey: 2, readNote: 3 });
        expect(Employer).toEqual({ plantation: 1, foodStore: 2 });
        expect(CrateRum).toEqual({ none: 0, inCrate: 1, shipped: 2 });
    });

    it('says what is in the crate as 2004scape does', () => {
        expect(crateContents({ crateBananas: 0, crateRum: CrateRum.none })).toEqual(['The crate is completely empty.']);
        expect(crateContents({ crateBananas: 0, crateRum: CrateRum.inCrate })).toEqual([
            'There is some rum in here, although with no bananas to cover it.',
            'It is a little obvious.',
        ]);
        expect(crateContents({ crateBananas: 1, crateRum: CrateRum.none })).toEqual(['The crate has 1 banana inside.']);
        expect(crateContents({ crateBananas: 7, crateRum: CrateRum.inCrate })).toEqual([
            'The crate has 7 bananas inside.',
            'There is also some rum stashed in here too.',
        ]);
        expect(crateContents({ crateBananas: 10, crateRum: CrateRum.shipped })).toEqual(['The crate is full of bananas.']);
    });

    it('takes the rum into the crate only while Frank waits for it, and one bottle at a time', () => {
        expect(rumIntoCrate(Stage.notStarted, CrateRum.none)).toBe('noReason');
        expect(rumIntoCrate(Stage.receivedKey, CrateRum.none)).toBe('noReason');
        expect(rumIntoCrate('complete', CrateRum.none)).toBe('noReason');
        expect(rumIntoCrate(Stage.fetchRum, CrateRum.none)).toBe('stash');
        expect(rumIntoCrate(Stage.fetchRum, CrateRum.inCrate)).toBe('already');
        expect(rumIntoCrate(Stage.fetchRum, CrateRum.shipped)).toBe('inStore');
    });

    it("has Luthas's pay end the job, empty the crate and ship the rum in it", () => {
        const both = Employer.plantation | Employer.foodStore;
        expect(paidFor({ employed: both, crateBananas: 10, crateRum: CrateRum.inCrate, gardenerCame: false })).toEqual({
            employed: Employer.foodStore,
            crateBananas: 0,
            crateRum: CrateRum.shipped,
        });
        expect(paidFor({ employed: Employer.plantation, crateBananas: 10, crateRum: CrateRum.none, gardenerCame: false })).toEqual({
            employed: 0,
            crateBananas: 0,
            crateRum: CrateRum.none,
        });
    });

    it('digs at the statue only after the message, the gardener first and the treasure once he is gone', () => {
        expect(atDigSpot({ x: 2999, y: 3383, level: 0 })).toBe(true);
        expect(atDigSpot({ x: 3000, y: 3384, level: 0 })).toBe(true);
        expect(atDigSpot({ x: 3001, y: 3383, level: 0 })).toBe(false);
        expect(atDigSpot({ x: 2999, y: 3383, level: 1 })).toBe(false);
        expect(digOutcome(Stage.receivedKey, false, false)).toBe('flowers');
        expect(digOutcome('complete', true, false)).toBe('flowers');
        expect(digOutcome(Stage.readNote, false, false)).toBe('gardenerComes');
        expect(digOutcome(Stage.readNote, true, true)).toBe('beingAttacked');
        expect(digOutcome(Stage.readNote, true, false)).toBe('treasure');
    });

    it('has the second of two digs that come together find the gardener on his way, and no treasure', async () => {
        const quest = { progress: Stage.readNote, complete: false, metadata: {} };
        const told: string[] = [];
        const player = {
            position: new Position(2999, 3383, 0),
            getQuest: () => quest,
            setQuestProgress: jest.fn(),
            playAnimation: jest.fn(),
            playSound: jest.fn(),
            sendMessage: (line: string) => told.push(line),
            outgoingPackets: { showNpcHintIcon: jest.fn(), hideHintIcon: jest.fn() },
            delayManager: { scriptDelay: async () => undefined },
        } as unknown as Player;
        const gardener = { exists: false, say: jest.fn() } as unknown as Npc;
        let comes: (npc: Npc) => void = () => undefined;
        const spawn = activeWorld.spawnNpc as jest.Mock;
        spawn.mockReturnValue(new Promise(resolve => (comes = resolve)));
        const digs = [digWithSpade({ player } as never), digWithSpade({ player } as never)];
        comes(gardener);
        await Promise.all(digs);
        expect(spawn).toHaveBeenCalledTimes(1);
        expect(told).toEqual(["I can't dig up anything with him attacking me!"]);
        expect(player.setQuestProgress).not.toHaveBeenCalled();
    });

    it("puts the message on the scroll's fourth and fifth lines", () => {
        expect(MESSAGE.slice(3)).toEqual([
            'Visit the city of the White Knights. In the park,',
            'Saradomin points to the X which marks the spot.',
        ]);
    });

    describe("Lost City 377's journal", () => {
        const fetching = (employed: number, crateBananas: number, crateRum: number, holdsRum: boolean) =>
            plain(fetchRumJournal({ employed, crateBananas, crateRum }, holdsRum));

        it('sends the player to Karamja for rum, then to get it past the customs officers', () => {
            expect(fetching(0, 0, CrateRum.none, false)).toContain(
                'I need to go to Karamja and buy some rum. I hope it is not too expensive.',
            );
            expect(fetching(0, 0, CrateRum.none, true)).toContain(
                'This might be tricky, as the Customs Officers are searching people for it.',
            );
        });

        it('follows the rum through the plantation job', () => {
            const employed = Employer.plantation;
            expect(fetching(employed, 0, CrateRum.none, false)).toContain('Now all I need is some rum to hide in the next crate');
            expect(fetching(employed, 0, CrateRum.none, true)).toContain("I'm sure I will be able to hide my rum in the next crate");
            expect(fetching(employed, 4, CrateRum.inCrate, false)).toContain('I should fill it with bananas and speak to Luthas');
            expect(fetching(employed, 10, CrateRum.inCrate, false)).toContain(
                'I have hidden my rum in the crate and filled it with bananas.',
            );
        });

        it('strikes the plantation through once the crate is shipped, and then the shipping once Wydin hires the player', () => {
            const shipped = unbroken(fetchRumJournal({ employed: 0, crateBananas: 0, crateRum: CrateRum.shipped }, false));
            expect(shipped).toContain('<str>I have taken employment on the banana plantation');
            expect(plain(shipped)).toContain("the crate has been shipped to Wydin's store in Port Sarim.");
            expect(shipped).not.toContain("<str>I have spoken to Luthas, and the crate has been shipped to Wydin's store");
            const hired = unbroken(fetchRumJournal({ employed: Employer.foodStore, crateBananas: 0, crateRum: CrateRum.shipped }, false));
            expect(hired).toContain("<str>I have spoken to Luthas, and the crate has been shipped to Wydin's store");
            expect(plain(hired)).toContain("I have taken a job at Wydin's store.");
        });

        it('has the rum taken to Frank once found, or more smuggled when lost', () => {
            expect(fetching(Employer.foodStore, 0, CrateRum.none, true)).toContain(
                'I have the Karamja Rum. I should take it to Redbeard Frank.',
            );
            expect(fetching(Employer.foodStore, 0, CrateRum.none, false)).toContain('I will need to smuggle some more off Karamja.');
        });

        it('tells of the key, the note found or the key lost', () => {
            expect(plain(keyJournal(false, true))).toContain('I have a key that can be used to unlock the chest');
            expect(plain(keyJournal(true, false))).toContain('found a note inside. I think it will tell me where to dig.');
            expect(plain(keyJournal(false, false))).toContain('I should see if he has another.');
        });

        it('quotes the note, and strikes everything through on completion', () => {
            expect(plain(journalEntryFor(PIRATES_TREASURE_JOURNAL, Stage.readNote) as string)).toContain(
                "The note reads 'Visit the city of the White Knights. In the park, Saradomin points to the X which marks the spot.'",
            );
            const complete = journalEntryFor(PIRATES_TREASURE_JOURNAL, 'complete') as string;
            expect(
                complete
                    .split('\n\n')
                    .slice(0, -1)
                    .every(paragraph => paragraph.startsWith('<str>')),
            ).toBe(true);
            expect(complete).toContain('QUEST COMPLETE!');
        });
    });
});

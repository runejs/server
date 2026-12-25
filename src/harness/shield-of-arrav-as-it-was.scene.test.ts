import { gameId } from '@engine/config/item-keys';
import { BlackArm, Phoenix, gangsOf, setBlackArm, setPhoenix } from '@plugins/quests/shield-of-arrav/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { type Hands, handsOf } from './util/hands';

/**
 * Shield of Arrav held to research/QUESTS-SHOULD-BE-SO.md, list 15, which was made without looking at our code: the rows that no other scene
 * shows, by their numbers there. 1 to 3, 6 to 11, 14 and 16 to 19 are in shield-of-arrav.scene.test.ts.
 */
describe('Shield of Arrav, as it was', () => {
    const BY_BARAEK = { x: 3218, y: 3433 };
    const BY_STRAVEN = { x: 3247, y: 9780 };
    const BY_KATRINE = { x: 3185, y: 3386 };
    const BY_THE_CUPBOARD = { x: 3188, y: 3386, level: 1 };
    const CUPBOARD = { x: 3189, y: 3385 };
    const BY_THE_CHEST = { x: 3235, y: 9762 };
    const CHEST = { x: 3235, y: 9761 };
    const IN_THE_WEAPON_STORE = { x: 3245, y: 3383, level: 1 };
    const FROM_BARAEK = 'I know who you are!';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let i: Hands;

    /** Searches the gang's chest or cupboard, standing open. */
    const searches = async (name: string, where: { x: number; y: number }): Promise<string> => {
        await i.at(name, where, 'Search');
        return i.hearOut([], 40);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1515, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: BY_BARAEK,
            skills: { attack: 40, strength: 40, defence: 40, hitpoints: 99 },
            settings: { autoRetaliateEnabled: false },
            inventory: [{ itemId: gameId('rs:coins'), amount: 19 }],
        });
        ({ player, time } = await scene.begin());
        i = handsOf(scene, player, time);
        setPhoenix(i.self(), Phoenix.spokenReldo);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('4: Baraek says nothing of the hideout to one who has not got 20 coins', async () => {
        const said = await i.talkTo('Baraek', ['Can you tell me where I can find the Phoenix Gang?', 'Okay. Have 20 gold coins.']);
        expect(said).toContain("I don't have 20 coins.");
        expect(said).not.toContain('VTAM');
        expect(await i.has('rs:coins')).toBe(19);
        expect(gangsOf(i.self()).phoenix).toBe(Phoenix.spokenReldo);
    }, 180_000);

    it('5: at Straven nobody can name the Phoenix Gang who has not asked Baraek, and then they can', async () => {
        await i.put(BY_STRAVEN);
        expect(await i.talkTo('Straven', ['Why not?'])).not.toContain(FROM_BARAEK);
        setPhoenix(i.self(), Phoenix.spokenBaraek);
        expect(await i.talkTo('Straven', ['Why not?'])).toContain(FROM_BARAEK);
    }, 180_000);

    it('12: the weaponsmaster, of level 23, sets on one who takes a crossbow', async () => {
        await i.put(IN_THE_WEAPON_STORE);
        expect((await i.menuOf('Weaponsmaster')).join()).toContain('level-23');
        const crossbow = (await player.look(10)).groundItems.find(({ id }) => id === gameId('rs:phoenix_crossbow'))!;
        await clickInView(player, time, crossbow.ref, 'Take');
        expect(await i.hearOut([], 40)).toContain('Stop! thief!');
        i.struck.splice(0);
        for (let tick = 0; tick < 40 && i.struck.length === 0; tick++) {
            await time.advance(1);
        }
        expect(i.struck).not.toEqual([]);
        expect(await i.has('rs:phoenix_crossbow')).toBe(0);
    }, 180_000);

    it('13: Katrine asks not where two phoenix crossbows are from', async () => {
        setPhoenix(i.self(), Phoenix.notStarted);
        setBlackArm(i.self(), BlackArm.spokenKatrine);
        await i.put(BY_KATRINE);
        await i.give('rs:phoenix_crossbow', 2);
        expect(await i.talkTo('Katrine')).toContain('You give the crossbows to Katrine.');
        expect([await i.has('rs:phoenix_crossbow'), gangsOf(i.self()).blackArm]).toEqual([0, BlackArm.joined]);
    }, 180_000);

    it('15: the cupboard of the one gang and the chest of the other have another half for a member who gave theirs away', async () => {
        const gives = async (name: string, where: { x: number; y: number }, half: string): Promise<void> => {
            await i.at(name, where, 'Open', 6);
            for (let halves = 0; halves < 2; halves++) {
                expect(await searches(name, where)).toContain('You find half a shield, which you take.');
                expect(await i.has(half)).toBe(1);
                // While they have it there is none
                expect(await searches(name, where)).not.toContain('You find half a shield');
                i.self().removeFirstItem(half);
            }
        };
        await i.put(BY_THE_CUPBOARD);
        await gives('Cupboard', CUPBOARD, 'rs:broken_shield:765');
        setBlackArm(i.self(), BlackArm.notStarted);
        setPhoenix(i.self(), Phoenix.joined);
        await i.put(BY_THE_CHEST);
        await gives('Chest', CHEST, 'rs:broken_shield');
    }, 240_000);
});

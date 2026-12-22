import { findItem } from '@engine/config/config-handler';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Into a temple and out again, as OSRS recordings show it: a talisman held to the ruins (recording 90: the player
 * stoops, 827, with sound 200 and two lines, and is inside two ticks later), the exit portal (recording 1549: "You
 * step through the portal...", sound 200, out on the same tick), and the ruins' Enter for a player wearing the
 * tiara (recording 1858: the force line and sound 200, in on the same tick, no stoop). Arrival and exit tiles are
 * Lost City 377's, which those recordings agree with. The ruins offer Enter by a bit of varp 491 per temple (the
 * 435's ruins multilocs, varbits 607-619): the law tiara sets bit 7 and the chaos tiara bit 9.
 */
const id = (key: string): number => findItem(key)!.gameId;
const OUTSIDE_AIR = { x: 2983, y: 3288 };
const AIR_TEMPLE = { x: 2841, y: 4830 };

const ofType = (observations: Observation[], type: string) => observations.filter(o => o.type === type);
const said = (observations: Observation[]) => ofType(observations, 'message.ReceiveChatboxMessage').map(o => String(o.message));

describe('the air ruins and its temple', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => ({ x: self().position.x, y: self().position.y });

    beforeAll(async () => {
        scene = await Scene.create({ seed: 37 });
        scene.placePlayer({
            at: OUTSIDE_AIR,
            inventory: [id('rs:air_talisman'), id('rs:air_tiara'), id('rs:law_tiara'), id('rs:chaos_tiara')],
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const ruins = async () => (await player.look(8)).entities.find(e => e.type === 'object' && e.name === 'Mysterious ruins')!;

    it('takes a player in two ticks after the talisman is held to the ruins, with the stoop, the sound and both lines', async () => {
        const target = await ruins();
        await player.click('item:0', 'Use');
        await player.click(target.ref);
        const perTick: Observation[][] = [];
        const where: { x: number; y: number }[] = [];
        for (let tick = 0; tick < 10 && at().x !== AIR_TEMPLE.x; tick++) {
            perTick.push((await time.advance(1)).observations);
            where.push(at());
        }
        const held = perTick.findIndex(o => ofType(o, 'self.animation').some(a => a.id === 827));
        expect(held).toBeGreaterThanOrEqual(0);
        expect(ofType(perTick[held], 'message.PlaySound')).toContainEqual(expect.objectContaining({ soundId: 200, volume: 1 }));
        expect(said(perTick[held])).toEqual(
            expect.arrayContaining([
                'You hold the Air Talisman towards the mysterious ruins.',
                'You feel a powerful force take hold of you...',
            ]),
        );
        expect(where[held + 1]).not.toEqual(AIR_TEMPLE);
        expect(where[held + 2]).toEqual(AIR_TEMPLE);
    });

    it('lets a player out through the portal on the same tick, beside the ruins', async () => {
        await time.advance(2);
        const portal = (await player.look(12)).entities.find(e => e.type === 'object' && e.name === 'Portal')!;
        await player.click(portal.ref);
        let seen: Observation[] = [];
        for (let tick = 0; tick < 12 && at().x !== OUTSIDE_AIR.x; tick++) {
            seen = (await time.advance(1)).observations;
        }
        expect(at()).toEqual(OUTSIDE_AIR);
        expect(said(seen)).toContain('You step through the portal...');
        expect(ofType(seen, 'message.PlaySound')).toContainEqual(expect.objectContaining({ soundId: 200, volume: 1 }));
    });

    it('offers Enter to a player wearing the air tiara, and takes them in on the same tick without the stoop', async () => {
        await player.click('item:1', 'Wear');
        await time.advance(2);
        expect((await player.varp(491)).value).toBe(1);
        const target = await ruins();
        expect((await player.menuFor(target.ref)).options).toContain('Enter');
        await player.click(target.ref, 'Enter');
        let seen: Observation[] = [];
        for (let tick = 0; tick < 10 && at().x !== AIR_TEMPLE.x; tick++) {
            seen = (await time.advance(1)).observations;
        }
        expect(at()).toEqual(AIR_TEMPLE);
        expect(said(seen)).toContain('You feel a powerful force take hold of you...');
        expect(ofType(seen, 'message.PlaySound')).toContainEqual(expect.objectContaining({ soundId: 200, volume: 1 }));
        expect(ofType(seen, 'self.animation').map(a => a.id)).not.toContain(827);
    });

    it("lights the law ruins' bit for the law tiara and the chaos ruins' for the chaos tiara", async () => {
        const slotOf = (key: string) => self().inventory.items.findIndex(item => item?.itemId === id(key));
        await player.click(`item:${slotOf('rs:law_tiara')}`, 'Wear');
        await time.advance(2);
        expect((await player.varp(491)).value).toBe(1 << 7);
        await player.click(`item:${slotOf('rs:chaos_tiara')}`, 'Wear');
        await time.advance(2);
        expect((await player.varp(491)).value).toBe(1 << 9);
    });
});

describe('a player who logs in wearing a tiara', () => {
    let scene: Scene;
    let player: PlayerChannel;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 38 });
        scene.placePlayer({ at: OUTSIDE_AIR, equipment: { head: id('rs:air_tiara') } });
        let time: Lockstep;
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is offered Enter on its ruins', async () => {
        expect((await player.varp(491)).value).toBe(1);
        const ruins = (await player.look(8)).entities.find(e => e.type === 'object' && e.name === 'Mysterious ruins')!;
        expect((await player.menuFor(ruins.ref)).options).toContain('Enter');
    });
});

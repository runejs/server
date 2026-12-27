import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Into the Abyss by the Mage of Zamorak in the Wilderness north of Edgeville (OSRS wiki: Mage of Zamorak, 3107 3555). He
 * offers Teleport only once Enter the Abyss is done, and gives it to a player he has warned. OSRS recordings 1636 and 1693 have the
 * teleport tick by tick: he casts, two ticks later it takes hold of the player, and three after that they are gone. The
 * player lands by the blockage of one of twelve layouts, with no prayer left, skulled for ten minutes (RuneScape wiki, August 2007), and
 * finds the same layout after logging out and in.
 */
const MINIQUEST = 'rs:enter_the_abyss';
/** South of him is a pond, which nobody stands in or steps out of. */
const NORTH_OF_HIM = { x: 3107, y: 3557 };
const layoutIn = (varp: number): number => (varp >> 18) & 0xfff;

describe('the Mage of Zamorak in the Wilderness', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 67 });
        // The Abyss's creatures set on whoever arrives: the player has to live through the visits
        scene.placePlayer({ at: NORTH_OF_HIM, skills: { prayer: 60, hitpoints: 99, defence: 99 } });
        // The scenes leave the world's imported spawns out, his among them
        await scene.spawnNpc('rs:unnamed_2257', { x: 3107, y: 3555 }, 'SOUTH', { respawn: false });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const mage = async () => (await player.look(12)).entities.find(e => e.type === 'npc' && e.name === 'Mage of Zamorak')!;

    it('offers no Teleport before the miniquest is done', async () => {
        expect((await mage()).options).not.toContain('Teleport');
    });

    it('sends the player in: before the blockage, prayer gone, skulled for ten minutes', async () => {
        self().setQuestProgress(MINIQUEST, 'complete');
        self().getQuest(MINIQUEST).metadata.warned = true;
        await time.advance(1);
        const him = await mage();
        expect(him.options).toContain('Teleport');
        await player.click(him.ref, 'Teleport');
        const ticks: Observation[][] = [];
        for (let tick = 0; tick < 20 && self().position.y < 4800; tick++) {
            ticks.push((await time.advance(1)).observations);
        }
        expect(self().position.y).toBeGreaterThan(4800);
        const casts = ticks.findIndex(seen => seen.some(o => o.type === 'npc.chat' && o.text === 'Veniens! Sallakar! Rinnesset!'));
        expect(casts).toBeGreaterThanOrEqual(0);
        expect(ticks[casts]).toContainEqual(expect.objectContaining({ type: 'npc.animation', animation: 1818 }));
        expect(ticks[casts]).toContainEqual(expect.objectContaining({ type: 'message.PlaySound', soundId: 199, volume: 1 }));
        expect(ticks[casts + 2]).toContainEqual(expect.objectContaining({ type: 'self.animation', id: 1816 }));
        expect(ticks[casts + 2]).toContainEqual(expect.objectContaining({ type: 'self.graphic', id: 342, height: 92 }));
        expect(ticks[casts + 2]).toContainEqual(expect.objectContaining({ type: 'message.PlaySound', soundId: 200, volume: 1 }));
        // In the Abyss on the tick the loop ended: five after the cast
        expect(ticks.length - 1).toBe(casts + 5);
        expect(self().skills.prayer.level).toBe(0);
        expect(self().savedMetadata.skullTicks).toBeGreaterThan(990);
        expect(self().savedMetadata.skullTicks).toBeLessThanOrEqual(1000);

        await time.advance(2);
        const nearby = (await player.look(7)).entities;
        expect(nearby.map(e => e.name)).toContain('Blockage');
        expect(layoutIn((await player.varp(491)).value)).toBe(self().savedMetadata.abyssLayout);
        // The skull hangs over them (the client's skull icon 0)
        expect(self().skullIcon).toBe(0);
    });

    it('does not cut a longer skull short', async () => {
        self().savedMetadata.skullTicks = 1900;
        self().teleport(new Position(NORTH_OF_HIM.x, NORTH_OF_HIM.y, 0));
        await time.advance(3);
        await player.click((await mage()).ref, 'Teleport');
        for (let tick = 0; tick < 20 && self().position.y < 4800; tick++) {
            await time.advance(1);
        }
        expect(self().position.y).toBeGreaterThan(4800);
        expect(self().savedMetadata.skullTicks).toBeGreaterThan(1800);
    });

    it('shows the same layout after logging out and in', async () => {
        await time.advance(4);
        const layout = self().savedMetadata.abyssLayout;
        expect(self().position.y).toBeGreaterThan(4800);
        await scene.relog(time);
        await time.advance(3);
        expect(self().position.y).toBeGreaterThan(4800);
        expect(self().savedMetadata.abyssLayout).toBe(layout);
        expect(layoutIn((await player.varp(491)).value)).toBe(layout);
    });
});

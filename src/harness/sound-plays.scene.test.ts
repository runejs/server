import { findItem } from '@engine/config/config-handler';
import { soundIds } from '@engine/world/config/sound-ids';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * The byte after a sound's id is how many times the 435 client plays it back to back (SoundSystem loops it that less
 * one), not a volume. A dragon's breath went out as 10 and rattled like a gatling gun; a dropped item as 5. Each now
 * arrives as the client reads it: once.
 */
const AT = { x: 3222, y: 3218 };
const FAR_BREATH = 162;
const DROP = soundIds.dropItem;

const sounds = (observations: Observation[], id: number): Observation[] =>
    observations.filter(o => o.type === 'message.PlaySound' && Number(o.soundId) === id);

describe('sounds the client plays once', () => {
    it("an iron dragon's breath from afar", async () => {
        const scene = await Scene.create({ seed: 197 });
        try {
            scene.placePlayer({ at: AT, skills: { defence: 99, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
            await scene.spawnNpc('rs:iron_dragon', { x: AT.x + 3, y: AT.y }, 'WEST', { respawn: false });
            const { time } = await scene.begin();
            scene.world.findPlayer(scene.username)!.skills.setLevel('hitpoints', 2000);
            const breaths = sounds(
                (await time.until({ observation: 'message.PlaySound', where: { soundId: FAR_BREATH }, maxTicks: 30 })).observations,
                FAR_BREATH,
            );
            expect(breaths.length).toBeGreaterThan(0);
            expect(breaths.map(o => Number(o.volume))).toEqual(breaths.map(() => 1));
        } finally {
            await scene.destroy();
        }
    }, 240_000);

    it('an item dropped', async () => {
        const scene = await Scene.create({ seed: 197 });
        try {
            scene.placePlayer({ at: AT, inventory: [{ itemId: findItem('rs:bones')!.gameId, amount: 1 }] });
            const { player, time } = await scene.begin();
            await player.openTab(3);
            await player.click('item:0', 'Drop');
            const dropped = sounds((await time.advance(3)).observations, DROP);
            expect(dropped).toHaveLength(1);
            expect(Number(dropped[0].volume)).toBe(1);
        } finally {
            await scene.destroy();
        }
    }, 240_000);
});

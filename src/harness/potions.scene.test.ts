import { STAT_BOOST_DECAY_TICKS } from '@plugins/combat/core/regeneration';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Potions drunk through the client: each dose changes the stats as 2004scape's consume table says, leaves the
 * next dose (or a vial) in its slot, says its line and then the doses left, and a boost wears off a point at a
 * time on the boost timer.
 */
const PLAYER = { x: 3222, y: 3218 };
const SUPER_ATTACK_4 = 2436;
const SUPER_ATTACK_3 = 145;
const PRAYER_POTION_1 = 143;
const VIAL = 229;
const LEVEL = 70;
const DRINK = 829;

const messages = (observations: Observation[]): string[] =>
    observations
        .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
        .map(observation => String(observation.message));

describe('a dose of super attack', () => {
    let scene: Scene;
    let time: Lockstep;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 111 });
        scene.placePlayer({ at: PLAYER, skills: { attack: LEVEL }, inventory: [SUPER_ATTACK_4] });
        let player: PlayerChannel;
        ({ player, time } = await scene.begin());
        await player.click('item:0', 'Drink');
        seen = (await time.advance(3)).observations;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('raises Attack by 5 + 15% of the base', () => {
        expect(scene.truth().player.skills.attack.level).toBe(LEVEL + 5 + Math.floor((LEVEL * 15) / 100));
    });

    it('leaves three doses, says so, and plays the drinking animation', () => {
        expect(scene.truth().player.inventory).toEqual([{ slot: 0, itemId: SUPER_ATTACK_3, amount: 1 }]);
        expect(messages(seen)).toEqual(
            expect.arrayContaining(['You drink some of your super attack potion.', 'You have 3 doses of potion left.']),
        );
        expect(seen.some(observation => observation.type === 'self.animation' && observation.id === DRINK)).toBe(true);
    });

    it('wears off a point on the boost timer', async () => {
        const boosted = scene.truth().player.skills.attack.level;
        await time.advance(STAT_BOOST_DECAY_TICKS + 1);
        expect(scene.truth().player.skills.attack.level).toBe(boosted - 1);
    });
});

describe('the last dose of a prayer potion', () => {
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 112 });
        scene.placePlayer({ at: PLAYER, skills: { prayer: 40 }, inventory: [PRAYER_POTION_1] });
        const { player, time } = await scene.begin();
        scene.world.findPlayer('harness')!.skills.setLevel('prayer', 5);
        await player.click('item:0', 'Drink');
        seen = (await time.advance(3)).observations;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('restores 7 + 25% of the base, leaves a vial, and says the potion is finished', () => {
        expect(scene.truth().player.skills.prayer.level).toBe(5 + 7 + 10);
        expect(scene.truth().player.inventory).toEqual([{ slot: 0, itemId: VIAL, amount: 1 }]);
        expect(messages(seen)).toContain('You have finished your potion.');
    });
});

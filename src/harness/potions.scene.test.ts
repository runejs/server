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

/**
 * A boost lasts through experience: hitting something for Attack experience used to tell the client the level the
 * experience alone gives, so the boost vanished from the skills tab at the first hit.
 */
describe('a boost while fighting', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 23 });
        scene.placePlayer({ at: PLAYER, skills: { attack: LEVEL, strength: LEVEL, hitpoints: 60 }, inventory: [SUPER_ATTACK_4] });
        const goblin = await scene.spawnNpc('rs:goblin', { x: PLAYER.x + 2, y: PLAYER.y });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        await player.click('item:0', 'Drink');
        await time.advance(3);
        await player.click(`npc:${goblin.worldIndex}`, 'Attack');
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('keeps Attack boosted on the server and in the client after Attack experience comes in', async () => {
        const boosted = LEVEL + 5 + Math.floor((LEVEL * 15) / 100);
        const exp = scene.truth().player.skills.attack.exp;
        for (let tick = 0; tick < 40 && scene.truth().player.skills.attack.exp === exp; tick++) {
            await time.advance(1);
        }
        expect(scene.truth().player.skills.attack.exp).toBeGreaterThan(exp);
        await time.advance(1);
        expect(scene.truth().player.skills.attack.level).toBe(boosted);
        expect((await player.look()).skills.attack).toMatchObject({ level: boosted, baseLevel: LEVEL });
    });
});

describe('a dose of energy potion', () => {
    const ENERGY_POTION_4 = 3008;
    const ENERGY_POTION_3 = 3010;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 25 });
        scene.placePlayer({ at: PLAYER, runEnergy: 50, inventory: [ENERGY_POTION_4] });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        await player.click('item:0', 'Drink');
        await time.advance(2);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('gives back a tenth of full run energy and leaves three doses', () => {
        expect(scene.truth().player.runEnergy).toBe(60);
        expect(scene.world.findPlayer(scene.username)!.inventory.items[0]?.itemId).toBe(ENERGY_POTION_3);
    });
});

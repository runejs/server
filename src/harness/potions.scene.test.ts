import { drainCurrentStat } from '@plugins/combat/core/effects';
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
        seen = (await time.advance(4)).observations;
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

    it('says how many are left two ticks after the drink', () => {
        const tickOf = (line: string) => seen.find(observation => observation.message === line)!.tick;
        expect(tickOf('You have 3 doses of potion left.') - tickOf('You drink some of your super attack potion.')).toBe(2);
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
        seen = (await time.advance(4)).observations;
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

describe('the potions for the other skills', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const ids = () => self().inventory.items.flatMap(item => (item ? [item.itemId] : []));
    const said = async () => (await player.look(0)).chat.map(line => line.text);
    const give = async (...items: number[]) => {
        self().inventory.clear();
        items.forEach(item => self().giveItem(item));
        await player.openTab(3);
        await time.advance(1);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 26 });
        scene.placePlayer({ at: PLAYER, runEnergy: 50, skills: { fishing: 50, agility: 50, mining: 50, herblore: 50 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ['fishing', 151, 153, 'You drink some of your fishing potion.'],
        ['agility', 3034, 3036, 'You drink some of your agility potion.'],
    ] as const)('raises %s by three', async (skill, potion, left, line) => {
        await give(potion);
        await player.click('item:0', 'Drink');
        await time.advance(2);
        expect(self().skills.getLevel(skill)).toBe(53);
        expect(ids()).toEqual([left]);
        expect(await said()).toContain(line);
    });

    it('gives back a fifth of full run energy with a super energy', async () => {
        await give(3018);
        const before = self().runEnergy;
        await player.click('item:0', 'Drink');
        await time.advance(2);
        expect(self().runEnergy - before).toBeGreaterThanOrEqual(2000);
        expect(ids()).toEqual([3020]);
        expect(await said()).toContain('You drink some of your super energy potion.');
    });

    it('combines and empties them like the rest', async () => {
        await give(153, 155);
        await player.click('item:1', 'Use');
        await time.advance(1);
        await player.click('item:0', (await player.menuFor('item:0')).menu.find(each => each.option.startsWith('Use'))!.option);
        await time.advance(2);
        expect(ids().sort()).toEqual([151, 229]);
        await player.click(`item:${self().inventory.findIndex(151)}`, 'Empty');
        await time.advance(2);
        expect(ids()).toEqual([229, 229]);
    });

    it('restores the skills that are not for fighting with a super restore', async () => {
        const drained = ['mining', 'herblore', 'slayer', 'farming', 'construction'] as const;
        for (const skill of drained) {
            // What a potion restores towards goes by the experience
            self().skills.setExp(skill, self().skills.getExpForLevel(50));
            self().skills.setLevel(skill, 50);
            drainCurrentStat(self(), skill, 30, 0);
        }
        await give(3026);
        await player.click('item:0', 'Drink');
        await time.advance(2);
        // 8 and a quarter of 50
        expect(drained.map(skill => self().skills.getLevel(skill))).toEqual(drained.map(() => 40));
    });
});

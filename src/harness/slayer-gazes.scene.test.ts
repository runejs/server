import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { turnOn } from '@plugins/combat/core/turn-on';
import { activatePrayer, prayerByKey } from '@plugins/combat/prayer/prayers';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * A banshee, cockatrice and basilisk at a player with and without what protects them (slayer.plugin.ts, after LC 377
 * skill_slayer (#148)). Without it the NPC stays off and gazes from up to 5 tiles: the banshee hits 6 and the cockatrice
 * 11 (the OSRS wiki), the basilisk 13% of base Hitpoints (50 here: 6), none under Protect from Melee, and a
 * share of their current levels drained whatever they pray (of 99: 20% leaves 80, 40% 60, 60% 40; 10% 90, 20% 80, 30%
 * 70). With it the NPC closes in and strikes as any other, at most 2 or 5, and drains nothing. The players don't fight
 * back, so the NPC alone decides where it stands.
 */
const AT = { x: 3222, y: 3218 };
// Base Hitpoints 50, so a fixed hit and a share of base Hitpoints differ
const SKILLS = { attack: 99, strength: 99, defence: 99, ranged: 99, magic: 99, prayer: 99, agility: 99, hitpoints: 50, slayer: 99 };

interface Case {
    name: string;
    key: string;
    attack: number;
    item: { slot: 'head' | 'off_hand'; key: string };
    // Without the item: the hit, and Attack, Defence and Agility after one gaze
    hit: number;
    // The gaze's sound, by Jagex's name
    sound: number;
    after: { attack: number; defence: number; agility: number };
    maxHit: number;
}
const CASES: Case[] = [
    {
        name: 'a banshee',
        sound: 284,
        key: 'rs:banshee',
        attack: 1523,
        item: { slot: 'head', key: 'rs:ear_muffs' },
        hit: 6,
        after: { attack: 80, defence: 90, agility: 99 },
        maxHit: 2,
    },
    {
        name: 'a cockatrice',
        sound: 363,
        key: 'rs:cockatrice',
        attack: 1562,
        item: { slot: 'off_hand', key: 'rs:mirror_shield' },
        hit: 11,
        after: { attack: 60, defence: 80, agility: 80 },
        maxHit: 5,
    },
    {
        name: 'a basilisk',
        sound: 288,
        key: 'rs:basilisk',
        attack: 1546,
        item: { slot: 'off_hand', key: 'rs:mirror_shield' },
        hit: 6,
        after: { attack: 40, defence: 70, agility: 70 },
        maxHit: 5,
    },
];

const fight = async (c: Case, options: { protectedBy: boolean; prayer?: boolean; turns: number }) => {
    const scene = await Scene.create({ seed: 277 });
    const item = findItem(c.item.key)!.gameId;
    scene.placePlayer({
        at: AT,
        skills: SKILLS,
        equipment: options.protectedBy ? { [c.item.slot]: { itemId: item, amount: 1 } } : {},
        settings: { autoRetaliateEnabled: false },
    });
    const npc = await scene.spawnNpc(c.key, { x: AT.x + 4, y: AT.y }, 'WEST', { respawn: false });
    const { time } = await scene.begin();
    const me = scene.world.findPlayer(scene.username)!;
    if (options.prayer) {
        activatePrayer(me, prayerByKey('protect_from_melee')!);
    }
    // Hitpoints kept high enough that no hit in the turns watched ends it
    me.skills.setLevel('hitpoints', 2000);
    turnOn(npc as Npc, me);
    const seen: Observation[] = [];
    const distances: number[] = [];
    for (let turn = 0; turn < options.turns; turn++) {
        const step = await time.until({ observation: 'npc.animation', where: { animation: c.attack }, maxTicks: 20 });
        const truth = scene.truth();
        const at = truth.npcs.find(n => n.key === c.key)!.position;
        distances.push(Math.max(Math.abs(at.x - truth.player.position.x), Math.abs(at.y - truth.player.position.y)));
        seen.push(...step.observations, ...(await time.advance(1)).observations);
        if (turn === 0) {
            const { skills } = scene.truth().player;
            seen.push({
                tick: -1,
                type: 'levels',
                attack: skills.attack.level,
                defence: skills.defence.level,
                agility: skills.agility.level,
            });
        }
    }
    await scene.destroy();
    return { seen, distances };
};

describe.each(CASES)('$name', c => {
    describe('at a player without what protects them', () => {
        let seen: Observation[];
        let distances: number[];

        beforeAll(async () => {
            ({ seen, distances } = await fight(c, { protectedBy: false, turns: 1 }));
        }, 240_000);

        it('gazes from where it stands, never closing in', () => {
            expect(distances[0]).toBeGreaterThan(1);
        });

        it('hits for its own damage with its own sound, and drains their current levels', () => {
            expect(seen.filter(o => o.type === 'self.hit').map(o => Number(o.damage))).toEqual([c.hit]);
            expect(seen.some(o => /PlaySound/.test(o.type) && Number(o.soundId) === c.sound)).toBe(true);
            const levels = seen.find(o => o.type === 'levels')!;
            expect({ attack: levels.attack, defence: levels.defence, agility: levels.agility }).toEqual(c.after);
        });
    });

    describe('at a player with it', () => {
        let seen: Observation[];
        let distances: number[];

        beforeAll(async () => {
            ({ seen, distances } = await fight(c, { protectedBy: true, turns: 3 }));
        }, 240_000);

        it('closes in and strikes as any other, draining nothing', () => {
            expect(distances.every(d => d === 1)).toBe(true);
            expect(Math.max(...seen.filter(o => o.type === 'self.hit').map(o => Number(o.damage)))).toBeLessThanOrEqual(c.maxHit);
            const levels = seen.find(o => o.type === 'levels')!;
            expect({ attack: levels.attack, defence: levels.defence, agility: levels.agility }).toEqual({
                attack: 99,
                defence: 99,
                agility: 99,
            });
        });
    });
});

describe('a basilisk at a player without a mirror shield, praying against melee', () => {
    let seen: Observation[];

    beforeAll(async () => {
        ({ seen } = await fight(CASES[2], { protectedBy: false, prayer: true, turns: 1 }));
    }, 240_000);

    it('hits nothing, and drains as ever', () => {
        expect(seen.filter(o => o.type === 'self.hit').map(o => Number(o.damage))).toEqual([0]);
        expect(seen.find(o => o.type === 'levels')!.attack).toBe(40);
    });
});

/**
 * A cockatrice turns on a player who sets out to attack it without a mirror shield before they have reached it (the OSRS
 * wiki: from within 10 tiles); one with the shield walks up to it unmolested.
 */
describe.each([
    ['without a mirror shield', false],
    ['with one', true],
])('walking up to attack a cockatrice %s', (_name, shield) => {
    let scene: Scene;
    let turned: string | null;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 283 });
        scene.placePlayer({
            at: AT,
            skills: SKILLS,
            equipment: shield ? { off_hand: { itemId: findItem('rs:mirror_shield')!.gameId, amount: 1 } } : {},
        });
        // North of the player, where the client's view reaches farthest
        await scene.spawnNpc('rs:cockatrice', { x: AT.x, y: AT.y + 6 }, 'SOUTH', { respawn: false });
        const { player, time } = await scene.begin();
        const target = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.name === 'Cockatrice')!;
        await player.click(target.ref, 'Attack');
        await time.advance(2);
        turned = scene.truth().npcs.find(n => n.key === 'rs:cockatrice')!.target;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(shield ? 'does not trouble it' : 'has it turn on them', () => {
        expect(turned).toBe(shield ? null : scene.username);
    });
});

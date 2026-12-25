import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { setStat } from '@plugins/combat/core/effects';
import { queueHit } from '@plugins/combat/core/hits';
import { resolveSwing } from '@plugins/combat/core/rolls';
import { spellByKey, spellMaxHit } from '@plugins/combat/core/spells';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import { Scene } from './scene';
import type { Lockstep } from './time';

const AT = { x: 3222, y: 3218 };
const ALL = { attack: 99, strength: 99, defence: 99, ranged: 99, magic: 99, prayer: 99, hitpoints: 99 };
const id = (key: string): number => findItem(key)!.gameId;

/**
 * A shadow spider halves its foe's prayer once as they come to blows: with its first bite, or in the tick it is first struck
 * (shadow-spider.plugin.ts).
 */
describe.each([
    ['one that sets upon a player', false],
    ['one that a player strikes first', true],
])('a shadow spider, %s', (_name, struckFirst) => {
    const BITE = 143;
    let scene: Scene;
    let time: Lockstep;
    let spider: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const drains = (seen: Observation[]): Observation[] => seen.filter(o => String(o.message) === 'The spider drains your prayer...');

    beforeAll(async () => {
        scene = await Scene.create({ seed: 58 });
        scene.placePlayer({ at: AT, skills: ALL, settings: { autoRetaliateEnabled: false } });
        scene.removeNpcsInView(AT);
        spider = (await scene.spawnNpc('rs:shadow_spider', { x: AT.x + 4, y: AT.y }, 'WEST', { respawn: false })) as Npc;
        ({ time } = await scene.begin());
        self().skills.setLevel('hitpoints', 2000);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('takes half the prayer points once, with its line and sound', async () => {
        await time.advance(3);
        expect(self().skills.prayer.level).toBe(99);
        if (struckFirst) {
            queueHit(spider, { source: self(), damage: 1, kind: 'hit', combatType: 'ranged', delay: 0 });
        } else {
            turnOn(spider, self());
        }
        const until = { observation: 'npc.animation', where: { animation: BITE }, maxTicks: 20 };
        const seen: Observation[] = [];
        if (struckFirst) {
            // Before it has come up to them
            seen.push(...(await time.advance(1)).observations);
            expect([drains(seen).length, self().skills.prayer.level]).toEqual([1, 50]);
        }
        seen.push(...(await time.until(until)).observations);
        expect([drains(seen).length, self().skills.prayer.level]).toEqual([1, 50]);
        expect(seen.filter(o => o.type === 'message.PlaySound' && Number(o.soundId) === 2672)).toHaveLength(1);
        // It bites on and takes no more
        for (let bite = 0; bite < 3; bite++) {
            await time.advance(1);
            seen.push(...(await time.until(until)).observations);
        }
        expect([drains(seen).length, self().skills.prayer.level]).toEqual([1, 50]);
    }, 120_000);

    it('takes half of what is left when it comes to blows anew, after it has not bitten for a while', async () => {
        const me = self();
        me.teleport(me.position.clone().move(AT.x + 30, AT.y));
        await time.advance(14);
        expect(combatStateOf(spider).target).toBeNull();
        setStat(me, 'prayer', 41);
        const { x, y, level } = spider.position;
        me.teleport(me.position.clone().move(x - 3, y, level));
        await time.advance(1);
        turnOn(spider, me);
        const { observations } = await time.until({ observation: 'npc.animation', where: { animation: BITE }, maxTicks: 20 });
        // Of an odd number the player keeps the odd one
        expect([drains(observations).length, me.skills.prayer.level]).toEqual([1, 21]);
    }, 120_000);
});

describe('the Salve amulet and the chaos gauntlets', () => {
    let scene: Scene;
    const foes = new Map<string, Npc>();
    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 4081 });
        scene.placePlayer({ at: AT, skills: ALL, equipment: { neck: id('rs:salve_amulet'), hands: id('rs:chaos_gauntlets') } });
        for (const [place, foe] of ['rs:skeleton', 'rs:zombie', 'rs:goblin'].entries()) {
            foes.set(foe, (await scene.spawnNpc(foe, { x: AT.x + 4, y: AT.y + place }, 'WEST', { respawn: false })) as Npc);
        }
        await scene.begin();
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    /** The most of many blows that cannot miss, of a swing that would hit up to 20. */
    const hardest = async (foe: string, combatType: 'melee' | 'ranged' | 'magic'): Promise<number> => {
        const swing = { attackRoll: 1, maxHit: 20, attackType: 'slash' as const, stance: 'aggressive' as const };
        const hits: number[] = [];
        for (let blow = 0; blow < 500; blow++) {
            hits.push((await resolveSwing(self(), foes.get(foe)!, swing, combatType, 0, { guaranteed: true })).damage);
        }
        return Math.max(...hits);
    };

    it('make a blow at the undead 15 in the hundred harder, and no other blow, shot or spell', async () => {
        expect(await hardest('rs:skeleton', 'melee')).toBe(23);
        expect(await hardest('rs:zombie', 'melee')).toBe(23);
        expect(await hardest('rs:goblin', 'melee')).toBe(20);
        expect(await hardest('rs:skeleton', 'ranged')).toBe(20);
        expect(await hardest('rs:skeleton', 'magic')).toBe(20);
        self().unequipItem('neck');
        expect(await hardest('rs:skeleton', 'melee')).toBe(20);
    }, 120_000);

    it('take the four bolt spells 3 higher, and no other', () => {
        const most = () =>
            ['wind_bolt', 'water_bolt', 'earth_bolt', 'fire_bolt', 'fire_strike', 'wind_blast'].map(key =>
                spellMaxHit(self(), spellByKey(`rs:${key}`)!),
            );
        expect(most()).toEqual([12, 13, 14, 15, 8, 13]);
        self().unequipItem('hands');
        expect(most()).toEqual([9, 10, 11, 12, 8, 13]);
    });
});

/** Whoever lies asleep in the Haunted Mine, its cranes, its key and its carts, none of which takes a step (rsprox 1768 and 1846). */
describe.each([
    ['where the corpses lie', { x: 2769, y: 4514 }, 'rs:corpse', 3],
    ['where the pickaxes lie', { x: 2722, y: 4441 }, 'rs:iron_pickaxe', 6],
    ['where the ghost waits', { x: 2788, y: 4453 }, 'rs:loading_crane', 4],
])('the Haunted Mine, %s', (_name, at, key, count) => {
    let scene: Scene;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1537, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at, skills: ALL });
        ({ time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is still', async () => {
        const STILL = ['rs:corpse', 'rs:iron_pickaxe', 'rs:loading_crane', 'rs:innocent_looking_key', 'rs:mine_cart:1544'];
        const asleep = scene.world.npcList.filter(
            npc => npc && STILL.includes(npc.key) && Math.abs(npc.position.x - at.x) <= 14 && Math.abs(npc.position.y - at.y) <= 14,
        );
        expect(asleep.filter(npc => npc.key === key).length).toBeGreaterThanOrEqual(count);
        const places = () => asleep.map(({ position }) => `${position.x},${position.y}`);
        const before = places();
        await time.advance(100);
        expect(places()).toEqual(before);
    }, 120_000);
});

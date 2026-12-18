import { readFileSync } from 'fs';
import { join } from 'path';
import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { saveDirectory, savePlayerData } from '@engine/world/actor/player/player-data';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { DEGRADE_EVERY_TICKS } from '@plugins/items/degrading.plugin';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A Barrows piece is one item whose durability decides which of the cache's stage items it shows: fresh, then 100
 * on its first fight, 75, 50 and 25 at each quarter of its 1000 points, broken at 0. Late 2006 rules. The
 * stage the client draws and names is the server's; the exact points survive what a stack goes through.
 */
const id = (key: string): number => findItem(key)!.gameId;
const AT = { x: 3222, y: 3218 };
const GOBLIN_TILE = { x: 3223, y: 3218 };
const HEAD = 0;
const MAIN_HAND = 3;

describe('a Barrows piece in a fight', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let goblin: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const helm = () => self().equipment.items[HEAD];
    /** Lets the next swing or hit take a point at once, as if 90 ticks had passed. */
    const dueAPoint = () => {
        self().metadata.lastDegradeTick = self().tickQueue.currentTick - DEGRADE_EVERY_TICKS;
    };
    const untilHelmIs = async (key: string) => {
        for (let tick = 0; tick < 20 && helm()?.itemId !== id(key); tick++) {
            await time.advance(1);
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 29 });
        scene.placePlayer({
            at: AT,
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 },
            equipment: { head: id('rs:dharoks_helm'), main_hand: id('rs:dharoks_axe:0') },
        });
        goblin = await scene.spawnNpc('rs:goblin', GOBLIN_TILE);
        ({ player, time } = await scene.begin());
        setHitpoints(goblin, 5000);
        const target = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Goblin')!;
        await player.click(target.ref, 'Attack');
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('becomes "100" the moment it is first used in combat, one point down', async () => {
        await untilHelmIs('rs:dharoks_helm_100');
        expect(helm()).toEqual({ itemId: id('rs:dharoks_helm_100'), amount: 1, data: { durability: 999 } });
        expect(self().equipment.items[MAIN_HAND]?.itemId).toBe(id('rs:dharoks_axe:1'));
    });

    it("keeps the client in step through hits on a goblin with more hitpoints than the hit block's byte holds", async () => {
        // The client holds a hit's hitpoints in a byte each; 5000 once broke the update and froze its view
        await time.until({ observation: 'npc.hit', maxTicks: 20 });
        const seen = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Goblin')!;
        expect(seen.hitpoints).not.toBeNull();
        expect(seen.hitpoints!.max).toBeLessThanOrEqual(255);
        expect(seen.hitpoints!.current).toBeGreaterThan(0);
    });

    it('loses a point every 90 ticks it stays in combat', async () => {
        await time.advance(DEGRADE_EVERY_TICKS + 8);
        expect(helm()?.data?.durability).toBe(998);
    });

    it('turns "75" as its points cross the quarter, its bonuses those of the helm', async () => {
        const defence = self().bonuses.defensive.slash;
        self().equipment.set(HEAD, { itemId: id('rs:dharoks_helm_100'), amount: 1, data: { durability: 751 } }, false);
        dueAPoint();
        await untilHelmIs('rs:dharoks_helm_75');
        expect(helm()?.data?.durability).toBe(750);
        expect(self().bonuses.defensive.slash).toBe(defence);
    });

    it('breaks at 0: it stays on, but gives nothing, and once off cannot be worn again', async () => {
        const defence = self().bonuses.defensive.slash;
        self().equipment.set(HEAD, { itemId: id('rs:dharoks_helm_25'), amount: 1, data: { durability: 1 } }, false);
        dueAPoint();
        await untilHelmIs('rs:dharoks_helm_0');
        expect(helm()?.data?.durability).toBe(0);
        expect(self().bonuses.defensive.slash).toBe(defence! - 48);

        self().unequipItem('head');
        await time.advance(2);
        const pack = (await player.look()).inventory;
        const broken = pack.find(item => item.id === id('rs:dharoks_helm_0'))!;
        expect(broken.name).toBe('Dharoks helm 0');
        // The 435 cache gives a broken piece no Wear option; a client that sent one anyway is refused.
        expect((await player.menuFor(broken.ref)).options).not.toContain('Wear');
        expect(self().canEquipItem(findItem(broken.id)!).equipable).toBe(false);
    });
});

describe('a used Barrows piece out of combat', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const usedHelm = { itemId: 0, amount: 1, data: { durability: 580 } };
    const usedAxe = { itemId: 0, amount: 1, data: { durability: 820 } };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 31 });
        usedHelm.itemId = id('rs:dharoks_helm_75');
        usedAxe.itemId = id('rs:dharoks_axe:1');
        scene.placePlayer({ at: AT });
        ({ player, time } = await scene.begin());
        self().inventory.add({ ...usedHelm });
        self().inventory.add({ ...usedAxe });
        self().equipmentChanged();
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is drawn and named in the pack as the stage its points are in', async () => {
        expect((await player.look()).inventory.map(item => item.name)).toEqual(['Dharoks helm 75', 'Dharoks axe 100']);
    });

    it('is saved with its exact points beside the key of its stage', () => {
        savePlayerData(self());
        const save = JSON.parse(readFileSync(join(saveDirectory(), `${scene.username}.json`), 'utf8'));
        expect(save.inventory.filter(Boolean)).toEqual([
            { itemId: id('rs:dharoks_helm_75'), amount: 1, key: 'rs:dharoks_helm_75', data: { durability: 580 } },
            { itemId: id('rs:dharoks_axe:1'), amount: 1, key: 'rs:dharoks_axe:1', data: { durability: 820 } },
        ]);
    });

    it('breaks when dropped, and lies on the floor broken', async () => {
        await player.click('item:0', 'Drop');
        await time.advance(2);
        const floor = (await player.look()).groundItems.map(item => [item.id, item.name]);
        expect(floor).toContainEqual([id('rs:dharoks_helm_0'), 'Dharoks helm 0']);
    });
});

describe('dying in Barrows armour', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const DEATH = 836;
    const points: Record<string, number> = {
        'rs:dharoks_helm_75': 701,
        'rs:dharoks_body_50': 455,
        'rs:dharoks_legs_100': 990,
        'rs:dharoks_axe:4': 12,
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 37 });
        scene.placePlayer({ at: AT, rights: 'admin' });
        ({ player, time } = await scene.begin());
        for (const [key, durability] of Object.entries(points)) {
            self().inventory.add({ itemId: id(key), amount: 1, data: { durability } });
        }
        await time.advance(1);
        await player.say('::kill');
        await time.until({ observation: 'self.animation', where: { id: DEATH }, maxTicks: 10 });
        await time.advance(8);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('keeps three pieces, each with its exact points', () => {
        const kept = self().inventory.items.filter(Boolean);
        expect(kept).toHaveLength(3);
        for (const item of kept) {
            const key = Object.keys(points).find(candidate => id(candidate) === item!.itemId)!;
            expect([key, item!.data?.durability]).toEqual([key, points[key]]);
        }
    });

    it('drops the fourth broken, where anyone can take it', async () => {
        const kept = new Set(
            self()
                .inventory.items.filter(Boolean)
                .map(item => item!.itemId),
        );
        const lostKey = Object.keys(points).find(key => !kept.has(id(key)))!;
        const brokenKey = lostKey.startsWith('rs:dharoks_axe') ? 'rs:dharoks_axe:5' : lostKey.replace(/_\d+$/, '_0');
        const floor = (await player.look(8)).groundItems.map(item => item.id);
        expect(floor).toContain(id(brokenKey));
    });
});

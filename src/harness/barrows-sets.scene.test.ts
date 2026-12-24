import { findItem } from '@engine/config/config-handler';
import type { EquipmentSlot } from '@engine/config/item-config';
import { playerMeleeRoll } from '@plugins/combat/core/rolls';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * The Barrows brothers' set effects (barrows-sets.plugin.ts), each against the same player without the whole set.
 */
const AT = { x: 3222, y: 3218 };

/** The pieces worn, each in its own slot. */
const equipped = (keys: string[]): Partial<Record<EquipmentSlot, { itemId: number; amount: number }>> =>
    Object.fromEntries(
        keys.map(key => {
            const item = findItem(key)!;
            return [item.equipmentData!.equipmentSlot, { itemId: item.gameId, amount: 1 }];
        }),
    );

const DHAROKS = ['rs:dharoks_helm', 'rs:dharoks_platebody', 'rs:dharoks_platelegs', 'rs:dharoks_axe:0'];

/**
 * Dharok's: at 20 of 99 hitpoints the wearer's blows go far past what their strength and the axe allow (about 1.78
 * times), and without the helm they never pass it.
 */
describe.each([
    ['the whole set', DHAROKS, true],
    ['the set but its helm', DHAROKS.slice(1), false],
])("Dharok's, wearing %s at 20 hitpoints", (_name, pieces, raised) => {
    let scene: Scene;
    let hits: number[];
    let normalMax: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 179 });
        scene.placePlayer({ at: AT, skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 }, equipment: equipped(pieces) });
        const goblin = await scene.spawnNpc('rs:goblin', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        // Enough to outlast the fight
        goblin.skills.setLevel('hitpoints', 2000);
        const { player, time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 20);
        // What strength and the axe allow, before any set effect
        normalMax = playerMeleeRoll(me).maxHit;
        const target = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Goblin')!;
        await player.click(target.ref, 'Attack');
        const seen: Observation[] = (await time.advance(100)).observations;
        hits = seen.filter(o => o.type === 'npc.hit' && o.index === goblin.worldIndex).map(o => Number(o.damage));
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(raised ? 'hits past the usual maximum' : 'never hits past the usual maximum', () => {
        expect(hits.length).toBeGreaterThan(10);
        if (raised) {
            expect(Math.max(...hits)).toBeGreaterThan(normalMax);
        } else {
            expect(Math.max(...hits)).toBeLessThanOrEqual(normalMax);
        }
    });
});

const VERACS = ['rs:veracs_helm', 'rs:veracs_brassard', 'rs:veracs_plateskirt', 'rs:veracs_flail'];
const GUTHANS = ['rs:guthans_helm', 'rs:guthans_platebody', 'rs:guthans_chainskirt', 'rs:guthans_warspear'];

/**
 * A player's set against a goblin, 100 ticks of the player's blows: what the goblin's hits and the player's hitpoints
 * come to.
 */
const fightGoblin = async (
    pieces: string[],
    { hitpoints, goblinDefence }: { hitpoints: number; goblinDefence?: number },
): Promise<{ scene: Scene; hits: number[]; hitpointsAfter: number }> => {
    const scene = await Scene.create({ seed: 181 });
    scene.placePlayer({ at: AT, skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 }, equipment: equipped(pieces) });
    const goblin = await scene.spawnNpc('rs:goblin', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
    goblin.skills.setLevel('hitpoints', 2000);
    if (goblinDefence !== undefined) {
        goblin.skills.setLevel('defence', goblinDefence);
    }
    const { player, time } = await scene.begin();
    const me = scene.world.findPlayer(scene.username)!;
    me.skills.setLevel('hitpoints', hitpoints);
    const target = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Goblin')!;
    await player.click(target.ref, 'Attack');
    const seen = (await time.advance(100)).observations;
    return {
        scene,
        hits: seen.filter(o => o.type === 'npc.hit' && o.index === goblin.worldIndex).map(o => Number(o.damage)),
        hitpointsAfter: me.skills.hitpoints.level,
    };
};

/**
 * Verac's: against a goblin whose defence no blow can beat, only the quarter that go through defence land, and without
 * the helm none do.
 */
describe.each([
    ['the whole set', VERACS, true],
    ['the set but its helm', VERACS.slice(1), false],
])("Verac's, wearing %s, against defence no blow beats", (_name, pieces, through) => {
    let fought: Awaited<ReturnType<typeof fightGoblin>>;

    beforeAll(async () => {
        // At 5,000 a blow in thirty still landed, and a fight without the helm had one or more half the time
        fought = await fightGoblin(pieces, { hitpoints: 99, goblinDefence: 50_000_000 });
    }, 300_000);

    afterAll(async () => {
        await fought.scene.destroy();
    });

    it(through ? 'lands some blows through it' : 'lands none', () => {
        expect(fought.hits.length).toBeGreaterThan(10);
        const landed = fought.hits.filter(damage => damage > 0).length;
        if (through) {
            expect(landed).toBeGreaterThan(0);
        } else {
            expect(landed).toBe(0);
        }
    });
});

/**
 * Guthan's: at 20 of 99 hitpoints, a quarter of the wearer's blows heal them by the damage, and without the helm none
 * do (the goblin's own blows barely touch a player at defence 99). Hitpoints come back a point a minute on their own,
 * so the 100 ticks allow one.
 */
const REGENERATED = 1;
describe.each([
    ['the whole set', GUTHANS, true],
    ['the set but its helm', GUTHANS.slice(1), false],
])("Guthan's, wearing %s at 20 hitpoints", (_name, pieces, heals) => {
    let fought: Awaited<ReturnType<typeof fightGoblin>>;

    beforeAll(async () => {
        fought = await fightGoblin(pieces, { hitpoints: 20 });
    }, 300_000);

    afterAll(async () => {
        await fought.scene.destroy();
    });

    it(heals ? 'heals the wearer' : 'does not heal', () => {
        if (heals) {
            // Far more than a point: a proc heals by a whole blow
            expect(fought.hitpointsAfter).toBeGreaterThan(20 + REGENERATED + 10);
        } else {
            expect(fought.hitpointsAfter).toBeLessThanOrEqual(20 + REGENERATED);
        }
    });
});

/**
 * The brothers themselves, against a player who does not fight back.
 */
const PRAYER_TAB = 5;
const PRAYER_WIDGET = 271;
const PROTECT_FROM_MAGIC = 12;
const PROTECT_FROM_MISSILES = 13;
const PROTECT_FROM_MELEE = 14;

const fightBrother = async (
    key: string,
    { praying, brotherHitpoints, ticks = 60 }: { praying: number | null; brotherHitpoints?: number; ticks?: number },
): Promise<{ scene: Scene; struck: number[]; runEnergy: number; agility: number; strength: number; graphics: (id: number) => number }> => {
    const scene = await Scene.create({ seed: 191 });
    scene.placePlayer({
        at: AT,
        skills: { defence: 1, prayer: 99, agility: 99, strength: 99, hitpoints: 99 },
        settings: { autoRetaliateEnabled: false },
    });
    const brother = await scene.spawnNpc(key, { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
    if (brotherHitpoints !== undefined) {
        brother.skills.setLevel('hitpoints', brotherHitpoints);
    }
    const { player, time } = await scene.begin();
    const me = scene.world.findPlayer(scene.username)!;
    // Enough to stand through the fight
    me.skills.setLevel('hitpoints', 2000);
    if (praying !== null) {
        await player.openTab(PRAYER_TAB);
        await time.advance(1);
        await player.click(`widget:${(PRAYER_WIDGET << 16) | praying}`);
    }
    const seen = (await time.advance(ticks)).observations;
    return {
        scene,
        struck: seen.filter(o => o.type === 'self.hit').map(o => Number(o.damage)),
        runEnergy: me.runEnergy,
        agility: me.skills.agility.level,
        strength: me.skills.strength.level,
        graphics: id => seen.filter(o => o.type === 'self.graphic' && o.id === id).length,
    };
};

/**
 * Verac the Defiled hits through Protect from Melee a quarter of the time; Torag, the same fight, never does.
 */
describe.each([
    ['Verac', 'rs:verac_the_defiled', true],
    ['Torag', 'rs:torag_the_corrupted', false],
])('%s against a player on Protect from Melee', (_name, key, through) => {
    let fought: Awaited<ReturnType<typeof fightBrother>>;

    beforeAll(async () => {
        fought = await fightBrother(key, { praying: PROTECT_FROM_MELEE });
    }, 300_000);

    afterAll(async () => {
        await fought.scene.destroy();
    });

    it(through ? 'lands blows through the prayer' : 'lands none', () => {
        expect(fought.struck.length).toBeGreaterThan(5);
        const landed = fought.struck.filter(damage => damage > 0).length;
        if (through) {
            expect(landed).toBeGreaterThan(0);
        } else {
            expect(landed).toBe(0);
        }
    });
});

describe('Karil against a player', () => {
    let fought: Awaited<ReturnType<typeof fightBrother>>;

    beforeAll(async () => {
        fought = await fightBrother('rs:karil_the_tainted', { praying: null });
    }, 300_000);

    afterAll(async () => {
        await fought.scene.destroy();
    });

    it('drains their Agility, his tainted shot (401) on them', () => {
        expect(fought.graphics(401)).toBeGreaterThan(0);
        expect(fought.agility).toBeLessThan(99);
    });
});

/** "Ahrim, Verac and Karil's passive abilities can hit through prayer" (Jagex's manual, article 1977, 11 December 2006). */
describe.each([
    ['Karil', 'rs:karil_the_tainted', PROTECT_FROM_MISSILES, 401, 'agility'],
    ['Ahrim', 'rs:ahrim_the_blighted', PROTECT_FROM_MAGIC, 400, 'strength'],
] as const)('%s against a player whose prayer stops his every blow', (_name, key, praying, graphic, stat) => {
    let fought: Awaited<ReturnType<typeof fightBrother>>;

    beforeAll(async () => {
        fought = await fightBrother(key, { praying, ticks: 120 });
    }, 300_000);

    afterAll(async () => {
        await fought.scene.destroy();
    });

    it(`lowers their ${stat} all the same`, () => {
        expect(Math.max(0, ...fought.struck)).toBe(0);
        expect(fought.graphics(graphic)).toBeGreaterThan(0);
        expect(fought[stat]).toBeLessThan(stat === 'strength' ? 95 : 90);
    });
});

describe('Torag against a player', () => {
    let fought: Awaited<ReturnType<typeof fightBrother>>;

    beforeAll(async () => {
        fought = await fightBrother('rs:torag_the_corrupted', { praying: null });
    }, 300_000);

    afterAll(async () => {
        await fought.scene.destroy();
    });

    it('drains run energy', () => {
        expect(fought.runEnergy).toBeLessThan(10000);
    });
});

/**
 * Dharok the Wretched, hurt to 5 of 100, hits past his usual 29; at full hitpoints he never does.
 */
describe.each([
    ['hurt', 5, true],
    ['at full hitpoints', undefined, false],
])('Dharok %s', (_name, brotherHitpoints, raised) => {
    let fought: Awaited<ReturnType<typeof fightBrother>>;

    beforeAll(async () => {
        fought = await fightBrother('rs:dharok_the_wretched', { praying: null, brotherHitpoints });
    }, 300_000);

    afterAll(async () => {
        await fought.scene.destroy();
    });

    it(raised ? 'hits past 29' : 'never hits past 29', () => {
        expect(fought.struck.length).toBeGreaterThan(4);
        if (raised) {
            expect(Math.max(...fought.struck)).toBeGreaterThan(29);
        } else {
            expect(Math.max(...fought.struck)).toBeLessThanOrEqual(29);
        }
    });
});

import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * Slayer families that had no fight, given one from LC 377 skill_slayer (#148) with the wiki's stats: one of each,
 * struck first by a player who may (Slayer 99), fights back with its own attack sequence, and the blow lands (the
 * player's Defence is 1). Kurask and turoth take nothing from the player's fists (slayer.plugin.ts) but still answer.
 */
const AT = { x: 3222, y: 3218 };

describe.each([
    ['an abyssal demon', 'rs:abyssal_demon', 'Abyssal demon', 1537],
    ['a nechryael', 'rs:nechryael', 'Nechryael', 1528],
    ['a gargoyle', 'rs:gargoyle', 'Gargoyle', 1517],
    ['a kurask', 'rs:kurask', 'Kurask', 1512],
    ['a turoth', 'rs:turoth:1627', 'Turoth', 1595],
    ['a jelly', 'rs:jelly', 'Jelly', 1586],
    ['a cave crawler', 'rs:cave_crawler', 'Cave crawler', 227],
    ['a crawling hand', 'rs:crawling_hand', 'Crawling Hand', 1592],
    ['a big crawling hand', 'rs:crawling_hand:1653', 'Crawling Hand', 1592],
    ['a rockslug', 'rs:rockslug', 'Rockslug', 1567],
    ['a desert lizard', 'rs:desert_lizard', 'Desert Lizard', 2776],
    ['a small lizard', 'rs:small_lizard', 'Small Lizard', 2776],
    ['a lizard', 'rs:lizard', 'Lizard', 2776],
    ['an abyssal leech', 'rs:abyssal_leech', 'Abyssal leech', 2181],
    ['an abyssal walker', 'rs:abyssal_walker', 'Abyssal walker', 2192],
    // The review's SM-BUG: the level-6 cave bug, its own sequences (and sounds 1577/1580/1578)
    ['a cave bug', 'rs:cave_bug', 'Cave Bug', 1777],
    // The review's F5 and F18: two of the families LC 377 lacks, with the wiki's stats and Jagex's sequences
    ['a cave slime', 'rs:cave_slime', 'Cave Slime', 1789],
    ['a harpie bug swarm', 'rs:harpie_bug_swarm', 'Harpie Bug Swarm', 3110],
])('%s', (_name, key, name, attack) => {
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 281 });
        scene.placePlayer({ at: AT, skills: { defence: 1, hitpoints: 99, slayer: 99 } });
        await scene.spawnNpc(key, { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        scene.world.findPlayer(scene.username)!.skills.setLevel('hitpoints', 2000);
        const npc = (await player.look(4)).entities.find(entity => entity.type === 'npc' && entity.name === name)!;
        await player.click(npc.ref, 'Attack');
        seen = (await time.until({ observation: 'npc.animation', where: { animation: attack }, maxTicks: 30 })).observations;
        seen.push(...(await time.advance(6)).observations);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('fights back with its own attack, and it lands', () => {
        expect(seen.some(o => o.type === 'npc.animation' && o.animation === attack)).toBe(true);
        expect(seen.some(o => o.type === 'self.hit')).toBe(true);
    });
});

/**
 * The rock hammer on a gargoyle (slayer.plugin.ts, LC 377 gargoyle.rs2): every use pounds (401); too early the player
 * is told so; at 10 hitpoints or fewer it cracks apart, broken (1611), with gargoyle_boom (1520), and is gone.
 */
describe.each([
    ['not yet weak enough', 20, false],
    // Recorded: none at 9 or 10
    ['at 9 hitpoints', 9, false],
    ['weak enough', 5, true],
])('the rock hammer on a gargoyle %s', (_name, hitpoints, cracks) => {
    let scene: Scene;
    let seen: Observation[];
    let after: string[];
    let gone: number | null;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 283 });
        scene.placePlayer({
            at: AT,
            skills: { hitpoints: 99, slayer: 99 },
            inventory: [{ itemId: findItem('rs:rock_hammer')!.gameId, amount: 1 }],
        });
        const gargoyle = await scene.spawnNpc('rs:gargoyle', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        setHitpoints(gargoyle as Npc, hitpoints);
        await player.openTab(3);
        await time.advance(1);
        await player.click('item:0', 'Use');
        await time.advance(1);
        const target = (await player.look(4)).entities.find(entity => entity.type === 'npc' && entity.name === 'Gargoyle')!;
        const row = (await player.menuFor(target.ref)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(target.ref, row.option);
        seen = [];
        gone = null;
        for (let tick = 0; tick < 8; tick++) {
            const step = await time.advance(1);
            seen.push(...step.observations);
            if (gone === null && !scene.truth().npcs.some(n => n.key.startsWith('rs:gargoyle'))) gone = step.tick;
        }
        after = scene
            .truth()
            .npcs.filter(n => n.key.startsWith('rs:gargoyle'))
            .map(n => n.key);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(cracks ? 'cracks apart and is gone' : 'is refused, and the gargoyle stands', () => {
        const said = seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
        expect(seen.some(o => o.type === 'self.animation' && o.id === 401)).toBe(true);
        if (cracks) {
            expect(said).toContain('The gargoyle cracks apart.');
            // Crumbling for two ticks, then gone (recorded)
            const boom = seen.find(o => o.type === 'npc.animation' && o.animation === 1520)!.tick;
            expect(gone! - boom).toBe(2);
            expect(after).toEqual([]);
        } else {
            expect(said).toContain("The gargoyle isn't weak enough to be harmed by the hammer.");
            expect(after).toEqual(['rs:gargoyle']);
        }
    });
});

/**
 * A turoth hurt by magic only through Magic Dart (slayer.plugin.ts, LC 377 skill_slayer (#148)): six darts from the
 * Slayer staff do it harm; six Fire Bolts cast with the same staff do none.
 */
const SPELLBOOK = 192;
describe.each([
    ['Magic Dart', 500, true],
    ['Fire Bolt', 17, false],
])('%s at a turoth', (_name, button, harms) => {
    let scene: Scene;
    let damage: number[];
    let heard: number[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 293 });
        const rune = (key: string) => ({ itemId: findItem(key)!.gameId, amount: 100 });
        scene.placePlayer({
            at: AT,
            skills: { magic: 99, defence: 99, hitpoints: 99, slayer: 99 },
            equipment: { main_hand: { itemId: findItem('rs:slayer_staff')!.gameId, amount: 1 } },
            inventory: ['rs:death_rune', 'rs:mind_rune', 'rs:fire_rune', 'rs:air_rune', 'rs:chaos_rune'].map(rune),
        });
        const turoth = await scene.spawnNpc('rs:turoth:1627', { x: AT.x + 3, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        scene.world.findPlayer(scene.username)!.skills.setLevel('hitpoints', 2000);
        damage = [];
        heard = [];
        for (let cast = 0; cast < 6; cast++) {
            const target = (await player.look(5)).entities.find(entity => entity.type === 'npc' && entity.name === 'Turoth')!;
            await player.openTab(6);
            await time.advance(1);
            await player.click(`widget:${(SPELLBOOK << 16) | button}`);
            await player.click(target.ref, 'Cast');
            const seen = (await time.advance(7)).observations;
            damage.push(...seen.filter(o => o.type === 'npc.hit' && o.index === turoth.worldIndex).map(o => Number(o.damage)));
            heard.push(...seen.filter(o => o.type === 'message.PlaySound').map(o => Number(o.soundId)));
        }
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(harms ? 'harms it' : 'does it no harm', () => {
        expect(damage.length).toBeGreaterThan(0);
        if (harms) {
            expect(Math.max(...damage)).toBeGreaterThan(0);
            // Its own sounds: magic_dart_fire as it is cast, magic_dart_hit as it lands (the review's SM-ITM-DART-3)
            expect(heard).toContain(1718);
            expect(heard).toContain(174);
        } else {
            expect(damage.every(d => d === 0)).toBe(true);
        }
    });
});

/**
 * A rockslug and a lizard no blow kills (slayer.plugin.ts, LC 377 rockslug.rs2 and desert_lizard.rs2): struck down,
 * a rockslug stays at a hitpoint; salt or icy water too early is refused and used up all the same; at 4 or fewer it
 * finishes them.
 */
describe('a rockslug struck at its last hitpoint', () => {
    let scene: Scene;
    let left: { key: string; hitpoints: number }[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 311 });
        scene.placePlayer({ at: AT, skills: { attack: 99, strength: 99, hitpoints: 99, slayer: 99 } });
        const slug = await scene.spawnNpc('rs:rockslug', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        setHitpoints(slug as Npc, 1);
        const target = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Rockslug')!;
        await player.click(target.ref, 'Attack');
        await time.advance(12);
        left = scene
            .truth()
            .npcs.filter(n => n.key === 'rs:rockslug')
            .map(n => ({ key: n.key, hitpoints: n.hitpoints }));
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('stays, at a hitpoint', () => {
        expect(left).toEqual([{ key: 'rs:rockslug', hitpoints: 1 }]);
    });
});

describe.each([
    ['salt on a rockslug not yet weak enough', 'rs:rockslug', 'Rockslug', 'rs:bag_of_salt', 10, false],
    ['salt on a weak rockslug', 'rs:rockslug', 'Rockslug', 'rs:bag_of_salt', 3, true],
    ['icy water on a weak desert lizard', 'rs:desert_lizard', 'Desert Lizard', 'rs:ice_cooler', 3, true],
])('%s', (_name, key, name, item, hitpoints, finishes) => {
    let scene: Scene;
    let said: string[];
    let after: string[];
    let itemsLeft: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 313 });
        const itemId = findItem(item)!.gameId;
        scene.placePlayer({ at: AT, skills: { hitpoints: 99, slayer: 99 }, inventory: [{ itemId, amount: 1 }] });
        const npc = await scene.spawnNpc(key, { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        setHitpoints(npc as Npc, hitpoints);
        await player.openTab(3);
        await time.advance(1);
        await player.click('item:0', 'Use');
        await time.advance(1);
        const target = (await player.look(4)).entities.find(entity => entity.type === 'npc' && entity.name === name)!;
        const row = (await player.menuFor(target.ref)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(target.ref, row.option);
        const seen = (await time.advance(8)).observations;
        said = seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
        after = scene
            .truth()
            .npcs.filter(n => n.key === key)
            .map(n => n.key);
        itemsLeft = scene.world.findPlayer(scene.username)!.inventory.amount(itemId);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(finishes ? 'finishes it, and is used up' : 'is refused, and used up all the same', () => {
        expect(itemsLeft).toBe(0);
        expect(said.some(line => (finishes ? /shrivels up and dies|shudders and collapses/ : /isn't weak enough/).test(line))).toBe(true);
        expect(after).toEqual(finishes ? [] : [key]);
    });
});

/**
 * An abyssal demon struck (slayer.plugin.ts, LC 377 abyssal_demon.rs2): of the hits that land, about one in six
 * teleports it beside the player and, of the rest, one in three the player beside it, with its teleport graphic (409).
 */
describe('an abyssal demon struck', () => {
    let scene: Scene;
    let teleports: number;
    let besideAfterEach: boolean;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 317 });
        scene.placePlayer({ at: AT, skills: { attack: 99, strength: 1, defence: 99, hitpoints: 99, slayer: 99 } });
        const demon = await scene.spawnNpc('rs:abyssal_demon', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        scene.world.findPlayer(scene.username)!.skills.setLevel('hitpoints', 2000);
        const target = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Abyssal demon')!;
        await player.click(target.ref, 'Attack');
        teleports = 0;
        besideAfterEach = true;
        for (let tick = 0; tick < 40; tick++) {
            const step = await time.advance(1);
            // Either teleport sounds grim_reaper_appear (2398) to the player
            if (step.observations.some(o => /PlaySound/.test(o.type) && o.soundId === 2398)) {
                teleports++;
                const truth = scene.truth();
                const now = truth.npcs.find(n => n.index === demon.worldIndex)!.position;
                const me = truth.player.position;
                besideAfterEach &&= Math.max(Math.abs(now.x - me.x), Math.abs(now.y - me.y)) <= 1;
            }
        }
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('teleports itself or the player, and they land beside each other', () => {
        expect(teleports).toBeGreaterThan(0);
        expect(besideAfterEach).toBe(true);
    });
});

/**
 * A nechryael (slayer.plugin.ts, LC 377 necharyael.rs2): three of fifty turns it summons a death spawn (1529) a tile
 * or two off, which sets upon the player.
 */
describe('a nechryael fighting', () => {
    let scene: Scene;
    let summoned: boolean;
    let spawn: { position: { x: number; y: number }; target: string | null } | undefined;
    let nechryaelAt: { x: number; y: number };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 331 });
        scene.placePlayer({
            at: AT,
            skills: { attack: 1, strength: 1, defence: 99, hitpoints: 99, slayer: 99 },
            settings: { autoRetaliateEnabled: false },
        });
        await scene.spawnNpc('rs:nechryael', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        scene.world.findPlayer(scene.username)!.skills.setLevel('hitpoints', 5000);
        const target = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Nechryael')!;
        await player.click(target.ref, 'Attack');
        summoned = (await time.until({ observation: 'npc.animation', where: { animation: 1529 }, maxTicks: 200 })).matched;
        await time.advance(4);
        const truth = scene.truth();
        nechryaelAt = truth.npcs.find(n => n.key === 'rs:nechryael')!.position;
        spawn = truth.npcs.find(n => n.key === 'rs:death_spawn');
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('summons a death spawn a tile or two off, which sets upon the player', () => {
        expect(summoned).toBe(true);
        expect(spawn).toBeDefined();
        const off = Math.max(Math.abs(spawn!.position.x - nechryaelAt.x), Math.abs(spawn!.position.y - nechryaelAt.y));
        expect(off).toBeGreaterThanOrEqual(1);
        expect(off).toBeLessThanOrEqual(3);
        expect(spawn!.target).toBe(scene.username);
    });
});

/** A cave crawler's blow that lands poisons the player, the first poison hit 8 (OSRS wiki "Yes (8)", LC severity 36). */
describe('a cave crawler at a player', () => {
    let scene: Scene;
    let poisoned: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 419 });
        scene.placePlayer({ at: AT, skills: { defence: 1, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
        const crawler = await scene.spawnNpc('rs:cave_crawler', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 2000);
        turnOn(crawler as Npc, me);
        // Until a blow does damage, which carries the poison
        for (let tick = 0; tick < 40; tick++) {
            const step = await time.advance(1);
            if (step.observations.some(o => o.type === 'self.hit' && Number(o.damage) > 0)) break;
        }
        await time.advance(1);
        poisoned = scene.truth().player.combat.poison;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('poisons with a blow that lands, at a severity whose first hit is 8', () => {
        expect(Math.floor((poisoned + 4) / 5)).toBe(8);
    });
});

/** A harpie bug swarm takes harm only from a player wearing a lit bug lantern (SM-HARP-2). */
describe.each([
    ['without a lit bug lantern', false],
    ['with a lit bug lantern', true],
])('a harpie bug swarm struck %s', (_name, lantern) => {
    let scene: Scene;
    let damage: number[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 347 });
        scene.placePlayer({
            at: AT,
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99, slayer: 99 },
            equipment: lantern ? { off_hand: { itemId: findItem('rs:lit_bug_lantern')!.gameId, amount: 1 } } : {},
        });
        const swarm = await scene.spawnNpc('rs:harpie_bug_swarm', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        const npc = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Harpie Bug Swarm')!;
        await player.click(npc.ref, 'Attack');
        damage = (await time.advance(24)).observations
            .filter(o => o.type === 'npc.hit' && o.index === swarm.worldIndex)
            .map(o => Number(o.damage));
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(lantern ? 'is harmed' : 'is not harmed', () => {
        expect(damage.length).toBeGreaterThan(2);
        if (lantern) {
            expect(Math.max(...damage)).toBeGreaterThan(0);
        } else {
            expect(damage.every(d => d === 0)).toBe(true);
        }
    });
});

/** A cave slime's blows poison the player whether or not they do damage (SM-SLIME-2): a Defence-99 player, first blow. */
describe('a cave slime at a player', () => {
    let scene: Scene;
    let poisoned: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 353 });
        scene.placePlayer({ at: AT, skills: { defence: 99, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
        const slime = await scene.spawnNpc('rs:cave_slime', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        turnOn(slime as Npc, scene.world.findPlayer(scene.username)!);
        await time.until({ observation: 'npc.animation', where: { animation: 1789 }, maxTicks: 20 });
        await time.advance(1);
        poisoned = scene.truth().player.combat.poison;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('poisons with its first blow', () => {
        expect(poisoned).toBeGreaterThan(0);
    });
});

import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { activatePrayer, prayerByKey } from '@plugins/combat/prayer/prayers';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A green dragon's breath through the client, by 2004scape's rules: about one turn in four at melee range is
 * fire instead of a bite. Unprotected it burns for up to fifty; the anti-dragon shield holds it to five; an
 * antifire potion takes fifteen off what is left, so with the shield the fire does nothing.
 */
const PLAYER = { x: 3222, y: 3218 };
const DRAGON_TILE = { x: 3223, y: 3216 };
const ANTI_DRAGON_SHIELD = 1540;
const ANTIFIRE_4 = 2452;
const BREATH = 84;
const BOLT_BURSTS = 131;
/** Of a breath beside one, and of a bolt that comes in. */
const [FLAME_SOUND, BOLT_SOUND] = [585, 156];

const messages = (observations: Observation[]): string[] =>
    observations
        .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
        .map(observation => String(observation.message));

/**
 * Waits for the dragon's first breath and returns what was seen in its tick, and the damage of its burn, which shows the tick after.
 */
const firstBreath = async (time: Lockstep): Promise<{ seen: Observation[]; damage: number }> => {
    const until = await time.until({ observation: 'npc.animation', where: { animation: BREATH }, maxTicks: 120 });
    const breath = until.observations.find(observation => observation.type === 'npc.animation' && observation.animation === BREATH);
    expect(breath).toBeDefined();
    expect(until.observations.filter(observation => observation.type === 'self.hit' && observation.tick === breath!.tick)).toEqual([]);
    const hit = (await time.advance(1)).observations.find(observation => observation.type === 'self.hit');
    expect(hit).toBeDefined();
    return { seen: until.observations.filter(observation => observation.tick === breath!.tick), damage: Number(hit!.damage) };
};

describe.each([
    [
        'unprotected',
        { equipment: {}, drinkAntifire: false, praying: false },
        50,
        [["You're horribly burnt by the dragon fire!"], ['You manage to resist some of the dragon fire!']],
    ],
    [
        'under Protect from Magic',
        { equipment: {}, drinkAntifire: false, praying: true },
        10,
        [['Your prayers resist some of the dragon fire!']],
    ],
    [
        'behind an anti-dragon shield',
        { equipment: { off_hand: ANTI_DRAGON_SHIELD }, drinkAntifire: false, praying: false },
        5,
        [['Your shield absorbs most of the dragon fire!']],
    ],
    [
        'behind a shield, on antifire',
        { equipment: { off_hand: ANTI_DRAGON_SHIELD }, drinkAntifire: true, praying: false },
        0,
        [['Your shield absorbs most of the dragon fire!', "Your potion protects you from the heat of the dragon's breath!"]],
    ],
])('a green dragon breathing on a player %s', (_name, setup, maxHit, lines) => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let breath: { seen: Observation[]; damage: number };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 121 });
        scene.placePlayer({
            at: PLAYER,
            skills: { defence: 99, hitpoints: 99, prayer: 99 },
            equipment: setup.equipment,
            inventory: setup.drinkAntifire ? [ANTIFIRE_4] : [],
            settings: { autoRetaliateEnabled: false },
        });
        await scene.spawnNpc('rs:green_dragon', DRAGON_TILE);
        ({ player, time } = await scene.begin());
        if (setup.drinkAntifire) {
            await player.click('item:0', 'Drink');
        }
        if (setup.praying) {
            activatePrayer(scene.world.findPlayer(scene.username)!, prayerByKey('protect_from_magic')!);
        }
        breath = await firstBreath(time);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('breathes fire with its own animation', async () => {
        expect((await player.animation(BREATH)).exists).toBe(true);
    });

    it(`burns for no more than ${maxHit}`, () => {
        expect(breath.damage).toBeLessThanOrEqual(maxHit);
    });

    it('says how the fire was taken', () => {
        expect(lines).toContainEqual(messages(breath.seen).filter(line => /dragon fire|dragon's breath/.test(line)));
    });
});

/**
 * Elvarg keeps her distance and breathes from it, as 2004scape's Elvarg does: the first breath reaches a player
 * standing six tiles off, as a fire blast that lands with its flight, hot enough to burn through no protection.
 */
describe('Elvarg breathing from afar', () => {
    // Her south-west tile in the player's row, open ground between: that is where she looks from
    const ELVARG_TILE = { x: 3228, y: 3218 };
    let scene: Scene;
    let distance: number;
    let ticksToLand: number;
    let heard: unknown[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 122 });
        scene.placePlayer({ at: PLAYER, skills: { defence: 99, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
        const { time } = await scene.begin();
        // Spawned once the scene is watching: she hunts and breathes in the same tick she finds the player, as
        // 2004Scape's NPCs act on a hunt's target in that turn
        await scene.world.spawnNpc('rs:elvarg', new Position(ELVARG_TILE.x, ELVARG_TILE.y, 0), 'WEST', 0, null, { respawn: false });
        const until = await time.until({ observation: 'npc.animation', where: { animation: BREATH }, maxTicks: 40 });
        const breath = until.observations.find(observation => observation.type === 'npc.animation' && observation.animation === BREATH)!;
        expect(breath).toBeDefined();
        heard = until.observations
            .filter(({ type, tick }) => type === 'message.PlaySound' && tick === breath.tick)
            .map(each => each.soundId);
        // Her footprint spans the player's row, so the distance is along x alone
        distance = scene.truth().npcs.find(npc => npc.key === 'rs:elvarg')!.position.x - PLAYER.x;
        const landed = await time.until({ observation: 'self.hit', maxTicks: 8 });
        const hit = landed.observations.find(observation => observation.type === 'self.hit')!;
        expect(hit).toBeDefined();
        ticksToLand = Number(hit.tick) - Number(breath.tick);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('breathes without closing in', () => {
        expect(distance).toBeGreaterThan(1);
    });

    it('is heard as the blast lands, and not as it leaves', () => {
        expect(heard).toContain(156);
        expect(heard).not.toContain(162);
    });

    it('burns the player as the blast lands, the flight after the breath', () => {
        // 2004scape's elvarg_dragon_fire_ap queues the damage for floor((51 - 5 + 10 × distance) / 30) ticks
        expect(ticksToLand).toBe(Math.floor((51 - 5 + 10 * distance) / 30));
    });
});

/** On two films of 2006, some ninety of her attacks on a player beside her, her fire is the flame every time (breathesByPlace). */
describe('Elvarg beside a player', () => {
    const seen: Observation[] = [];

    beforeAll(async () => {
        const scene = await Scene.create({ seed: 123 });
        try {
            scene.placePlayer({ at: PLAYER, skills: { defence: 99, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
            const { time } = await scene.begin();
            await scene.world.spawnNpc('rs:elvarg', new Position(DRAGON_TILE.x, DRAGON_TILE.y, 0), 'WEST', 0, null, { respawn: false });
            for (let tick = 0; tick < 160; tick++) {
                scene.world.findPlayer(scene.username)!.skills.setLevel('hitpoints', 99);
                seen.push(...(await time.advance(1)).observations);
            }
        } finally {
            await scene.destroy();
        }
    }, 240_000);

    it('breathes the flame at them and never the bolt, from her first attack on', () => {
        const breaths = seen.filter(({ type, animation }) => type === 'npc.animation' && animation === BREATH);
        const bites = seen.filter(({ type, animation }) => type === 'npc.animation' && (animation === 80 || animation === 91));
        expect(breaths.length).toBeGreaterThan(2);
        expect(breaths.length + bites.length).toBeGreaterThan(30);
        expect(seen.filter(({ type, id }) => type === 'self.graphic' && id === BOLT_BURSTS)).toEqual([]);
        const heard = (sound: number) => seen.filter(({ type, soundId }) => type === 'message.PlaySound' && soundId === sound).length;
        expect([heard(FLAME_SOUND), heard(BOLT_SOUND)]).toEqual([breaths.length, 0]);
    });
});

/** In her own lair, among its ruins: who has stood beside her and steps behind one is no safer from her than who comes in at the gate. */
describe('Elvarg and a player who steps off from beside her to where she sees them and cannot come', () => {
    const LAIR = { x: 2852, y: 9637 };
    const BREATHES_TO = 8;
    const TURN = 4;
    let ticksToFirst: number;
    let bolts: number[];
    let flames: number;
    let stood: Record<string, unknown>;

    beforeAll(async () => {
        const scene = await Scene.create({ seed: 124 });
        try {
            scene.placePlayer({
                at: { x: LAIR.x - 3, y: LAIR.y },
                skills: { defence: 99, hitpoints: 99 },
                settings: { autoRetaliateEnabled: false },
            });
            const { time } = await scene.begin();
            const player = scene.world.findPlayer(scene.username)!;
            const elvarg = await scene.world.spawnNpc('rs:elvarg', new Position(LAIR.x, LAIR.y, 0), 'WEST', 0, null, { respawn: false });
            const heard: { tick: number; sound: number }[] = [];
            const pass = async (ticks: number): Promise<void> => {
                for (let tick = 0; tick < ticks; tick++) {
                    player.skills.setLevel('hitpoints', 99);
                    for (const { type, soundId, tick: at } of (await time.advance(1)).observations) {
                        if (type === 'message.PlaySound') {
                            heard.push({ tick: at, sound: Number(soundId) });
                        }
                    }
                }
            };
            const heardOf = (sound: number): number[] => heard.filter(each => each.sound === sound).map(({ tick }) => tick);

            const beside = [...Array(6).keys()]
                .map(dy => new Position(elvarg.position.x - 1, elvarg.position.y + dy, 0))
                .find(tile => canStandAt(player.instance, tile))!;
            player.teleport(beside);
            for (let tick = 0; tick < 200 && heardOf(FLAME_SOUND).length < 2; tick++) {
                await pass(1);
            }
            flames = heardOf(FLAME_SOUND).length;

            /** Where she comes to a stand, going straight at the tile as monsters do; null if she comes beside it. */
            const standsShortOf = (tile: Position): Position | null => {
                const { size, pathfinding } = elvarg;
                let at = elvarg.position;
                for (let steps = 0; steps < 40; steps++) {
                    const gapX = Math.max(tile.x - (at.x + size - 1), at.x - tile.x, 0);
                    const gapY = Math.max(tile.y - (at.y + size - 1), at.y - tile.y, 0);
                    if (gapX + gapY <= 2) {
                        return null;
                    }
                    const next = pathfinding.naiveStep(at, tile);
                    if (!next) {
                        return at;
                    }
                    at = next;
                }
                return at;
            };
            const seesFrom = (from: Position, tile: Position): boolean => hasLineOfSight(tile, from, 1, elvarg.size, player.instance);
            const { x, y } = elvarg.position;
            let hidden: Position | null = null;
            for (let dx = -BREATHES_TO; dx < elvarg.size + BREATHES_TO && !hidden; dx++) {
                for (let dy = -BREATHES_TO; dy < elvarg.size + BREATHES_TO && !hidden; dy++) {
                    const tile = new Position(x + dx, y + dy, 0);
                    if (!canStandAt(player.instance, tile)) {
                        continue;
                    }
                    // There already as her way is worked out: from beside her the player would be in it
                    player.teleport(tile.copy());
                    const stands = standsShortOf(tile);
                    // Over the ruin that stops her, too
                    if (stands && seesFrom(elvarg.position, tile) && seesFrom(stands, tile)) {
                        hidden = tile;
                    }
                }
            }
            expect(hidden).not.toBeNull();
            const tile = hidden!;
            const left = scene.world.currentTick;
            await pass(40);
            bolts = heardOf(BOLT_SOUND).filter(tick => tick >= left);
            ticksToFirst = bolts[0] - left;
            expect([player.position.x, player.position.y]).toEqual([tile.x, tile.y]);
            // What there is to say of it, should no bolt have come
            const { target, breathMode } = combatStateOf(elvarg);
            stood = { at: elvarg.position.key, sees: seesFrom(elvarg.position, tile), fights: target === player, breathMode };
        } finally {
            await scene.destroy();
        }
    }, 300_000);

    it('has breathed her flame at them, twice at least', () => {
        expect(flames).toBeGreaterThanOrEqual(2);
    });

    it('sends her bolt after them within two of her turns, and turn after turn', () => {
        expect({ bolts: bolts.length > 0, ...stood }).toMatchObject({ bolts: true, sees: true, fights: true });
        expect(ticksToFirst).toBeLessThanOrEqual(2 * TURN + 1);
        // A turn of hers is spent walking at them now and then, and never two
        expect(bolts.length).toBeGreaterThanOrEqual(5);
        expect(Math.max(...bolts.slice(1).map((tick, index) => tick - bolts[index]))).toBeLessThanOrEqual(2 * TURN);
    });
});

/**
 * Just inside her gate, where a ruined wall bars her last step and, level with the player, she looks for no other way (Lost City 377's
 * engine neither). She has nothing to wait for there: her bolts come four ticks apart, as on film (2TJp-tnFyxc, 27 June 2006, 0:49).
 */
describe('Elvarg held up a tile short of a player by the wall at her gate', () => {
    const INSIDE = { x: 2847, y: 9636 };
    const HELD_UP = { x: 2849, y: 9636 };
    const breaths: number[] = [];
    const flames: unknown[] = [];
    let stands: { x: number; y: number };

    beforeAll(async () => {
        const scene = await Scene.create({ seed: 125 });
        try {
            scene.placePlayer({ at: INSIDE, skills: { defence: 99, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
            const { time } = await scene.begin();
            const elvarg = await scene.world.spawnNpc('rs:elvarg', new Position(HELD_UP.x, HELD_UP.y, 0), 'WEST', 0, null, {
                respawn: false,
            });
            for (let tick = 0; tick < 60; tick++) {
                scene.world.findPlayer(scene.username)!.skills.setLevel('hitpoints', 99);
                for (const { type, animation, soundId, tick: at } of (await time.advance(1)).observations) {
                    if (type === 'npc.animation' && animation === BREATH) {
                        breaths.push(at);
                    } else if (type === 'message.PlaySound' && soundId === FLAME_SOUND) {
                        flames.push(at);
                    }
                }
            }
            stands = { x: elvarg.position.x, y: elvarg.position.y };
        } finally {
            await scene.destroy();
        }
    }, 240_000);

    it('sends a bolt every four ticks, whether she means to keep off or to come up', () => {
        expect(stands).toEqual(HELD_UP);
        expect(flames).toEqual([]);
        expect(breaths.length).toBeGreaterThan(12);
        expect(new Set(breaths.slice(1).map((tick, index) => tick - breaths[index]))).toEqual(new Set([4]));
    });
});

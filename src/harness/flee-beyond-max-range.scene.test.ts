import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { isRetreating } from '@plugins/combat/core/retreat';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * An NPC hit by a player beyond its max range from home flees from them, a diagonal step a tick away by their
 * quadrant, instead of giving chase; within it, it chases. OSRS capture (research MOVEMENT.md, n=1): an Outlaw hit
 * from about 8 tiles off its spawn stepped four diagonals away, then turned back; a Man hit from about 5 off chased.
 * Lost City 377's npc_default_retaliate agrees (playerescape when not npc_inrange; its feature #51).
 *
 * Outlaws are not in the 435 cache, so a goblin stands in, one that does not wander so where it starts is known: max
 * range 2 (wander range 0 + 2, as 377 defaults it), so it takes at most two steps away where the Outlaw, with more
 * range, took four. Its flight ends as 377's playerEscapeMode ends it: stopped short of its max range (a railing
 * corner a diagonal out, as something stopped the Outlaw's), stuck five ticks, it gives up running; cornered at its
 * max range both ways, it holds there.
 */

const AIR_RUNE = 556;
const MIND_RUNE = 558;
const SPELLBOOK = 192;
const WIND_STRIKE = 0;
const RAILING = 14;
const GOBLIN_ATTACKS = [309, 310];
/** The client tells of no graphic on an NPC, so a splash is known by its sound, placed on whom it was cast at. */
const SPLASH_SOUND = 227;
const splashes = ({ type, soundId }: Observation): boolean => type === 'message.PlaySoundAtPosition' && Number(soundId) === SPLASH_SOUND;

const SPAWN = { x: 3255, y: 3280 };

const castAt = async (player: PlayerChannel, time: Lockstep, npc: Npc): Promise<void> => {
    await player.openTab(6);
    await time.advance(1);
    await player.click(`widget:${(SPELLBOOK << 16) | WIND_STRIKE}`);
    const ref = (await player.look(12)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!.ref;
    await player.click(ref, 'Cast');
};

const setUp = async (seed: number, from: { x: number; y: number }, corner: boolean) => {
    const scene = await Scene.create({ seed });
    scene.placePlayer({
        at: from,
        skills: { magic: 40, hitpoints: 60 },
        inventory: [
            { itemId: AIR_RUNE, amount: 20 },
            { itemId: MIND_RUNE, amount: 20 },
        ],
        settings: { autoRetaliateEnabled: false },
    });
    if (corner) {
        // The tile a diagonal north-west of the spawn, walled on its west and north edges: one L-shaped corner
        // (type 2, rotation 0 closing west and north; two straight lengths on one tile would be one spawn)
        scene.spawnObject({ id: RAILING, at: { x: SPAWN.x - 1, y: SPAWN.y + 1 }, type: 2, orientation: 0 });
    }
    const { player, time } = await scene.begin();
    const goblin = await scene.world.spawnNpc('rs:goblin', new Position(SPAWN.x, SPAWN.y, 0), 'SOUTH', 0, null, { respawn: false });
    await time.advance(1);
    return { scene, player, time, goblin, me: scene.world.findPlayer(scene.username)! };
};

describe.each([
    ['stopped short of its max range', true],
    ['cornered at its max range', false],
])('a goblin hit by a player beyond its max range, %s', (_name, railed) => {
    /** Nine tiles south of its spawn: beyond its max range and one (3). */
    const FROM = { x: SPAWN.x, y: SPAWN.y - 9 };
    const trail: Array<{ x: number; y: number; retreating: boolean }> = [];
    let struck = false;
    let hitsOnPlayer = 0;

    beforeAll(async () => {
        const { scene, player, time, goblin } = await setUp(railed ? 97 : 99, FROM, railed);
        try {
            await castAt(player, time, goblin);
            for (let tick = 0; tick < 30; tick++) {
                const seen = (await time.advance(1)).observations;
                // Hit or missed: a splash it answers as a hit
                struck ||= seen.some(o => (o.type === 'npc.hit' && o.index === goblin.worldIndex) || splashes(o));
                if (struck) {
                    trail.push({ x: goblin.position.x, y: goblin.position.y, retreating: isRetreating(goblin) });
                }
                hitsOnPlayer += seen.filter(o => o.type === 'self.hit').length;
            }
        } finally {
            await scene.destroy();
        }
    }, 240_000);

    it('flees north-west, a diagonal a step, away from the player to the south', () => {
        expect(struck).toBe(true);
        let previous = SPAWN;
        for (const step of trail) {
            if (step.x !== previous.x || step.y !== previous.y) {
                expect([step.x - previous.x, step.y - previous.y]).toEqual([-1, 1]);
            }
            previous = step;
        }
        const last = trail[trail.length - 1];
        expect(last).toMatchObject(railed ? { x: SPAWN.x - 1, y: SPAWN.y + 1 } : { x: SPAWN.x - 2, y: SPAWN.y + 2 });
    });

    it(railed ? 'gives up running once stuck five ticks short of its max range' : 'holds its retreat, cornered at its max range', () => {
        expect(trail.some(entry => entry.retreating)).toBe(true);
        expect(trail[trail.length - 1].retreating).toBe(!railed);
    });

    it('never hits the player', () => {
        expect(hitsOnPlayer).toBe(0);
    });
});

describe('a goblin hit by a player within its max range', () => {
    /** Three tiles south of its spawn: its max range and one. */
    const FROM = { x: SPAWN.x, y: SPAWN.y - 3 };
    let firstDistance = 0;
    let closest = Number.POSITIVE_INFINITY;
    let everRetreated = false;

    beforeAll(async () => {
        const { scene, player, time, goblin, me } = await setUp(98, FROM, false);
        try {
            const distance = () => Math.max(Math.abs(goblin.position.x - me.position.x), Math.abs(goblin.position.y - me.position.y));
            firstDistance = distance();
            await castAt(player, time, goblin);
            for (let tick = 0; tick < 20; tick++) {
                await time.advance(1);
                closest = Math.min(closest, distance());
                everRetreated ||= isRetreating(goblin);
            }
        } finally {
            await scene.destroy();
        }
    }, 240_000);

    it('comes at the player, and does not flee', () => {
        expect(everRetreated).toBe(false);
        expect(closest).toBeLessThan(firstDistance);
        expect(closest).toBeLessThanOrEqual(1);
    });
});

/**
 * The capture's whole sequence (cap1534): the Outlaw, hit from 8 off its spawn, fled; the player stepped to 7 and hit
 * it again, and it turned on them; the player stepped back to 8, and it let them go. A goblin's leash is 3 (max range
 * 2, and one more for a melee NPC), so here at 4 and 3: the flee and the chase on either side of the leash's edge.
 */
describe('a goblin fleeing, hit again from within its range', () => {
    /** Four tiles south of its spawn, just beyond its leash; three, at its edge. */
    const BEYOND = { x: SPAWN.x, y: SPAWN.y - 4 };
    const WITHIN = { x: SPAWN.x, y: SPAWN.y - 3 };
    let fled = false;
    let fledAway = false;
    let turnedBack = false;
    let closest = Number.POSITIVE_INFINITY;
    let targetAfterLeaving: unknown = 'unset';

    beforeAll(async () => {
        const { scene, player, time, goblin, me } = await setUp(101, BEYOND, false);
        try {
            const distance = () => Math.max(Math.abs(goblin.position.x - me.position.x), Math.abs(goblin.position.y - me.position.y));
            await castAt(player, time, goblin);
            for (let tick = 0; tick < 8; tick++) {
                await time.advance(1);
                fled ||= isRetreating(goblin);
            }
            fledAway = goblin.position.y > SPAWN.y;

            await player.walkTo(WITHIN.x, WITHIN.y);
            for (let tick = 0; tick < 10 && (me.position.x !== WITHIN.x || me.position.y !== WITHIN.y); tick++) {
                await time.advance(1);
            }
            await castAt(player, time, goblin);
            for (let tick = 0; tick < 12; tick++) {
                await time.advance(1);
                turnedBack ||= combatStateOf(goblin).target === me && !isRetreating(goblin);
                closest = Math.min(closest, distance());
            }

            await player.walkTo(BEYOND.x, BEYOND.y);
            for (let tick = 0; tick < 10 && (me.position.x !== BEYOND.x || me.position.y !== BEYOND.y); tick++) {
                await time.advance(1);
            }
            await time.advance(3);
            targetAfterLeaving = combatStateOf(goblin).target;
        } finally {
            await scene.destroy();
        }
    }, 240_000);

    it('flees the first hit, from beyond its leash', () => {
        expect(fled).toBe(true);
        expect(fledAway).toBe(true);
    });

    it('turns on the player who hits it again from within, and comes at them', () => {
        expect(turnedBack).toBe(true);
        expect(closest).toBeLessThanOrEqual(1);
    });

    it('lets them go once they step back beyond its leash', () => {
        expect(targetAfterLeaving).toBeNull();
    });
});

/** A spell that splashes is an attack all the same: whoever it was meant for answers it as they do a hit. */
describe.each([
    ['from within its max range turns it on the caster', 3, true],
    ['from beyond its max range has it flee', 4, false],
])('a spell that splashes on a goblin, %s', (_name, away, fights) => {
    let splashed = false;
    let struck = false;
    let fled = false;
    let turned = false;
    let swung = false;

    beforeAll(async () => {
        const { scene, player, time, goblin, me } = await setUp(102, { x: SPAWN.x, y: SPAWN.y - away }, false);
        try {
            // No spell gets through to it
            goblin.skills.setLevel('magic', 10_000);
            await castAt(player, time, goblin);
            for (let tick = 0; tick < 12; tick++) {
                for (const seen of (await time.advance(1)).observations as Observation[]) {
                    const its = seen.index === goblin.worldIndex;
                    splashed ||= splashes(seen);
                    struck ||= seen.type === 'npc.hit' && its;
                    swung ||= seen.type === 'npc.animation' && its && GOBLIN_ATTACKS.includes(Number(seen.animation));
                }
                fled ||= isRetreating(goblin);
                turned ||= combatStateOf(goblin).target === me;
            }
        } finally {
            await scene.destroy();
        }
    }, 240_000);

    it('splashes, and hurts it not at all', () => {
        expect(splashed).toBe(true);
        expect(struck).toBe(false);
    });

    it(fights ? 'has it come and strike back' : 'has it run, and not fight', () => {
        expect({ fled, turned, swung }).toEqual({ fled: !fights, turned: fights, swung: fights });
    });
});

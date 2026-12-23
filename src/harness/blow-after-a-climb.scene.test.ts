import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { queueHit } from '@plugins/combat/core/hits';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A blow in the air as its target climbs away lands on them all the same: of the shots due as recorded players left by a
 * plain way (OSRS 3293, 3294, 3295, 839, 3288, 86 and 4059), eight landed, in the tick of the climb or after it, and two did
 * not; by a spell 49 of 51 were lost (teleport-loses-hits.scene.test.ts). Auto-retaliate then lets go of whoever struck it, as
 * Lost City 377's engine does (Player.ts, processInteraction): on another level at once and without a word, and on the same
 * one, as a dungeon is with the land above it, with "I can't reach that!".
 */
const CANT_REACH = "I can't reach that!";

describe.each([
    [
        'up a floor',
        {
            ladder: { id: 1747, x: 2747, y: 3493 },
            from: { x: 2748, y: 3493, level: 0 },
            option: 'Climb-up',
            to: { level: 1, north: 0 },
            says: 0,
        },
    ],
    [
        'out of a dungeon',
        {
            ladder: { id: 1755, x: 3097, y: 9867 },
            from: { x: 3096, y: 9867, level: 0 },
            option: 'Climb-up',
            to: { level: 0, north: -6400 },
            says: 1,
        },
    ],
])('a player who climbs %s with a blow in the air', (_name, { ladder, from, option, to, says }) => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let archer: Npc;
    let landedAt: { x: number; y: number };
    const seen: Observation[] = [];
    const struck: { tick: number; climbed: boolean }[] = [];
    const me = () => scene.world.findPlayer(scene.username)!;
    const climbed = () => me().position.level === to.level && Math.abs(me().position.y - from.y - to.north) < 5;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 761 });
        scene.placePlayer({ at: from, skills: { hitpoints: 99, attack: 60, defence: 1 } });
        scene.removeNpcsInView(from);
        ({ player, time } = await scene.begin());
        archer = await scene.world.spawnNpc('rs:goblin', new Position(from.x, from.y + 2, from.level), 'SOUTH', 0, null, {
            respawn: false,
        });
        await time.advance(2);
        const [way] = (await player.look(8)).entities.filter(e => e.type === 'object' && e.id === ladder.id && e.at.x === ladder.x);
        await player.click(way.ref, option);
        for (let tick = 0; tick < 6 && !climbed(); tick++) {
            // One in the air at every moment: whichever tick the climb takes, the last is still on its way
            queueHit(me(), { source: archer, damage: 1, kind: 'hit', combatType: 'ranged', delay: 3 });
            await time.advance(1);
        }
        landedAt = { x: me().position.x, y: me().position.y };
        for (let tick = 0; tick < 8; tick++) {
            const { observations } = await time.advance(1);
            seen.push(...observations);
            if (observations.some(o => o.type === 'self.hit')) {
                struck.push({ tick, climbed: climbed() });
            }
        }
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is struck by it there', () => {
        expect(climbed()).toBe(true);
        expect(struck.length).toBeGreaterThan(0);
        expect(struck.every(each => each.climbed)).toBe(true);
    });

    it('stays where they came out, and is after no one', () => {
        expect({ x: me().position.x, y: me().position.y }).toEqual(landedAt);
        expect(me().interaction.active).toBe(false);
        expect(combatStateOf(me()).target).toBeNull();
    });

    it(says ? 'is told that they cannot reach it' : 'is told nothing', () => {
        const told = seen.filter(o => o.type === 'message.ReceiveChatboxMessage' && String(o.message) === CANT_REACH);
        expect(told.length > 0).toBe(says > 0);
    });
});

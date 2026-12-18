import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { startCombat } from '@plugins/combat/core/combat-loop';
import { npcStrategy } from '@plugins/combat/core/strategies/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Who stands where, as 2004Scape's engine has it (entity collision; rune-server 699367, research/MOVEMENT.md §4):
 * an NPC does not step onto a tile another NPC or a player stands on, a player walks through NPCs, and leaving a
 * tile clears it even when someone else still stands there, which is how NPCs come to stack. A big NPC checks every
 * tile it steps onto, so it cannot squeeze through a gap a goblin walks through, steps diagonally where it has room
 * (as live OSRS's big NPCs do), and comes up beside its target rather than on top of it. Walls of crates in Falador's park make the geometry known.
 */
describe('who stands where', () => {
    const CRATE = 357;
    // A corridor one tile wide, running north
    const CORRIDOR_X = 2960;
    const CORRIDOR_SOUTH = 3376;
    // A wall of trees running east and west with a one-tile gap
    const GAP = { x: 2964, y: 3386 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const self = () => scene.world.findPlayer(scene.username)!;
    const at = (npc: Npc) => ({ x: npc.position.x, y: npc.position.y });

    let heldBehind = { x: 0, y: 0 };
    let playerOnTheGoblinsTile = false;
    let stacked = false;
    let scorpionThroughTheGap = false;
    let goblinThroughTheGap = false;
    let scorpionOnThePlayer = false;
    let scorpionBeside = false;
    let scorpionSteppedDiagonally = false;

    const fight = (npc: Npc) => startCombat(npc, self(), npcStrategy(npc));

    beforeAll(async () => {
        scene = await Scene.create({ seed: 53 });
        for (let y = CORRIDOR_SOUTH - 1; y <= CORRIDOR_SOUTH + 8; y++) {
            scene.spawnObject({ id: CRATE, at: { x: CORRIDOR_X - 1, y } });
            scene.spawnObject({ id: CRATE, at: { x: CORRIDOR_X + 1, y } });
        }
        for (let x = GAP.x - 2; x <= GAP.x + 4; x++) {
            if (x !== GAP.x) {
                scene.spawnObject({ id: CRATE, at: { x, y: GAP.y } });
            }
        }
        scene.placePlayer({ at: { x: CORRIDOR_X, y: CORRIDOR_SOUTH + 5, level: 0 }, skills: { hitpoints: 99, defence: 99 } });
        ({ player, time } = await scene.begin());
        const world = scene.world;

        // An idle goblin in the corridor, and one behind it that sets on the player
        const idle = await world.spawnNpc('rs:goblin', new Position(CORRIDOR_X, CORRIDOR_SOUTH + 2, 0), 'NORTH', 0);
        const chaser = await world.spawnNpc('rs:goblin', new Position(CORRIDOR_X, CORRIDOR_SOUTH, 0), 'NORTH', 8);
        fight(chaser);
        await time.advance(6);
        heldBehind = at(chaser);

        // The player walks onto the idle goblin's tile and back off it: the tile is clear for the chaser
        await player.walkTo(CORRIDOR_X, CORRIDOR_SOUTH + 2);
        for (let tick = 0; tick < 6; tick++) {
            await time.advance(1);
            playerOnTheGoblinsTile ||= self().position.equals(idle.position);
        }
        await player.walkTo(CORRIDOR_X, CORRIDOR_SOUTH + 5);
        for (let tick = 0; tick < 10; tick++) {
            await time.advance(1);
            stacked ||= chaser.position.equals(idle.position);
        }
        chaser.despawn();
        idle.despawn();

        // A scorpion two tiles square, and then a goblin, south of the gap, the player north of it
        self().teleport(new Position(GAP.x, GAP.y + 4, 0));
        const scorpion = await world.spawnNpc('rs:scorpion', new Position(GAP.x, GAP.y - 5, 0), 'NORTH', 8);
        fight(scorpion);
        for (let tick = 0; tick < 15; tick++) {
            await time.advance(1);
            scorpionThroughTheGap ||= scorpion.position.y >= GAP.y;
        }
        scorpion.despawn();
        const goblin = await world.spawnNpc('rs:goblin', new Position(GAP.x, GAP.y - 5, 0), 'NORTH', 8);
        fight(goblin);
        for (let tick = 0; tick < 15; tick++) {
            await time.advance(1);
            goblinThroughTheGap ||= goblin.position.y > GAP.y;
        }
        goblin.despawn();

        // A scorpion coming at the player from the west on open ground
        const target = new Position(2956, 3382, 0);
        self().teleport(target);
        const westerner = await world.spawnNpc('rs:scorpion', new Position(target.x - 6, target.y, 0), 'EAST', 8);
        fight(westerner);
        for (let tick = 0; tick < 12; tick++) {
            await time.advance(1);
            const { x, y } = westerner.position;
            scorpionOnThePlayer ||= target.x >= x && target.x <= x + 1 && target.y >= y && target.y <= y + 1;
        }
        const { x, y } = westerner.position;
        scorpionBeside = x + 1 === target.x - 1 && target.y >= y && target.y <= y + 1;
        westerner.despawn();

        // And one from the south-west, off both axes, in a clear strip of the park
        const northEast = new Position(2966, 3382, 0);
        self().teleport(northEast);
        const southWesterner = await world.spawnNpc('rs:scorpion', new Position(2962, 3376, 0), 'NORTH', 8);
        fight(southWesterner);
        let last = southWesterner.position.copy();
        for (let tick = 0; tick < 8; tick++) {
            await time.advance(1);
            const now = southWesterner.position;
            scorpionSteppedDiagonally ||= Math.abs(now.x - last.x) === 1 && Math.abs(now.y - last.y) === 1;
            last = now.copy();
        }
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('holds a chasing goblin behind another in a corridor', () => {
        expect(heldBehind).toEqual({ x: CORRIDOR_X, y: CORRIDOR_SOUTH + 1 });
    });

    it('lets the player walk through a goblin', () => {
        expect(playerOnTheGoblinsTile).toBe(true);
    });

    it('stacks the goblins once the player has walked off the idle one, clearing its tile', () => {
        expect(stacked).toBe(true);
    });

    it('keeps a scorpion two tiles square south of a one-tile gap a goblin walks through', () => {
        expect(scorpionThroughTheGap).toBe(false);
        expect(goblinThroughTheGap).toBe(true);
    });

    it('steps a scorpion diagonally where it has room, as OSRS steps its big NPCs', () => {
        expect(scorpionSteppedDiagonally).toBe(true);
    });

    it('brings a scorpion up from the west beside the player, never on top of them', () => {
        expect(scorpionOnThePlayer).toBe(false);
        expect(scorpionBeside).toBe(true);
    });
});

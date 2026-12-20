import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A red click and a yellow click on a walking Hans. Talk-to (red) is an interaction: the player routes to him,
 * keeps after him as he walks (planning again on the route's last leg, as chase-replan shows), and stops beside him,
 * never on his tile, and talks. Walk here on his tile (yellow), picked from the menu over him, is a walk to that
 * tile: the player ends on it whether or not he is still there, and does not talk. Hans walks a tile a tick east
 * across open ground east of Lumbridge.
 */

/** Open ground east of Lumbridge, as chase-replan uses. */
const MAN = { x: 3256, y: 3270 };
const PLAYER = { x: 3253, y: 3266 };
const WALK_TO = { x: MAN.x + 5, y: MAN.y };

/**
 * Hans is moved a tile east each tick for the first ticks, as a walk would move him: his own plugin keeps him from
 * taking steps a scene queues, and the chase sees only where he stands.
 */
const walkOn = (man: Npc): void => {
    if (man.position.x < WALK_TO.x) {
        man.teleport(new Position(man.position.x + 1, MAN.y, 0));
    }
};

const setUp = async (seed: number): Promise<{ scene: Scene; man: Npc; player: PlayerChannel; time: Lockstep }> => {
    const scene = await Scene.create({ seed });
    scene.placePlayer({ at: PLAYER });
    const man = await scene.spawnNpc('rs:hans', MAN);
    const { player, time } = await scene.begin();
    await time.advance(2);
    return { scene, man, player, time };
};

describe('a red click on walking Hans: Talk-to', () => {
    let besideAtTheEnd = false;
    let everOnHisTile = false;
    let talking = false;

    beforeAll(async () => {
        const { scene, man, player, time } = await setUp(95);
        try {
            const me = scene.world.findPlayer(scene.username)!;
            const ref = (await player.look(8)).entities.find(entity => entity.type === 'npc' && entity.index === man.worldIndex)!.ref;
            await player.click(ref, 'Talk-to');
            for (let tick = 0; tick < 25 && !talking; tick++) {
                walkOn(man);
                await time.advance(1);
                everOnHisTile ||= me.position.x === man.position.x && me.position.y === man.position.y;
                const look = await player.look(0);
                talking = look.interfaces.chatbox !== null || look.interfaces.dialogue !== null;
            }
            besideAtTheEnd = Math.abs(me.position.x - man.position.x) + Math.abs(me.position.y - man.position.y) === 1;
        } finally {
            await scene.destroy();
        }
    }, 180_000);

    it('gets to him and talks', () => {
        expect(talking).toBe(true);
    });

    it('stops beside him, square on', () => {
        expect(besideAtTheEnd).toBe(true);
    });

    it('never stands on his tile', () => {
        expect(everOnHisTile).toBe(false);
    });
});

describe('a yellow click on walking Hans: Walk here on his tile', () => {
    let clickedTile = { x: 0, y: 0 };
    let endedAt = { x: 0, y: 0 };
    let manAt = { x: 0, y: 0 };
    let talking = false;

    beforeAll(async () => {
        const { scene, man, player, time } = await setUp(96);
        try {
            const me = scene.world.findPlayer(scene.username)!;
            // His tile is clicked while he stands on it; he walks on as the player sets off. The client finds the tile
            // under the mouse at its next frame, so he is not moved from under the mouse before that
            clickedTile = { x: man.position.x, y: man.position.y };
            // Walk here, picked from the menu over him: his own options come first
            await player.click(`tile:${clickedTile.x},${clickedTile.y}`, 'Walk here');
            for (let tick = 0; tick < 20; tick++) {
                walkOn(man);
                await time.advance(1);
                const look = await player.look(0);
                talking ||= look.interfaces.chatbox !== null || look.interfaces.dialogue !== null;
            }
            endedAt = { x: me.position.x, y: me.position.y };
            manAt = { x: man.position.x, y: man.position.y };
        } finally {
            await scene.destroy();
        }
    }, 180_000);

    it('ends on the tile clicked, though he has walked on', () => {
        expect(endedAt).toEqual(clickedTile);
        expect(manAt).not.toEqual(clickedTile);
    });

    it('does not talk to him', () => {
        expect(talking).toBe(false);
    });
});

import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import type { Look, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Something that cannot be reached is walked as near to as the player can get, and "I can't reach that!" comes on
 * the tick they stand there with nowhere further to go, as 2004Scape's engine has it (rsmod's alternative route, and
 * the message in processInteraction). A tree ringed by eight others, and Hans ringed the same way, on open ground in
 * Falador's park: the nearest the player can get is the tile two south of each. It used to answer an object at once,
 * where the player stood, and an NPC after ten ticks of standing still.
 */
describe('something that cannot be reached', () => {
    const TREE = 1276;
    const START = { x: 2965, y: 3374 };
    const TARGET_TREE = { x: 2965, y: 3382 };
    const HANS = { x: 2970, y: 3382 };
    const CANT_REACH = "I can't reach that!";

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    interface Outcome {
        /** Where the player stood when the message came, and whether they had stepped that tick. */
        at: { x: number; y: number };
        steppedThatTick: boolean;
        /** Ticks from the click to the message; -1 if it never came. */
        ticks: number;
    }

    const ring = (centre: { x: number; y: number }, withCentre: boolean): void => {
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                if (withCentre || dx !== 0 || dy !== 0) {
                    scene.world.globalInstance.spawnGameObject({
                        objectId: TREE,
                        x: centre.x + dx,
                        y: centre.y + dy,
                        level: 0,
                        type: 10,
                        orientation: 0,
                    } as LandscapeObject);
                }
            }
        }
    };

    const clickAndWait = async (ref: string, option: string): Promise<Outcome> => {
        await player.click(ref, option);
        let last = (await player.look(0)).self.position;
        for (let tick = 1; tick <= 30; tick++) {
            const { observations } = await time.advance(1);
            const look: Look = await player.look(0);
            const said = observations.some(
                o => o.type === 'message.ReceiveChatboxMessage' && (o as { message?: unknown }).message === CANT_REACH,
            );
            const stepped = look.self.position.x !== last.x || look.self.position.y !== last.y;
            if (said) {
                return { at: look.self.position, steppedThatTick: stepped, ticks: tick };
            }
            last = look.self.position;
        }
        return { at: last, steppedThatTick: false, ticks: -1 };
    };

    let tree: Outcome;
    let hans: Outcome;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 51 });
        scene.placePlayer({ at: { ...START, level: 0 }, inventory: [1351] });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        ring(TARGET_TREE, true);
        await scene.world.spawnNpc('rs:hans', new Position(HANS.x, HANS.y, 0), 'SOUTH');
        ring(HANS, false);
        await time.advance(3);

        const treeView = (await player.look(12)).entities.find(
            e => e.type === 'object' && e.at.x === TARGET_TREE.x && e.at.y === TARGET_TREE.y,
        );
        tree = await clickAndWait(treeView!.ref, 'Chop down');

        scene.world.findPlayer(scene.username)!.teleport(new Position(HANS.x, START.y, 0));
        await time.advance(3);
        const hansView = (await player.look(12)).entities.find(e => e.type === 'npc' && e.at.x === HANS.x && e.at.y === HANS.y);
        hans = await clickAndWait(hansView!.ref, 'Talk-to');
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('walks as near to a tree it cannot reach as it can, then says so there', () => {
        expect(tree.at).toEqual({ x: TARGET_TREE.x, y: TARGET_TREE.y - 2 });
        expect(tree.steppedThatTick).toBe(false);
    });

    it('does the same for an NPC it cannot reach', () => {
        expect(hans.at).toEqual({ x: HANS.x, y: HANS.y - 2 });
        expect(hans.steppedThatTick).toBe(false);
    });

    it('says so on the tick after the last step, not later', () => {
        // Six steps north from eight away, read on the tick after the click, then the message the tick after that
        expect(tree.ticks).toBeLessThanOrEqual(9);
        expect(hans.ticks).toBeLessThanOrEqual(9);
    });
});

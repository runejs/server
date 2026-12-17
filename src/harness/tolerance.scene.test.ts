import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { TOLERANCE_TICKS } from '@plugins/combat/core/tolerance';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Aggression tolerance (OSRS's rule; 2004scape has none): a player who has spent ten minutes in an area is left alone
 * by the aggressive knight there, even beside it, until they leave their tolerance regions and come back.
 */
describe('an aggressive black knight and a player who stays ten minutes', () => {
    const PLAYER = { x: 3222, y: 3218 };
    // Eight tiles east: beyond the knight's hunt radius of five, within the player's regions of ten
    const KNIGHT = { x: 3230, y: 3218 };
    const BESIDE = { x: 3229, y: 3218 };
    // Eighteen tiles from where the regions were set: out of both
    const AWAY = { x: 3240, y: 3218 };
    const CHECK_TICKS = 10;

    let scene: Scene;
    let time: Lockstep;
    let knight: Npc;
    let attackedWhenTolerated: boolean;
    let attackedAfterLeaving: boolean;

    const me = () => scene.world.findPlayer(scene.username)!;
    const goTo = async (tile: { x: number; y: number }) => {
        me().teleport(new Position(tile.x, tile.y, 0));
        await time.advance(2);
    };
    const isAttacked = () => combatStateOf(knight).target === me();

    beforeAll(async () => {
        scene = await Scene.create({ seed: 71 });
        scene.placePlayer({ at: PLAYER, skills: { hitpoints: 99, defence: 99 }, settings: { autoRetaliateEnabled: false } });
        knight = await scene.spawnNpc('rs:black_knight_aggressive', KNIGHT, 'WEST', { respawn: false });
        ({ time } = await scene.begin());
        await time.advance(TOLERANCE_TICKS + 5);

        await goTo(BESIDE);
        await time.advance(CHECK_TICKS);
        attackedWhenTolerated = isAttacked();

        // Out of both regions, then back beside it: the ten minutes start over
        await goTo(AWAY);
        await goTo(BESIDE);
        await time.advance(CHECK_TICKS);
        attackedAfterLeaving = isAttacked();
    }, 900_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('leaves the player alone after ten minutes, even beside it', () => {
        expect(attackedWhenTolerated).toBe(false);
    });

    it('attacks again once the player has left the area and come back', () => {
        expect(attackedAfterLeaving).toBe(true);
    });
});

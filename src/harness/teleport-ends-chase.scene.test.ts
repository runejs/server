import { Position } from '@engine/world/position';
import { Scene } from './scene';

/**
 * A player teleported while going after an NPC leaves it behind: they stay where the teleport put them and do not
 * path back, whether they were walking up to talk or chasing to attack. An NPC's teleport already worked so
 * (Actor.teleport); a player's cleared only the walk, and the interaction planned the way back on its next turn.
 * Open ground east of Lumbridge: the NPC eight tiles north of the player, the teleport six tiles south of where they
 * start, well within a route's reach of the NPC.
 */
const START = { x: 3255, y: 3272 };
const NPC_AT = { x: 3255, y: 3280 };
const TELEPORTED_TO = { x: 3255, y: 3266 };

describe.each([
    ['talk to', 'rs:hans', 'Talk-to'],
    ['attack', 'rs:goblin', 'Attack'],
])('a player teleported while going to %s an NPC', (_name, npcKey, option) => {
    let movedBeforeTheTeleport = false;
    const after: Array<{ x: number; y: number }> = [];
    let stillInteracting = true;

    beforeAll(async () => {
        const scene = await Scene.create({ seed: 53 });
        scene.placePlayer({ at: START, settings: { autoRetaliateEnabled: false } });
        await scene.spawnNpc(npcKey, NPC_AT);
        const { player, time } = await scene.begin();
        try {
            const me = scene.world.findPlayer(scene.username)!;
            await time.advance(1);
            const npc = (await player.look(10)).entities.find(
                entity => entity.type === 'npc' && entity.at.x === NPC_AT.x && entity.at.y === NPC_AT.y,
            )!;
            await player.click(npc.ref, option);
            await time.advance(2);
            movedBeforeTheTeleport = me.position.y > START.y;

            me.teleport(new Position(TELEPORTED_TO.x, TELEPORTED_TO.y, 0));
            for (let tick = 0; tick < 8; tick++) {
                await time.advance(1);
                after.push({ x: me.position.x, y: me.position.y });
            }
            stillInteracting = me.interaction.active;
        } finally {
            await scene.destroy();
        }
    }, 180_000);

    it('was on the way when teleported', () => {
        expect(movedBeforeTheTeleport).toBe(true);
    });

    it('stays where the teleport put them, and goes after the NPC no more', () => {
        expect(after.every(at => at.x === TELEPORTED_TO.x && at.y === TELEPORTED_TO.y)).toBe(true);
        expect(stillInteracting).toBe(false);
    });
});

import { activeWorld } from '@engine/world';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Examining an NPC and an object through the client, which once answered nothing: a goblin says 2004scape's "An ugly
 * green creature.", and an object in view says what the examine data has for it.
 */
const PLAYER = { x: 3222, y: 3218 };
const GOBLIN_TILE = { x: 3223, y: 3218 };

const messages = (observations: Observation[]): string[] =>
    observations
        .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
        .map(observation => String(observation.message));

describe('examining an NPC and an object', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let goblinIndex: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 61 });
        scene.placePlayer({ at: PLAYER });
        goblinIndex = (await scene.spawnNpc('rs:goblin', GOBLIN_TILE, 'WEST', { respawn: false })).worldIndex;
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("tells the player what a goblin is, in 2004scape's words", async () => {
        const goblin = (await player.look(4)).entities.find(entity => entity.type === 'npc' && entity.index === goblinIndex)!;
        await player.click(goblin.ref, 'Examine');
        expect(messages((await time.advance(2)).observations)).toContain('An ugly green creature.');
    });

    it('tells the player what an object in view is', async () => {
        // Near enough to be on screen
        const object = (await player.look(3)).entities.find(
            entity => entity.type === 'object' && entity.id !== undefined && activeWorld.examine.getObject(entity.id!),
        )!;
        expect(object).toBeDefined();
        await player.click(object.ref, 'Examine');
        expect(messages((await time.advance(2)).observations)).toContain(activeWorld.examine.getObject(object.id!));
    });
});

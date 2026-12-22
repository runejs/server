import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * The Grand Tree's gnome banker (166) talks as every banker does (Lost City 377 files him with them, category
 * bank_teller), and opens the bank (review npc-talk-coverage.md).
 */
describe('the gnome banker', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let banker: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 84 });
        banker = await scene.spawnNpc('rs:gnome_banker', { x: 3224, y: 3220 }, 'WEST');
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("greets the player as a banker and opens the player's bank", async () => {
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === banker.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        const said = await talkThrough(player, time, ["I'd like to access my bank account, please."]);
        await time.advance(2);
        expect(said).toContain('Good day, how may I help you?');
        expect(self().interfaceState.screenWidget).not.toBeNull();
    });
});

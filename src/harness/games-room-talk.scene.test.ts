import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** The two who serve in the Burthorpe Games Room tell of its games, and go back to their questions after each answer. */
describe('the Burthorpe Games Room', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};

    const talkTo = async (key: string, choices: string[]): Promise<string> => {
        scene.world.findPlayer(scene.username)!.interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(14)).entities.find(entity => entity.type === 'npc' && entity.index === npcs[key].worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        return talkThrough(player, time, choices);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 487 });
        npcs['rs:sam'] = await scene.spawnNpc('rs:sam', { x: 3219, y: 3216 }, 'SOUTH');
        npcs['rs:rachael'] = await scene.spawnNpc('rs:rachael', { x: 3224, y: 3216 }, 'SOUTH');
        scene.placePlayer({ at: { x: 3221, y: 3219 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ['rs:sam', 'Welcome to the Burthorpe Games Rooms!'],
        ['rs:rachael', 'Welcome to the Games Zone!'],
    ])('has %s welcome the player and answer one question after another', async (key, welcome) => {
        const said = await talkTo(key, ['What games can I play?', 'Runelink?', 'Can I buy a drink please?']);
        expect(said).toContain(welcome);
        expect(said).toContain('Yup, you have to get four runes in a row.');
        expect(said).toContain("I'm afraid I don't sell drinks.");
    });
});

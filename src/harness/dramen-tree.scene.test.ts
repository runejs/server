import { findItem } from '@engine/config/config-handler';
import { Scene } from './scene';
import { talkThrough } from './talk';

/** The Dramen tree refuses a player whom Lost City has not sent to it, whatever their axe and level. */
it('the Dramen tree is not chopped before Lost City', async () => {
    const scene = await Scene.create({ seed: 93 });
    scene.spawnObject({ id: 1292, at: { x: 3222, y: 3221 } });
    scene.placePlayer({ at: { x: 3222, y: 3219 }, skills: { woodcutting: 99 }, inventory: [findItem('rs:rune_axe')!.gameId] });
    const { player, time } = await scene.begin();
    const tree = (await player.look(6)).entities.find(entity => entity.type === 'object' && entity.id === 1292)!;
    await player.click(tree.ref, 'Chop down');
    const said = await talkThrough(player, time, [], 30);
    await time.advance(12);
    const server = scene.world.findPlayer(scene.username)!;
    const branches = server.inventory.amount(findItem('rs:dramen_branch')!.gameId);
    await scene.destroy();
    expect(said).toContain('The tree seems to have a ominous aura to it.');
    expect(said).toContain('You do not feel like chopping it down.');
    expect(branches).toBe(0);
}, 240_000);

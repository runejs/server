import { findItem } from '@engine/config/config-handler';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A knife used on a web cuts it, one try in two (objects/webs: the hook takes any item and judges it). A hook that
 * names no items applies to every item: since hooks name items by key, one that named none matched none, and the
 * web answered "Nothing interesting happens." to a knife.
 */
describe('a knife used on a web', () => {
    const IN_THE_HOUSE = { x: 3091, y: 3957 };
    const HOUSE_WEB = { x: 3092, y: 3957 };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 71 });
        scene.placePlayer({ at: IN_THE_HOUSE, skills: { hitpoints: 99 }, inventory: [findItem('rs:knife')!.gameId] });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('cuts it', async () => {
        const said: string[] = [];
        for (let tries = 0; tries < 30 && !said.includes('You slash the web apart.'); tries++) {
            const web = (await player.look(3)).entities.find(
                entity => entity.type === 'object' && entity.name === 'Web' && entity.at.x === HOUSE_WEB.x && entity.at.y === HOUSE_WEB.y,
            );
            if (!web) {
                break;
            }
            await player.click('item:0', 'Use');
            await player.click(web.ref);
            const { observations } = await time.advance(3);
            said.push(...observations.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message)));
        }
        expect(said).not.toContain('Nothing interesting happens.');
        expect(said).toContain('You slash the web apart.');
    });
});

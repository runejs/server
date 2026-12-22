import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';

/** "He's not too talkative" (Jagex, October 2006): Varrock's smith has one piece of advice, and gives nothing. */
describe('the Master Smithing Tutor', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    const clickHim = async (): Promise<void> => {
        const smith = activeWorld.npcList.find((npc): npc is Npc => npc?.key === 'rs:master_smithing_tutor')!;
        self().teleport(new Position(smith.position.x, smith.position.y - 1, 0));
        await time.advance(3);
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.id === smith.id)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        await time.advance(1);
        // He wanders: as long as the walk to him takes, and the tick he answers in
        for (let tick = 0; tick < 10 && self().interaction.active; tick++) {
            await time.advance(1);
        }
        await time.advance(1);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 115 });
        scene.placePlayer({ at: { x: 3187, y: 3420 } });
        ({ player, time } = await scene.begin());
        await time.advance(3);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has nothing to say to a beginner', async () => {
        await clickHim();
        expect((await player.look(0)).chat.map(line => line.text)).toContain('Nothing interesting happens.');
        expect(await new Conversation(player, time).text()).toEqual([]);
    });

    it('advises who smiths well, and gives no hammer', async () => {
        self().skills.addExp('smithing', self().skills.getExpForLevel(29));
        await clickHim();
        const said = (await new Conversation(player, time).through([])).join(' ');
        expect(said).toContain('Any advice for an advanced smith?');
        expect(said).toContain('good old reliable iron');
        expect(self().inventory.has(gameId('rs:hammer'))).toBe(false);
    });
});

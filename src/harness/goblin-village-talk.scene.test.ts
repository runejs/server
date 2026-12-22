import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';

/** The armed goblins of Goblin Village swear by their general's colour. */
describe('the armed goblins', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 94 });
        await scene.spawnNpc('rs:goblin_red_with_sprear', { x: 3221, y: 3219 }, 'SOUTH');
        await scene.spawnNpc('rs:goblin_green_with_sprear', { x: 3223, y: 3219 }, 'SOUTH');
        scene.placePlayer({ at: { x: 3222, y: 3217 } });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        [299, 'Why is red best?', ['Red armour best!', 'Cos General Bentnoze says so, and he bigger than me.']],
        [298, 'Why is green best?', ['Green armour best.', 'I forgot now, but General Wartface says it is. So it must be.']],
    ])(
        'goblin %i answers "%s"',
        async (id, question, lines) => {
            const goblin = (await player.look(8)).entities.find(entity => entity.type === 'npc' && entity.id === id)!;
            await player.click(goblin.ref, 'Talk-to');
            const said = await talkThrough(player, time, [question], 60);
            lines.forEach(line => expect(said).toContain(line));
        },
        120_000,
    );
});

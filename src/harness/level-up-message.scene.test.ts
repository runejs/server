import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * The level-up line takes "an" before a skill that starts with a vowel and "a" before the rest, as LC 377's
 * levelup.dbrow writes each: "Congratulations, you just advanced an agility level.", "…a strength level.".
 */
describe.each([
    ['agility', 'an'],
    ['attack', 'an'],
    ['strength', 'a'],
])('levelling %s', (skill, article) => {
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 389 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 10 } });
        const { time } = await scene.begin();
        scene.world.findPlayer(scene.username)!.skills.addExp(skill as 'agility', 100);
        seen = (await time.advance(3)).observations;
    }, 120_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(`says "${article} ${skill} level"`, () => {
        const said = seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
        expect(said).toContain(`Congratulations, you just advanced ${article} ${skill} level.`);
    });
});

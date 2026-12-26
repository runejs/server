import { Skill } from '@engine/world/actor/skills';
import { rockFor } from '@plugins/skills/mining/rocks';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { quester } from './util/quester';
import { trainedTo } from './util/trained-to';

/**
 * Doric's Quest by what a film of 7 September 2006 (umCTXiw4hZ0) shows of its first talk, where dorics-quest.scene does not: all that
 * Doric may be asked and answered, word for word; and the iron, for a miner of level 15 (tip.it, 12 March 2006).
 */
describe("Doric's Quest as it was", () => {
    const DORIC = 'rs:doric';
    const stage = () => q.me().getQuest('rs:dorics_quest').progress;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1744, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 2951, y: 3451 } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('3 to 5: five things to say to him, his anvils, and the two answers', async () => {
        const said = await q.talksTo(DORIC, ['I wanted to use your anvils.', 'No, hitting rocks is for the boring people, sorry.']);
        for (const line of [
            'Hello traveller, what brings you to my humble smithy?',
            'I want to use your whetstone.',
            'Mind your own business, shortstuff!',
            'I was just checking out the landscape.',
            'What do you make here?',
            'My anvils get enough work with my own use. I make pickaxes, and it takes a lot of hard work. If you could get me some more materials, then I could let you use them.',
            'Yes, I will get you the materials.',
        ]) {
            expect(said).toContain(line);
        }
        expect(stage()).toBe(0);
    }, 180_000);

    it('6 and 7: what he needs, the pickaxe, and where to find those', async () => {
        const said = await q.talksTo(DORIC, [
            'I wanted to use your anvils.',
            'Yes, I will get you the materials.',
            'Where can I find those?',
        ]);
        expect(said).toContain(
            'Clay is what I use more than anything, to make casts. Could you get me 6 clay, 4 copper ore, and 2 iron ore, please? I could pay a little, and let you use my anvils. Take this pickaxe with you just in case you need it.',
        );
        expect(said).toContain("Certainly, I'll be right back!");
        expect(said).toContain("You'll be able to find all those ores in the rocks just inside the Dwarven Mine.");
        expect(q.held('rs:bronze_pickaxe')).toBe(1);
        expect(stage()).toBe(10);
    }, 180_000);

    it('8: iron wants Mining 15', async () => {
        await q.goTo({ x: 2981, y: 3234 });
        const rock = (await player.look(8)).entities.find(({ type, id }) => type === 'object' && rockFor(id ?? 0)?.ore === 'rs:iron_ore')!;
        trainedTo(q.me(), Skill.MINING, 14);
        await clickInView(player, time, rock.ref, 'Mine');
        expect(await talkThrough(player, time)).toContain('You need a Mining level of 15 to mine this rock.');
        trainedTo(q.me(), Skill.MINING, 15);
        await clickInView(player, time, rock.ref, 'Mine');
        await q.until(() => q.held('rs:iron_ore') === 1, 200);
        expect(q.held('rs:iron_ore')).toBe(1);
    }, 300_000);
});

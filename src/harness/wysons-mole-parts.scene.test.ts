import { WYSONS_NEST_CONTENTS } from '@plugins/skills/woodcutting/birds-nest.constants';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { quester } from './util/quester';

/**
 * The Giant Mole's claws and skins brought to Wyson in Falador's park, by clicks: he sees them, trades each for a bird's nest (tip.it,
 * October 2006), and his nests of seeds are searched.
 */
describe('mole parts for Wyson', () => {
    const WYSON = 'rs:wyson_the_gardener';
    const NESTS = ['rs:bird_nest', 'rs:birds_nest_ring', 'rs:birds_nest_empty'];
    const SEES_THEM =
        "If I'm not mistaken, you've got some body parts from a big mole there! I'll trade it for bird nests if ye likes. Or was ye wantin' some woad leaves instead?";
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;
    const nests = (): number => NESTS.reduce((sum, nest) => sum + q.held(nest), 0);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 7413, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3027, y: 3378 } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('are not spoken of to one who has none', async () => {
        const said = await q.talksTo(WYSON, ["Sorry, but I'm not interested."]);
        expect(said).toContain("I'm the head gardener around here.");
        expect(said).not.toContain('mole parts');
    }, 180_000);

    it('are seen at once, and kept by one who is not interested or wants woad leaves', async () => {
        q.give({ 'rs:mole_claw': 1, 'rs:mole_skin': 3, 'rs:coins': 15 });
        expect(await q.talksTo(WYSON, ["Sorry, but I'm not interested."])).toContain(SEES_THEM);
        await q.talksTo(WYSON, ['Yes please, I need woad leaves.', 'How about 15 coins?']);
        expect(q.held('rs:woad_leaf')).toBe(1);
        expect([q.held('rs:mole_claw'), q.held('rs:mole_skin'), nests()]).toEqual([1, 3, 0]);
    }, 300_000);

    it('go for a nest each', async () => {
        await q.talksTo(WYSON, ['Okay, I will trade the mole parts.']);
        expect([q.held('rs:mole_claw'), q.held('rs:mole_skin'), nests()]).toEqual([0, 0, 4]);
    }, 180_000);

    it('and a nest of his seeds is searched', async () => {
        q.me().inventory.clear();
        q.give({ 'rs:bird_nest': 1 });
        await q.clicksItem('rs:bird_nest', 'Search');
        const told = await q.told(3);
        expect(q.held('rs:bird_nest')).toBe(0);
        expect(q.held('rs:birds_nest_empty')).toBe(1);
        const found = WYSONS_NEST_CONTENTS.filter(({ item }) => q.held(item) > 0);
        expect(found).toHaveLength(1);
        expect(q.held(found[0].item)).toBe(found[0].amount ?? 1);
        expect(told.some(line => line.startsWith('You take ') && line.endsWith(" out of the bird's nest."))).toBe(true);
    }, 120_000);
});

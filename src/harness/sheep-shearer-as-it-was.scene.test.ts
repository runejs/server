import { gameId } from '@engine/config/item-keys';
import { Scene } from './scene';
import { Walker } from './util/walker/walker';

/**
 * Sheep Shearer as two films show it between its beginning and its end, on foot: eQEYx8hwA_I (7 October 2005) and rMVyZP5Y4xQ (24 June
 * 2007), with tip.it's walkthrough of 8 August 2005 and the RuneScape wiki of 8 September 2006. The lesson for one who can do nothing, The
 * Thing and the pay are in sheep-shearer.scene.
 */
describe('Sheep Shearer, as it was', () => {
    const QUEST = 'rs:sheep_shearer';
    /** What grazes in Fred's field: with their wool and without it. The Thing is neither. */
    const WOOLLY = [43, 1763, 1765];
    const SHORN = [42, 1762, 1764];
    const SPINNING = 459;
    const WOOL_TEN_AT_A_TIME = 98;
    const GOT_AWAY = 'The sheep manages to get away from you!';

    let scene: Scene;
    let walker: Walker;

    /** One of them, whichever of their looks is about. */
    const shear = async (looks: number[]): Promise<void> => {
        for (const look of looks) {
            if (await walker.seen(look, 'npc')) {
                await walker.useOn('rs:shears', look, 'npc', { quiet: 2 });
                return;
            }
        }
        await walker.step(5);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 42, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 3212, y: 3246 },
            inventory: [{ itemId: gameId('rs:coins'), amount: 40 }],
            settings: { runEnabled: true },
        });
        const { player, time } = await scene.begin();
        walker = new Walker(scene, player, time);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('gets shears at the general store, or in the hay field north-west of the farm', async () => {
        await walker.buy(/^Shop/, 'rs:shears');
        await walker.go(3153, 3304, 1);
        await walker.take('rs:shears');
        expect(walker.count('rs:shears')).toBe(2);
    }, 240_000);

    it('is asked by Fred for twenty balls of wool, and may know how to spin', async () => {
        await walker.go(3190, 3273, 1);
        const said = await walker.talk('Fred the Farmer', [
            "I'm looking for a quest.",
            'Yes okay. I can do that.',
            "Err. No, I don't know actually.",
            "I'm something of an expert actually!",
        ]);
        expect(said.slice(0, 5)).toEqual([
            "Fred the Farmer What are you doing on my land? You're not the one who keeps leaving all my gates open and letting out all my sheep, are you?",
            "I'm looking for a quest. | I'm looking for something to kill. | I'm lost.",
            "Harness I'm looking for a quest.",
            "Fred the Farmer You're after a quest, you say? Actually, I could do with a bit of help.",
            "Fred the Farmer My sheep are getting mighty woolly. I'd be much obliged if you could shear them. And while you're at it, spin the wool for me too.",
        ]);
        expect(said).toContain("Yes okay. I can do that. | That doesn't sound a very exciting quest. | What do you mean, The Thing?");
        expect(said).toContain('Fred the Farmer Good! Now one more thing, do you actually know how to shear a sheep?');
        expect(said.slice(-3)).toEqual([
            "Harness I'm something of an expert actually!",
            'Fred the Farmer Well you can stop grinning and get to work then.',
            "Fred the Farmer I'm not paying you by the hour!",
        ]);
        expect(walker.me.getQuest(QUEST).progress).toBe(1);
    }, 180_000);

    it('shears sheep that get away at times, and none twice', async () => {
        await walker.go(3199, 3268, 1);
        for (let tries = 0; tries < 60 && !(walker.count('rs:wool') >= 2 && walker.chat.includes(GOT_AWAY)); tries++) {
            await shear(WOOLLY);
        }
        expect(walker.count('rs:wool')).toBeGreaterThanOrEqual(2);
        expect(walker.chat).toContain('You get some wool.');
        expect(walker.chat).toContain(GOT_AWAY);
        const wool = walker.count('rs:wool');
        for (let tries = 0; tries < 30 && !walker.chat.includes('This sheep has already been shorn.'); tries++) {
            await shear(SHORN);
        }
        expect(walker.chat).toContain('This sheep has already been shorn.');
        expect(walker.count('rs:wool')).toBe(wool);
    }, 300_000);

    it('spins the wool one floor up in the castle, and brings fewer than twenty', async () => {
        const wool = walker.count('rs:wool');
        await walker.go(3206, 3209);
        await walker.climb('Climb-up', { x: 3204, y: 3207 });
        await walker.go(3209, 3213, 1);
        while (walker.count('rs:wool') > 0) {
            await walker.use('Spinning wheel', 'Spin', { quiet: 1 });
            await walker.window();
            await walker.press(SPINNING, WOOL_TEN_AT_A_TIME);
            await walker.outcome([], 5);
        }
        expect(walker.count('rs:ball_of_wool')).toBe(wool);
        await walker.climb('Climb-down', { x: 3204, y: 3207 });
        await walker.go(3190, 3273, 1);
        expect(await walker.talk('Fred the Farmer')).toEqual([
            'Fred the Farmer How are you doing getting those balls of wool?',
            'Harness I have some.',
            "Fred the Farmer Give 'em here then.",
            `You give Fred ${wool} balls of wool.`,
            "Harness That's all I've got so far.",
            `Fred the Farmer I need ${20 - wool} more before I can pay you.`,
            "Harness Ok I'll work on it.",
        ]);
        expect(walker.count('rs:ball_of_wool')).toBe(0);
    }, 300_000);
});

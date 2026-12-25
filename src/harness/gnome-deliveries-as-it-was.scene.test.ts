import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { deliveriesOf } from '@plugins/minigames/gnome-restaurant/orders';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Walker } from './util/walker/walker';

/**
 * The gnome restaurant's deliveries as Jagex's Knowledge Base has them (article 2745, archived 13 August 2006), where gnome-deliveries.scene
 * does not show it: an easy order, a logout on the way, a second token, and the tips one uses.
 */
describe("the gnome restaurant's deliveries, as they were", () => {
    const GIANNE = /^Gianne jnr/i;
    const ACROSS_HIS_TABLE = new Position(2442, 3502, 1);
    const BY_THE_GLIDER = new Position(2465, 3501, 3);
    const TRAINED = { cooking: 7, cocktails: 6 };
    const TOKEN = 'rs:reward_token:9474';
    const BOX = 'rs:aluft_aloft_box';
    const POD = 'rs:grand_seed_pod';
    const EASY = `I think I'll warm up with an easy one.`;
    const DEEP_IN_THE_WILDERNESS = new Position(3100, 3800, 0);

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;

    const self = () => walker.me;
    const deliveries = () => deliveriesOf(self());
    const goTo = async (at: Position) => {
        self().teleport(at);
        await walker.step(3);
    };
    const carries = async (...keys: string[]) => {
        self().inventory.clear();
        keys.forEach(key => self().giveItem(gameId(key)));
        await walker.step();
    };
    const takesAnEasyOne = async () => {
        await goTo(ACROSS_HIS_TABLE);
        await walker.talk(GIANNE, [EASY, `Easy-peasy! I'll get started.`]);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 48, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: { x: ACROSS_HIS_TABLE.x, y: ACROSS_HIS_TABLE.y, level: 1 },
            skills: { cooking: 45, farming: 20, hitpoints: 60, defence: 60 },
            settings: { autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        self().savedMetadata.gnomeTraining = TRAINED;
        deliveries().told = true;
        await walker.step(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    // Whatever the one before left undone
    beforeEach(async () => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        delete deliveries().order;
        await walker.step();
    });

    it('bring one credit and coins for an easy one', async () => {
        await takesAnEasyOne();
        const order = deliveries().order!;
        expect([order.kind, walker.count(BOX)]).toEqual(['easy', 1]);
        // To the pilot at the top of the tree, whoever had called
        order.customer = 'rs:captain_errdo';
        await carries(BOX, order.dish);
        await goTo(BY_THE_GLIDER);
        const said = await walker.talk('Captain Errdo');
        expect(said.join(' ')).toMatch(/You are given .*coins.* as a tip/);
        expect(deliveries().credits).toBe(1);
        expect(walker.count('rs:coins')).toBeGreaterThan(0);
        expect(deliveries().order).toBeUndefined();
    }, 300_000);

    it('run on while one is logged out', async () => {
        await takesAnEasyOne();
        // Its last moment passes while they are away
        deliveries().order!.until = Date.now();
        await scene.relog(time);
        await walker.step(8);
        expect((await walker.outcome()).join(' ')).toContain('Your delivery is too late!');
        expect([deliveries().order, walker.count(BOX)]).toEqual([undefined, 0]);
    }, 300_000);

    it('give one token at a time, however many credits there are', async () => {
        await carries(TOKEN);
        deliveries().credits = 36;
        await goTo(ACROSS_HIS_TABLE);
        await walker.talk(GIANNE, [EASY, `I don't think I can complete this one.`, `Yes I'm sure.`]);
        expect(walker.count(TOKEN)).toBe(1);
        await carries();
        await walker.talk(GIANNE, ['No I already know.']);
        expect(walker.count(TOKEN)).toBe(1);
    }, 300_000);

    it('tip a cake of mint for half of the energy to run', async () => {
        await carries('rs:mint_cake');
        self().setRunEnergy(2_000);
        await walker.item('rs:mint_cake', 'Eat');
        await walker.step(2);
        expect(self().runEnergy).toBeGreaterThanOrEqual(7_000);
        expect(self().runEnergy).toBeLessThan(7_200);
        expect(walker.count('rs:mint_cake')).toBe(0);
    }, 120_000);

    it('tip seed pods, each of which takes five Farming levels more, and none works deep in the Wilderness', async () => {
        await carries(POD, POD, POD);
        for (let pods = 0; pods < 2; pods++) {
            // Levels come back by themselves, one at a time: the lowest it stood at is what the pod left
            const before = self().skills.farming.level;
            let lowest = before;
            await walker.item(POD, 'Squash');
            for (let tick = 0; tick < 8; tick++) {
                await walker.step();
                lowest = Math.min(lowest, self().skills.farming.level);
            }
            expect([self().position.key, before - lowest]).toEqual([new Position(2465, 3495, 0).key, 5]);
        }
        await goTo(DEEP_IN_THE_WILDERNESS);
        for (const use of ['Squash', 'Launch']) {
            await walker.item(POD, use);
            await walker.step(4);
            expect(walker.chat.slice(-1)).toEqual(["You can't use this teleport after level 30 wilderness."]);
        }
        expect(walker.count(POD)).toBe(1);
    }, 240_000);
});

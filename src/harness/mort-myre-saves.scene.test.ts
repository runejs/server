import type { Player } from '@engine/world/actor/player/player';
import { stageOf } from '@plugins/quests/nature-spirit/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { told } from './util/told';
import { Walker } from './util/walker/walker';

/**
 * Mort Myre's gate to whoever was saved behind it before Nature Spirit came: nobody is shut in, and nobody who has begun the Haunted Mine or
 * Shades of Mort'ton is shut out; whoever has begun neither has Drezel to ask, and gets in by his word.
 */
describe("Mort Myre's gate to those who were behind it before Drezel kept it", () => {
    const PLAY = 600_000;
    const IN_THE_SWAMP = { x: 3444, y: 3450 };
    const INSIDE = [3444, 3455] as const;
    const OUTSIDE = [3444, 3460] as const;
    const TURNED_AWAY = 'All persons wishing to enter must see Drezel.';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;

    const me = (): Player => walker.me;
    const begins = async (quests: Record<string, number | 'complete'>): Promise<void> => {
        scene = await Scene.create({ seed: 309, leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: IN_THE_SWAMP,
            skills: { hitpoints: 99, defence: 80 },
            quests: { 'rs:priest_in_peril': 'complete', ...quests },
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
    };
    /** To the gate and against it, as somebody goes who means to go in. */
    const triesToGoIn = async (): Promise<string> => {
        const { y } = walker.at;
        expect(y).toBeGreaterThanOrEqual(3458);
        const boxes = await walker.use('Gate', 'Open', { near: { x: 3444, y: 3457 } });
        return boxes.join(' ');
    };

    afterEach(async () => {
        await scene?.destroy();
    });

    it.each([
        ['in the middle of the Haunted Mine', { 'rs:haunted_mine': 3 }],
        ["in the middle of Shades of Mort'ton", { 'rs:shades_of_mortton': 50 }],
        ['with the Haunted Mine behind them', { 'rs:haunted_mine': 'complete' }],
    ] as [string, Record<string, number | 'complete'>][])(
        'lets one %s out and in again, though they never asked Drezel',
        async (_, quests) => {
            await begins(quests);
            const lines = told(me());
            await walker.go(...OUTSIDE);
            expect(lines).toContain('You skip gladly out of murky Mort Myre.');
            expect(await triesToGoIn()).not.toContain(TURNED_AWAY);
            expect(walker.at.y).toBeLessThanOrEqual(3457);
            expect(stageOf(me())).toBe(0);
        },
        PLAY,
    );

    it(
        'lets one who has begun nothing there out, and in again by the quest alone',
        async () => {
            await begins({});
            await walker.go(...INSIDE);
            await walker.go(...OUTSIDE);
            expect(await triesToGoIn()).toContain(TURNED_AWAY);
            expect(walker.at.y).toBeGreaterThanOrEqual(3458);
            me().setQuestProgress('rs:nature_spirit', 5);
            expect(await triesToGoIn()).not.toContain(TURNED_AWAY);
            expect([walker.at.y <= 3457, stageOf(me())]).toEqual([true, 10]);
        },
        PLAY,
    );
});

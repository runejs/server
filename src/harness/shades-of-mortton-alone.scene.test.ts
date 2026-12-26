import { gameId } from '@engine/config/item-keys';
import { Stage, setStage, update } from '@plugins/quests/shades-of-mortton/stages';
import { WHOLE } from '@plugins/quests/shades-of-mortton/temple/strength';
import { isWhole, repairStateOf, templeIn } from '@plugins/quests/shades-of-mortton/temple/temple';
import { serverConfig } from '@server/game/game-server';
import { Scene } from './scene';
import { Walker } from './util/walker/walker';

/**
 * What one builder alone comes to at Mort'ton's temple, with all its shades about: by the sources, for whom it takes a team (tip.it, 22 August
 * 2006), nothing; and with the hands the server's config can give them, all of it.
 */
describe("Mort'ton's temple, by one alone", () => {
    const PLAY = 1_800_000;
    /** Ten minutes and a half. */
    const TICKS = 1050;
    /** Always whichever piece stands lowest, as somebody would who walks round it. */
    const lowest = (heights: number[]): number => heights.indexOf(Math.min(...heights));
    const PIECES = [
        [3505, 3314],
        [3504, 3315],
        [3504, 3316],
        [3504, 3317],
        [3505, 3318],
        [3506, 3318],
        [3507, 3318],
        [3508, 3317],
        [3508, 3316],
        [3508, 3315],
        [3507, 3314],
        [3504, 3314],
        [3504, 3318],
        [3508, 3318],
        [3508, 3314],
    ];

    afterEach(() => {
        serverConfig.templeBuilderHands = undefined;
    });

    it.each([
        { crafting: 20, hands: 1, isBuilt: false },
        { crafting: 60, hands: 1, isBuilt: false },
        { crafting: 20, hands: 15, isBuilt: true },
        { crafting: 60, hands: 15, isBuilt: true },
    ])(
        'at Crafting $crafting, counting for $hands: whole $isBuilt',
        async ({ crafting, hands, isBuilt }) => {
            serverConfig.templeBuilderHands = hands;
            const scene = await Scene.create({ seed: crafting + hands, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
            scene.placePlayer({
                at: { x: 3506, y: 3312 },
                skills: { attack: 60, strength: 60, defence: 99, hitpoints: 99, crafting },
                settings: { autoRetaliateEnabled: false },
                inventory: ['rs:hammer'].map(gameId),
            });
            const { player, time } = await scene.begin();
            const walker = new Walker(scene, player, time);
            const { instance } = walker.me;
            setStage(walker.me, Stage.knowsOfTemple);
            const from = walker.me.tickQueue.currentTick;
            const ticks = (): number => walker.me.tickQueue.currentTick - from;
            let best = 0;
            let wholeAfter = 0;
            while (ticks() < TICKS && !wholeAfter) {
                const { heights } = templeIn(instance);
                const place = heights.every(height => height === 0) ? 0 : lowest(heights);
                const [x, y] = PIECES[place];
                update(walker.me, { resources: 15_000 });
                walker.me.skills.hitpoints.level = 99;
                await walker.use(/wall/i, 'Repair', { near: { x, y }, quiet: 3 }).catch(() => walker.step());
                for (let tick = 0; tick < 24 && templeIn(instance).heights[place] < WHOLE; tick++) {
                    await walker.step();
                    best = Math.max(best, repairStateOf(instance));
                    if (isWhole(instance)) {
                        wholeAfter = ticks();
                        break;
                    }
                }
            }
            process.stdout.write(`ALONE crafting ${crafting}, hands ${hands}: best ${best}%, whole after ${wholeAfter || 'never'}\n`);
            await scene.destroy();
            expect(wholeAfter > 0).toBe(isBuilt);
        },
        PLAY,
    );
});

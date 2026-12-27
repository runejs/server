import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { Stage, setStage, update } from '@plugins/quests/shades-of-mortton/stages';
import { repairs } from '@plugins/quests/shades-of-mortton/temple/builders';
import { isInReach, isWhole, repairStateOf, templeIn } from '@plugins/quests/shades-of-mortton/temple/temple';
import { serverConfig } from '@server/game/game-server';
import { Scene } from './scene';
import { placeBystander } from './util/bystander';

/**
 * What one builder alone, and a few, come to at Mort'ton's temple with its shades about, of whom the swamp keeps all but four or five away:
 * by the sources it takes a team (tip.it, 22 August 2006). Here with the hands the server's config can give them, too. They build without a
 * pause, always at the piece that stands lowest, with their things filled up and nobody to fight for them: more than players do. The clicks
 * are shades-of-mortton's.
 */
describe("Mort'ton's temple, by one alone and by a few", () => {
    const PLAY = 1_800_000;
    /** Ten minutes and a half. */
    const TICKS = 1050;
    /** Each piece, by its place in the order of the temple's own list. */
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
    const STRIKES_WALL = 1284;
    const HAMMER = 'rs:hammer';
    const FLAMTAER = 'rs:flamtaer_hammer';
    /** The tile outside a piece. */
    const beside = ([x, y]: number[]): Position => new Position(x + Math.sign(x - 3506), y + Math.sign(y - 3316), 0);

    afterEach(() => {
        serverConfig.templeBuilderHands = undefined;
    });

    it.each([
        { crafting: 20, hammer: HAMMER, builders: 1, hands: 1 },
        { crafting: 60, hammer: HAMMER, builders: 1, hands: 1 },
        { crafting: 84, hammer: FLAMTAER, builders: 1, hands: 1 },
        { crafting: 20, hammer: HAMMER, builders: 2, hands: 1 },
        { crafting: 20, hammer: HAMMER, builders: 3, hands: 1 },
        { crafting: 20, hammer: HAMMER, builders: 4, hands: 1 },
        { crafting: 60, hammer: HAMMER, builders: 2, hands: 1 },
        { crafting: 84, hammer: FLAMTAER, builders: 2, hands: 1 },
        { crafting: 20, hammer: HAMMER, builders: 1, hands: 15 },
        { crafting: 60, hammer: HAMMER, builders: 1, hands: 15 },
    ])(
        '$builders at Crafting $crafting with $hammer, each counting for $hands',
        async ({ crafting, hammer, builders, hands }) => {
            const scene = await Scene.create({ seed: crafting, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
            serverConfig.templeBuilderHands = hands;
            const [first] = PIECES.map(beside);
            scene.placePlayer({
                at: first,
                skills: { defence: 99, hitpoints: 99, crafting },
                settings: { autoRetaliateEnabled: false },
                inventory: [gameId(hammer)],
            });
            const { time } = await scene.begin();
            const me = scene.world.findPlayer(scene.username)!;
            const all: Player[] = [me];
            for (let nth = 2; nth <= builders; nth++) {
                const { player } = await placeBystander(scene.world, `builder${nth}`, first);
                // With its experience: a level above that is a boost, which wears off, and at 19 nobody builds
                player.skills.setExp('crafting', player.skills.getExpForLevel(crafting));
                player.skills.setLevel('crafting', crafting);
                player.giveItem({ itemId: gameId(hammer), amount: 1 });
                all.push(player);
            }
            all.forEach(builder => setStage(builder, Stage.knowsOfTemple));
            const { instance } = me;
            const at = new Map<Player, number>();
            /** Has each go to the lowest piece that nobody else is at, once their own is as high as it will get. */
            const sendThem = (): void => {
                const { heights } = templeIn(instance);
                for (const builder of all) {
                    const others = all.filter(other => other !== builder).map(other => at.get(other));
                    const free = heights.map((height, place) => ({ height, place })).filter(({ place }) => !others.includes(place));
                    const { place, height } = free.reduce((low, each) => (each.height < low.height ? each : low));
                    const mine = at.get(builder);
                    if (mine === undefined || heights[mine] > height) {
                        at.set(builder, place);
                        builder.teleport(beside(PIECES[place]));
                    }
                    // Clicked anew: a try falls when it is due all the same
                    builder.interrupt('interaction');
                    const [x, y] = PIECES[at.get(builder)!];
                    void repairs({ player: builder, object: { x, y, level: 0 } } as Parameters<typeof repairs>[0]);
                }
            };
            const loars = scene.world.npcList.filter(npc => npc?.exists && npc.key.startsWith('rs:loar_'));
            let blows = 0;
            for (const loar of loars) {
                const plays = loar.playAnimation.bind(loar);
                loar.playAnimation = ((animation: number) => {
                    blows += animation === STRIKES_WALL ? 1 : 0;
                    return plays(animation);
                }) as typeof loar.playAnimation;
            }
            /** The siege, a hundred ticks to an entry: blows, and how many shades are up near the walls at its end. */
            const siege: string[] = [];
            let best = 0;
            let tick = 0;
            for (; tick < TICKS && !isWhole(instance); tick++) {
                for (const builder of all) {
                    update(builder, { resources: 15_000 });
                    builder.skills.hitpoints.level = 99;
                }
                if (tick % 4 === 0) {
                    sendThem();
                }
                await time.advance(1);
                best = Math.max(best, repairStateOf(instance));
                if (tick % 100 === 99) {
                    const there = loars.filter(({ key, position }) => key === 'rs:loar_shade' && isInReach(position)).length;
                    siege.push(`${blows}/${there}`);
                    blows = 0;
                }
            }
            const whole = isWhole(instance);
            process.stdout.write(
                `TEMPLE ${builders} at ${crafting}, ${hammer}, hands ${hands}: best ${best}%, ${whole ? `whole after ${tick} ticks` : 'never whole'}; of ${loars.length} loars, blows/there: ${siege.join(' ')}\n`,
            );
            await scene.destroy();
            // With as many hands as a team it is built, whatever comes; and by a novice alone it is not
            if (hands === 15 || (crafting === 20 && builders === 1)) {
                expect(whole).toBe(hands === 15);
            }
        },
        PLAY,
    );
});

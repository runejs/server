import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { leadsTo } from './util/leads-to';
import { shortcutUser } from './util/use-shortcut';

type Tile = [x: number, y: number, level?: number];
/** What the client shows of the player in one tick. */
interface Shown {
    at: string;
    animation?: number;
    sounds: number[];
}

/**
 * The ways in that `npm run ways:check` found shut, each walked in from outside, on to somebody who lives there, and out
 * again: the Fremennik Slayer Dungeon, the wyverns' cavern, the Goblin Cave, Golrie's cellar, the dungeon under the Wilderness
 * Agility course, the Dark Warriors' Fortress, the rocks round the Agility Pyramid, and the houses whose ladder, stairs or door
 * did nothing, the Dark Wizards' Tower, the Rogues' Castle and Witchaven's old ruin. Nobody is put inside.
 */
describe('the ways in that were shut', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let user: ReturnType<typeof shortcutUser>;
    let shown: Shown[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 118 });
        const skills = { agility: 99, hitpoints: 99, defence: 99, attack: 99, strength: 99 };
        scene.placePlayer({ at: { x: 2790, y: 3615 }, skills });
        await scene.spawnNpc('rs:wizard_frumscone', { x: 2588, y: 9489 });
        ({ player, time } = await scene.begin());
        user = shortcutUser(scene, player, time);
        const advance = time.advance.bind(time);
        time.advance = async (ticks = 1) => {
            let result = await advance(1);
            for (let tick = 1; ; tick++) {
                const seen = result.observations as Array<{ type: string; id?: number; soundId?: number }>;
                const { position, level } = (await player.look(0)).self;
                shown.push({
                    at: `${position.x},${position.y},${level}`,
                    animation: seen.find(o => o.type === 'self.animation' && o.id !== -1)?.id,
                    sounds: seen.filter(o => o.type === 'message.PlaySound').map(o => o.soundId!),
                });
                if (tick >= ticks) {
                    return result;
                }
                result = await advance(1);
            }
        };
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const tileOf = ([x, y, level = 0]: Tile) => `${x},${y},${level}`;

    /**
     * Clicks a way, and gives what was shown from the tick the player got to it on: to the tile they left it from, or to `from`
     * when the way itself takes them on from there.
     */
    const take = async (objectId: number, at: [number, number], option: string, to: Tile, from?: Tile): Promise<Shown[]> => {
        shown = [];
        await user.use(objectId, at, option);
        for (let tick = 0; tick < 40 && user.where() !== tileOf(to); tick++) {
            await time.advance(1);
        }
        expect([objectId, user.where()]).toEqual([objectId, tileOf(to)]);
        await time.advance(3);
        const beside = from ? tileOf(from) : shown[shown.findIndex(each => each.at === tileOf(to)) - 1].at;
        const arrived = shown.findIndex(each => each.at === beside);
        expect([objectId, arrived]).not.toEqual([objectId, -1]);
        return shown.slice(arrived);
    };
    /** Ticks from arriving until the player is on that tile, or plays that animation. */
    const until = (seen: Shown[], what: Tile | number) =>
        seen.findIndex(each => (typeof what === 'number' ? each.animation === what : each.at === tileOf(what)));

    /** That a player can walk from where they stand to where one of those who live there stands (data/config/npc-spawns). */
    const leadsOnTo = (x: number, y: number) => {
        const { position, instance } = user.self();
        expect([x, y, leadsTo(instance, [position.x, position.y], [x, y], position.level)]).toEqual([x, y, true]);
    };

    it('go into the Fremennik Slayer Dungeon and out', async () => {
        await user.put([2788, 3616]);
        const entered = await take(4499, [2797, 3614], 'Enter', [2808, 10002]);
        expect(until(entered, [2808, 10002])).toBe(1);
        leadsOnTo(2784, 9998);
        await player.walkTo(2803, 10002);
        await time.advance(5);
        await take(4500, [2809, 10001], 'Enter', [2796, 3615]);
    });

    it('go into the cavern of the skeletal wyverns and out', async () => {
        await user.put([3053, 9569]);
        const entered = await take(10596, [3055, 9560], 'Enter', [3056, 9555]);
        expect(until(entered, [3056, 9555])).toBe(1);
        leadsOnTo(3033, 9554);
        await player.walkTo(3056, 9552);
        await time.advance(4);
        user.seen.messages.length = 0;
        await take(10595, [3055, 9556], 'Enter', [3056, 9562]);
        expect(user.seen.messages).toContain('You leave the icy cavern.');
    });

    it('crawl into the Goblin Cave, and climb out over the mud', async () => {
        await user.put([2614, 3389]);
        const crawled = await take(2, [2622, 3392], 'Enter', [2620, 9797], [2622, 3391]);
        expect([until(crawled, [2623, 3391]), until(crawled, 2796), until(crawled, [2620, 9797])]).toEqual([2, 6, 7]);
        expect(crawled[6].sounds).toContain(2454);
        leadsOnTo(2580, 9825);
        await player.walkTo(2617, 9801);
        await time.advance(4);
        shown = [];
        await user.use(13, [2621, 9796], 'Climb-over');
        for (let tick = 0; tick < 20 && user.where() !== '2623,3391,0'; tick++) {
            await time.advance(1);
        }
        expect(user.where()).toBe('2623,3391,0');
        expect(until(shown, [2623, 3391]) - until(shown, 828)).toBe(1);
    });

    it("climb down into Golrie's cellar and up", async () => {
        await user.put([2529, 3156]);
        const climbed = await take(5250, [2533, 3155], 'Climb-down', [2532, 9555]);
        expect([until(climbed, 827), until(climbed, [2532, 9555])]).toEqual([2, 3]);
        leadsOnTo(2519, 9561);
        await player.walkTo(2531, 9558);
        await time.advance(4);
        await user.use(1757, [2533, 9555], 'Climb-up');
        await time.advance(8);
        expect(user.self().position.y).toBeLessThan(3200);
    });

    it('climb down under the Wilderness Agility course and up', async () => {
        await user.put([3005, 3958]);
        const climbed = await take(14758, [3005, 3963], 'Climb-down', [3005, 10362]);
        expect([until(climbed, 827), until(climbed, [3005, 10362])]).toEqual([2, 3]);
        leadsOnTo(3003, 10347);
        await player.walkTo(3003, 10360);
        await time.advance(3);
        await take(1755, [3005, 10363], 'Climb-up', [3005, 3962]);
    });

    it("climb a tower of the Dark Warriors' Fortress to the top and down again", async () => {
        await user.put([3017, 3631]);
        // The fortress's own door, and the tower's
        await user.use(14752, [3021, 3631], 'Open');
        await time.advance(6);
        await player.walkTo(3024, 3629);
        await time.advance(8);
        await user.use(14749, [3023, 3627], 'Open');
        await time.advance(5);
        const climb = async (objectId: number, option: string, level: number) => {
            await user.use(objectId, [3022, 3625], option);
            for (let tick = 0; tick < 20 && user.self().position.level !== level; tick++) {
                await time.advance(1);
            }
            expect([option, user.self().position.level]).toEqual([option, level]);
            await time.advance(2);
        };
        await climb(14745, 'Climb-up', 1);
        leadsOnTo(3022, 3624);
        await climb(14747, 'Climb-up', 2);
        await climb(14747, 'Climb-up', 3);
        await climb(14746, 'Climb-down', 2);
        await climb(14747, 'Climb-down', 1);
        await climb(14747, 'Climb-down', 0);
    });

    it.each([
        ['a house in Yanille', [2595, 3104], [2597, 3107], 1747, 18322],
        ['a house in Nardah', [3403, 2925], [3403, 2927], 10493, 10494],
    ] as const)('climb up in %s and down again', async (_, from, at, up, down) => {
        await user.put([...from]);
        await user.use(up, [...at], 'Climb-up');
        await time.advance(12);
        expect([up, user.self().position.level]).toEqual([up, 1]);
        await user.use(down, [...at], 'Climb-down');
        await time.advance(8);
        expect([down, user.self().position.level]).toEqual([down, 0]);
    });

    it("climb the stairs of Nardah's mayor and come down again", async () => {
        await user.put([3441, 2914]);
        const up = await take(10525, [3446, 2911], 'Climb-up', [3449, 2911, 1]);
        expect(until(up, [3449, 2911, 1])).toBe(2);
        await player.walkTo(3446, 2910);
        await time.advance(5);
        const down = await take(10526, [3447, 2911], 'Climb-down', [3445, 2911]);
        expect(until(down, [3445, 2911])).toBe(2);
    });

    it("open the Exam Centre's door, and walk through the house and out at the other", async () => {
        await user.put([3350, 3341]);
        shown = [];
        await user.use(17316, [3352, 3337], 'Open');
        await time.advance(10);
        const opened = shown.findIndex(({ sounds }) => sounds.includes(62));
        expect(opened - shown.findIndex(each => each.at === '3352,3338,0')).toBe(1);
        await player.walkTo(3352, 3335);
        await time.advance(6);
        expect(user.where()).toBe('3352,3335,0');
        await user.use(17316, [3357, 3344], 'Open');
        await time.advance(18);
        await player.walkTo(3354, 3346);
        await time.advance(10);
        expect(user.where()).toBe('3354,3346,0');
    });

    it("climb the Dark Wizards' Tower to the top and down again", async () => {
        await user.put([2909, 3338]);
        const up = await take(11888, [2907, 3334], 'Climb-up', [2908, 3336, 1]);
        expect(until(up, [2908, 3336, 1])).toBeLessThanOrEqual(2);
        await take(11889, [2907, 3334], 'Climb-up', [2908, 3336, 2]);
        await take(11890, [2908, 3335], 'Climb-down', [2909, 3335, 1]);
        await take(11889, [2907, 3334], 'Climb-down', [2909, 3335]);
    });

    it("climb the Rogues' Castle's four floors and down again", async () => {
        await user.put([3284, 3935]);
        await user.use(14749, [3283, 3935], 'Open');
        await time.advance(5);
        await take(14735, [3280, 3936], 'Climb-up', [3282, 3936, 1]);
        await take(14736, [3280, 3936], 'Climb-up', [3282, 3936, 2]);
        await take(14736, [3280, 3936], 'Climb-up', [3282, 3936, 3]);
        await take(14737, [3281, 3936], 'Climb-down', [3281, 3935, 2]);
        await take(14736, [3280, 3936], 'Climb-down', [3281, 3935, 1]);
        await take(14736, [3280, 3936], 'Climb-down', [3281, 3935]);
    });

    it('climb into the old ruin at Witchaven, on to the hobgoblins, and out', async () => {
        await user.put([2700, 3286]);
        const down = await take(18266, [2696, 3283], 'Climb-down', [2696, 9684]);
        expect(until(down, [2696, 9684])).toBe(2);
        leadsOnTo(2694, 9687);
        await player.walkTo(2697, 9688);
        await time.advance(5);
        await take(18427, [2696, 9682], 'Climb-up', [2697, 3283]);
    });

    it("go down the stairs deep in Yanille's dungeon and come back", async () => {
        await user.put([2620, 9494]);
        await take(1728, [2620, 9497], 'Climb-down', [2620, 9566]);
        await time.advance(3);
        await take(1729, [2620, 9562], 'Climb-up', [2621, 9496]);
    });

    it("are not through the cage of Wizard Frumscone's zombies, who tells a player so", async () => {
        await user.put([2592, 9487]);
        await user.use(2155, [2592, 9490], 'Open');
        await new Conversation(player, time).until('should be attacked from the other side of the fence.');
        expect(user.self().position.y).toBeLessThan(9490);
    });

    it("are not through the gate of Rellekka's mine: that is for Fremenniks", async () => {
        await user.put([2680, 3694]);
        user.seen.messages.length = 0;
        await user.use(4311, [2681, 3697], 'Open');
        await time.advance(10);
        expect(user.seen.messages).toContain('Only Fremenniks may pass this gate.');
        expect(user.self().position.y).toBeLessThanOrEqual(3697);

        const quest = user.self().getQuest('rs:the_fremennik_trials');
        quest.progress = 'complete';
        quest.complete = true;
        await take(4311, [2681, 3697], 'Open', [2681, 3698]);
        await time.advance(3);
        await take(4311, [2681, 3697], 'Open', [2681, 3697]);
    });

    it('scramble over the rocks to the foot of the Agility Pyramid, up its first steps, and all the way back', async () => {
        await user.put([3329, 2830]);
        const paid = async (way: () => Promise<Shown[]>): Promise<[Shown[], number]> => {
            const before = user.self().skills.agility.exp;
            const seen = await way();
            await time.advance(6);
            return [seen, user.self().skills.agility.exp - before];
        };
        const [west, westXp] = await paid(() => take(16535, [3335, 2828], 'Climb', [3338, 2828], [3334, 2828]));
        expect([until(west, [3335, 2828]), until(west, 740), until(west, [3338, 2828]), westXp]).toEqual([2, 4, 4, 0]);
        leadsOnTo(3344, 2827);
        const [east, eastXp] = await paid(() => take(16536, [3349, 2828], 'Climb', [3352, 2828], [3348, 2828]));
        expect([until(east, 740), until(east, [3352, 2828]), eastXp]).toEqual([3, 3, 5]);

        await user.use(10857, [3354, 2831], 'Climb-up');
        await time.advance(8);
        expect(user.self().position.level).toBe(1);
        await user.use(10858, [3354, 2831], 'Climb-down');
        await time.advance(8);
        expect(user.self().position.level).toBe(0);

        const [down, downXp] = await paid(() => take(16536, [3351, 2828], 'Climb', [3348, 2828], [3352, 2828]));
        expect([until(down, [3351, 2828]), until(down, [3348, 2828]), downXp]).toEqual([3, 6, 1]);
        const [out, outXp] = await paid(() => take(16535, [3337, 2828], 'Climb', [3334, 2828], [3338, 2828]));
        expect([until(out, [3337, 2828]), until(out, [3334, 2828]), outXp]).toEqual([3, 6, 1]);
    });
});

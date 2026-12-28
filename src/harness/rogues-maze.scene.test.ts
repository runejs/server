import { gameId } from '@engine/config/item-keys';
import { SeededRandomSource } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { beginRun, endRun, isInMaze, runOf } from '@plugins/minigames/rogues-maze/maze-run';
import { watch } from '@plugins/minigames/rogues-maze/maze-traps';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';

/**
 * The maze in the Rogues' Den (minigames/rogues-maze), as Jagex's Knowledge Base (article 1985) and the films of 2006 and 2007 have it:
 * in by Brian's leave and with nothing but his jewel, through it on foot to the safes, and out again by whatever goes wrong.
 */
type Tile = [x: number, y: number];
interface Leg {
    walk?: Tile;
    jump?: Tile;
    search?: { id: number; at: Tile };
    use?: { id: number; at: Tile; option: string; to: Tile };
}
const walk = (x: number, y: number): Leg => ({ walk: [x, y] });
/** A click on the ground beyond a pendulum: the player dives past it. */
const jump = (x: number, y: number): Leg => ({ jump: [x, y] });
const search = (id: number, x: number, y: number): Leg => ({ search: { id, at: [x, y] } });
const use = (id: number, x: number, y: number, option: string, toX: number, toY: number): Leg => ({
    use: { id, at: [x, y], option, to: [toX, toY] },
});

/** From the doorway to the safes by the two locked doors, every trap on the way searched: 30 levels of Agility and 24 of Thieving. */
const WAY: Leg[] = [
    walk(3056, 4993),
    walk(3055, 4993),
    search(7227, 3055, 4994),
    walk(3055, 4994),
    walk(3055, 4997),
    walk(3050, 4997),
    use(7251, 3049, 4997, 'Enter', 3048, 4997),
    walk(3045, 4997),
    walk(3045, 4999),
    walk(3043, 4999),
    jump(3039, 4999),
    walk(3039, 5001),
    walk(3037, 5001),
    walk(3037, 5002),
    walk(3026, 5002),
    walk(3026, 5001),
    walk(3024, 5001),
    use(7255, 3024, 5001, 'Open', 3023, 5001),
    walk(3021, 5001),
    walk(3021, 5002),
    walk(3018, 5002),
    walk(3018, 5003),
    walk(3017, 5003),
    search(7249, 3016, 5003),
    walk(3016, 5003),
    walk(3014, 5003),
    search(7227, 3013, 5003),
    walk(3013, 5003),
    search(7227, 3012, 5003),
    walk(3012, 5003),
    search(7227, 3011, 5003),
    walk(3011, 5003),
    search(7227, 3010, 5003),
    walk(3010, 5003),
    walk(3008, 5003),
    search(7227, 3007, 5003),
    walk(3007, 5003),
    walk(3006, 5003),
    search(7227, 3005, 5003),
    walk(3005, 5003),
    walk(3003, 5003),
    walk(3003, 5000),
    walk(2998, 5000),
    walk(2998, 5001),
    walk(2996, 5001),
    walk(2996, 5002),
    walk(2995, 5002),
    walk(2995, 5004),
    walk(2994, 5004),
    use(7240, 2993, 5004, 'Climb', 2988, 5004),
    walk(2987, 5004),
    walk(2987, 5001),
    walk(2980, 5001),
    walk(2980, 5002),
    walk(2979, 5002),
    walk(2979, 5004),
    walk(2971, 5004),
    walk(2971, 5005),
    walk(2963, 5005),
    walk(2963, 5010),
    walk(2962, 5010),
    walk(2962, 5014),
    walk(2961, 5014),
    walk(2961, 5015),
    walk(2960, 5015),
    walk(2960, 5024),
    walk(2958, 5024),
    jump(2958, 5028),
    walk(2958, 5030),
    use(7239, 2958, 5031, 'Climb', 2958, 5035),
    walk(2958, 5039),
    walk(2959, 5039),
    walk(2959, 5041),
    walk(2960, 5041),
    walk(2960, 5043),
    walk(2961, 5043),
    walk(2961, 5044),
    walk(2962, 5044),
    walk(2962, 5050),
    walk(2964, 5050),
    walk(2964, 5051),
    search(7228, 2965, 5052),
    walk(2964, 5052),
    walk(2964, 5053),
    search(7228, 2965, 5054),
    walk(2964, 5054),
    walk(2964, 5061),
    walk(2967, 5061),
    use(7246, 2967, 5061, 'Pick-lock', 2968, 5061),
    walk(2969, 5061),
    walk(2969, 5064),
    walk(2973, 5064),
    walk(2973, 5063),
    walk(2974, 5063),
    walk(2974, 5061),
    use(7251, 2974, 5060, 'Enter', 2974, 5059),
    walk(2974, 5045),
    walk(2977, 5045),
    walk(2977, 5044),
    walk(2979, 5044),
    walk(2979, 5045),
    walk(2983, 5045),
    walk(2983, 5046),
    walk(2984, 5046),
    walk(2984, 5057),
    walk(2987, 5057),
    walk(2987, 5058),
    walk(2989, 5058),
    use(7255, 2989, 5058, 'Open', 2990, 5058),
    walk(2991, 5058),
    walk(2991, 5067),
    walk(2992, 5067),
    search(7245, 2992, 5068),
    walk(2992, 5068),
    walk(2992, 5069),
    search(7245, 2992, 5070),
    walk(2992, 5070),
    walk(2992, 5071),
    search(7245, 2992, 5072),
    walk(2992, 5072),
    walk(2992, 5073),
    search(7245, 2992, 5074),
    walk(2992, 5074),
    walk(2992, 5079),
    walk(3000, 5079),
    walk(3000, 5068),
    walk(3001, 5068),
    walk(3001, 5067),
    walk(3013, 5067),
    walk(3013, 5064),
    walk(3014, 5064),
    walk(3014, 5063),
    walk(3015, 5063),
    walk(3015, 5062),
    walk(3016, 5062),
    walk(3016, 5061),
    walk(3017, 5061),
    walk(3017, 5060),
    walk(3028, 5060),
    walk(3028, 5055),
    jump(3028, 5051),
    jump(3028, 5047),
    walk(3028, 5046),
    walk(3021, 5046),
    walk(3021, 5047),
    walk(3019, 5047),
];
const IN: Tile = [3056, 4992];
const LOBBY: Tile = [3056, 4990];
const FLOOR = 'You triggered a floor trap!';
const WALL = 'You triggered a wall trap!';
const DISARMED = 'You temporarily disarm the trap!';
const LONGEST_LEG = 60;

describe("the Rogues' Den's maze", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let talk: Conversation;
    let dice: jest.SpyInstance;
    const said: string[] = [];
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = (): Tile => [self().position.x, self().position.y];
    const levels = () => [self().skills.getLevel('agility'), self().skills.getLevel('thieving')];
    const exp = () => [self().skills.agility.exp, self().skills.thieving.exp];
    const until = async (what: string, so: () => boolean, atMost = LONGEST_LEG): Promise<number> => {
        for (let ticks = 0; ticks <= atMost; ticks++) {
            if (so()) {
                return ticks;
            }
            await time.advance(1);
        }
        throw new Error(`waited ${atMost} ticks for ${what}: at ${at()}, told ${JSON.stringify(said.slice(-4))}`);
    };
    const standsAt = ([x, y]: Tile) => self().position.x === x && self().position.y === y;
    const click = async (id: number, [x, y]: Tile, option: string) => {
        const { entities } = await player.look(14);
        const thing = entities.find(e => e.type === 'object' && e.id === id && e.at.x === x && e.at.y === y);
        if (!thing) {
            throw new Error(`no ${id} at ${x},${y} in sight of ${at()}`);
        }
        await player.click(thing.ref, option).catch(() => clickInView(player, time, thing.ref, option));
    };
    const go = async (leg: Leg): Promise<void> => {
        const onto = leg.walk ?? leg.jump;
        if (onto) {
            const walk = await player.walkTo(...onto);
            const from = at();
            await until(`${onto}, clicked once from ${from}, the client's answer ${JSON.stringify(walk)}`, () => standsAt(onto));
            await until('the landing', () => !self().lock.has('cutscene'));
        } else if (leg.search) {
            const before = said.length;
            await click(leg.search.id, leg.search.at, 'Search');
            await until('the trap', () => said.slice(before).includes(DISARMED) && !self().lock.has('cutscene'));
        } else if (leg.use) {
            const { id, at, option, to } = leg.use;
            await click(id, at, option);
            await until(`the far side of ${id}`, () => standsAt(to) && !self().lock.has('cutscene'));
        }
    };
    /** Puts the player down in the maze, in the middle of a run. */
    const midRun = async ([x, y]: Tile, agility = 99, thieving = 99) => {
        endRun(self());
        self().inventory.clear();
        self().skills.setLevel('hitpoints', 99);
        self().giveItem('rs:mystic_jewel');
        beginRun(self());
        self().skills.setLevel('agility', agility);
        self().skills.setLevel('thieving', thieving);
        self().teleport(new Position(x, y, 1));
        void watch(self());
        await time.advance(3);
        said.length = 0;
    };
    const isOut = () => standsAt(LOBBY) && !runOf(self());
    const walkOn = async (...[x, y]: Tile) => void (await player.walkTo(x, y));

    beforeAll(async () => {
        scene = await Scene.create({ seed: 7256 });
        scene.placePlayer({
            at: { x: 3056, y: 4988, level: 1 },
            skills: { agility: 99, thieving: 99, hitpoints: 99, prayer: 60 },
            settings: { runEnabled: false },
        });
        await scene.spawnNpc('rs:brian_o_richard', { x: 3057, y: 4986, level: 1 });
        ({ player, time } = await scene.begin());
        talk = new Conversation(player, time);
        const { sendMessage } = self();
        self().sendMessage = ((line: string, ...rest: []) => {
            said.push(String(line));
            return sendMessage.call(self(), line, ...rest);
        }) as never;
        await time.advance(2);
    }, 180_000);

    beforeEach(() => {
        dice = jest.spyOn(SeededRandomSource.prototype, 'next').mockReturnValue(0);
    });

    afterEach(() => {
        dice.mockRestore();
    });

    afterAll(async () => {
        await scene?.destroy();
    });

    describe('is gone into', () => {
        const enter = () => click(7256, [3056, 4991], 'Open');
        const talkToBrian = async (...choices: string[]) => {
            const { entities } = await player.look(10);
            const brian = entities.find(({ type, id }) => type === 'npc' && id === 2266)!;
            await clickInView(player, time, brian.ref, 'Talk-to');
            return (await talk.through(choices)).join(' ');
        };

        it('by nobody Brian has not let in', async () => {
            await enter();
            expect((await talk.through([])).join(' ')).toContain("And where do you think you're going?");
            expect(at()[1]).toBeLessThan(4992);
        });

        it('by those he has given his jewel to, with nothing else on them', async () => {
            expect(await talkToBrian("Yes actually, what've you got?", 'Ok that sounds good!')).toContain('no cheating!');
            expect(self().inventory.has(gameId('rs:mystic_jewel'))).toBe(true);
            self().giveItem('rs:coins');
            await enter();
            expect((await talk.through([])).join(' ')).toContain("you're not allowed to take anything except that jewel in with you.");
            self().removeFirstItem('rs:coins');
            self().skills.setLevel('agility', 60);
            await enter();
            await until('the way in', () => standsAt(IN));
            // Their own levels again, and no prayer
            expect([...levels(), self().skills.getLevel('prayer')]).toEqual([99, 99, 0]);
        });
    });

    it('is walked through on foot, every trap searched, to the safes and their loot', async () => {
        const before = exp();
        for (const leg of WAY) {
            await go(leg);
        }
        expect(levels()).toEqual([69, 75]);
        said.length = 0;
        await click(7237, [3018, 5047], 'Crack');
        await until('the lobby', isOut);
        expect(said).toEqual(['You start cracking the safe.', 'You get some loot.']);
        expect((await talk.through([])).join(' ')).toMatch(/Amazing, you made it so far!.*288 Thieving Experience.*360 Agility Experience/);
        expect(exp().map((now, skill) => now - before[skill])).toEqual([360, 288]);
        expect(
            self()
                .inventory.items.filter(Boolean)
                .map(item => item!.itemId),
        ).toEqual([gameId('rs:rogue_kit')]);
        expect([...levels(), self().skills.getLevel('prayer')]).toEqual([99, 99, 60]);
    }, 900_000);

    it('gives nothing to one who springs the trap under a safe', async () => {
        await midRun([3019, 5047]);
        dice.mockReturnValueOnce(0.999);
        await click(7237, [3018, 5047], 'Crack');
        await until('the lobby', isOut);
        expect(said).toEqual(['You start cracking the safe.', 'You slip and trigger a trap!']);
        expect((await talk.through([])).join(' ')).toContain('Amazing, you made it so far!');
        expect(self().inventory.items.filter(Boolean)).toEqual([]);
    });

    it.each([
        ['spikes', [3055, 4993], [3055, 4994], FLOOR, [7227, 1111]],
        ['a tile that blows up', [3003, 5022], [3003, 5021], FLOOR, [7230, 2202]],
        ['a tile on a spring', [2992, 5067], [2992, 5068], FLOOR, [7245, 2207]],
        ['spikes in a wall', [2964, 5051], [2964, 5052], WALL, [7228, 2195]],
        ['gas', [3005, 5022], [3004, 5022], WALL, [7229, 2200]],
        ['a crusher', [3017, 5003], [3016, 5003], WALL, [7249, 2211]],
        ['the spinning blades', [2971, 5040], [2972, 5040], 'You were hit by the spinning blades!', undefined],
    ] as [string, Tile, Tile, string, [trap: number, moves: number] | undefined][])(
        'throws out whoever stands on or before %s',
        async (_trap, from, onto, line, springs) => {
            await midRun(from);
            const animates = jest.spyOn(WorldInstance.prototype, 'animateGameObject');
            await walkOn(...onto);
            const seen: Observation[] = [];
            for (let tick = 0; tick < LONGEST_LEG && !isOut(); tick++) {
                seen.push(...(await time.advance(1)).observations);
            }
            seen.push(...(await time.advance(1)).observations);
            expect(isOut()).toBe(true);
            expect(said).toEqual([line]);
            // In their own movement, each once
            const sprung = animates.mock.calls.map(([{ objectId }, moves]) => [objectId, moves]);
            animates.mockRestore();
            expect(sprung).toEqual(springs ? [springs] : []);
            // What the trap did to them is over: some of these movements hold a last picture with nobody on it
            const moved = seen.filter(({ type }) => type === 'self.animation').map(({ id }) => Number(id));
            expect(moved[0]).toBeGreaterThan(0);
            expect(moved[moved.length - 1]).toBe(-1);
            expect(await talk.through([])).toContain("Oh dear, you really didn't get very far did you?");
            expect(self().inventory.items.filter(Boolean)).toEqual([]);
        },
    );

    it('lets one run over a trap, but not stop on it', async () => {
        await midRun([2992, 5067]);
        self().settings.runEnabled = true;
        await walkOn(2992, 5069);
        await until('the tile beyond', () => standsAt([2992, 5069]));
        self().settings.runEnabled = false;
        await time.advance(3);
        expect([at(), said]).toEqual([[2992, 5069], []]);
    });

    it('arms a trap again that has been searched', async () => {
        await midRun([2992, 5067]);
        await go(search(7245, 2992, 5068));
        await go(walk(2992, 5068));
        await until('the lobby', isOut);
        expect(said).toEqual([DISARMED, FLOOR]);
        await talk.through([]);
    });

    it.each([
        ['a blade in the floor', [2967, 5017], [2971, 5017], [2970, 5017]],
        ['a blade in a wall', [2970, 5036], [2970, 5041], [2970, 5040]],
        ['a saw', [3025, 5017], [3029, 5017], [3028, 5017]],
        ['a pendulum', [3052, 5019], [3052, 5014], [3052, 5015]],
    ] as [string, Tile, Tile, Tile][])('is jumped past at %s, for three levels of Agility', async (_what, from, towards, lands) => {
        await midRun(from);
        await walkOn(...towards);
        // Whichever lane the client takes, along the way they were going
        const along = from[0] === lands[0] ? 1 : 0;
        await until('the far side', () => at()[along] === lands[along] && !self().lock.has('cutscene'));
        // The dive ends what they were about: they lie there
        await time.advance(2);
        expect([at()[along], levels()]).toEqual([lands[along], [96, 99]]);
    });

    it('throws out whoever has too little Agility left, and pays those who came past the first pendulum', async () => {
        await midRun([3043, 4998], 5, 99);
        const before = exp()[0];
        await walkOn(3038, 4998);
        await until('the far side', () => at()[0] === 3039 && !self().lock.has('cutscene'));
        await walkOn(3044, 4998);
        await until('the lobby', isOut);
        expect(said).toEqual(["You don't have enough Agility skill left!"]);
        expect((await talk.through([])).join(' ')).toMatch(
            /you didn't make it nearly as far as others have.*0 Thieving Experience.*2 Agility/,
        );
        expect(exp()[0] - before).toBe(2);
    });

    it('has bars and locks that throw out whoever has too little left, and holds that cost one each', async () => {
        await midRun([3050, 4997], 4, 99);
        await click(7251, [3049, 4997], 'Enter');
        await until('the lobby', isOut);
        expect(said).toEqual(["You don't have enough Agility skill left!"]);
        await talk.through([]);
        await midRun([3025, 4997], 99, 9);
        await click(7246, [3024, 4997], 'Pick-lock');
        await until('the lobby', isOut);
        expect(said).toEqual(["You don't have enough Thieving skill left!"]);
        await talk.through([]);
        await midRun([2982, 5087]);
        await go(use(7240, 2983, 5087, 'Climb', 2991, 5087));
        expect(levels()).toEqual([92, 99]);
        await go(use(7240, 2990, 5090, 'Climb', 2982, 5090));
        expect(levels()).toEqual([85, 99]);
    });

    it('has grills that open one way, and locks for a thief of 80', async () => {
        await midRun([3023, 5001]);
        await click(7255, [3024, 5001], 'Open');
        await time.advance(4);
        expect(at()).toEqual([3023, 5001]);
        const { exp: was } = self().skills.thieving;
        self().skills.setExp('thieving', self().skills.getExpForLevel(79));
        await midRun([3025, 4997]);
        await click(7246, [3024, 4997], 'Pick-lock');
        await until('the line', () => said.length > 0);
        self().skills.setExp('thieving', was);
        expect(said).toEqual(['You need a Thieving level of at least 80 to pick this lock.']);
    });

    it('gives up the run of whoever goes up to the viewing gallery, and lets them out from there', async () => {
        await midRun([3057, 5002]);
        await click(7222, [3057, 5003], 'Open');
        await until('the door', () => !runOf(self()));
        await time.advance(3);
        await click(7220, [3057, 5004], 'Enter');
        await until('the gallery', () => standsAt([3057, 5006]));
        await time.advance(3);
        await click(7221, [3057, 5005], 'Climb-Down');
        await until('the lobby', () => standsAt(LOBBY));
    });

    it('is left by the jewel at any time', async () => {
        await midRun([2958, 5040]);
        await player.click(`item:${self().inventory.findIndex(gameId('rs:mystic_jewel'))}`, 'Activate');
        expect((await talk.through(["Yes I'd like to leave!"])).join(' ')).toContain('Right you are then, out you come.');
        expect(isOut()).toBe(true);
    });

    it('is safe to die in', async () => {
        await midRun([2958, 5040]);
        self().giveItem('rs:flash_powder');
        self().skills.setLevel('hitpoints', 1);
        const { dealDamage } = jest.requireActual<typeof import('@plugins/combat/core/hits')>('@plugins/combat/core/hits');
        dealDamage(self(), { damage: 1 });
        await until('the lobby', () => at()[1] < 4992 && !isInMaze(self()));
        await time.advance(3);
        expect([at(), self().skills.getLevel('prayer')]).toEqual([LOBBY, 60]);
    });

    it("wants the mosaic's right piece, and no other", async () => {
        const place = async (key: string, child: number) => {
            await midRun([3023, 5082]);
            self().giveItem(key);
            await click(7234, [3023, 5082], 'Open');
            await time.advance(3);
            await player.click(`widget:${(293 << 16) | child}`);
        };
        await place('rs:tile:5568', 3);
        await until('the far side', () => standsAt([3024, 5082]));
        expect([said, self().inventory.has(gameId('rs:tile:5568'))]).toEqual([['A perfect match!'], false]);
        await place('rs:tiles', 4);
        await until('the lobby', isOut);
        expect(said).toEqual(['You triggered a trap!']);
        await talk.through([]);
    });

    it('opens the door of the nine knobs to whoever has them all point up', async () => {
        await midRun([3045, 5014]);
        // Each knob turned on once: turned back once each, they are as they should be
        dice.mockReturnValue(0.3);
        await click(7232, [3046, 5014], 'Open');
        await time.advance(3);
        for (let knob = 0; knob < 9; knob++) {
            expect(at()).toEqual([3045, 5014]);
            await player.menuPick(4 + 145 + 115 * (knob % 3), 4 + 60 + 115 * Math.floor(knob / 3), 'Rotate-AntiClockwise');
            await time.advance(1);
        }
        await until('the far side', () => standsAt([3046, 5014]));
    });

    describe('has guards', () => {
        let guard: Npc;
        beforeEach(async () => {
            guard = await scene.world.spawnNpc('rs:rogue_guard', new Position(3023, 5060, 1), 'WEST', 0, null, { respawn: false });
        });
        afterEach(() => {
            guard?.despawn();
        });

        it('who throw out whoever comes too close', async () => {
            await midRun([3016, 5060]);
            await walkOn(3021, 5060);
            await until('the lobby', isOut);
            expect(said).toEqual(['You have been spotted by a guard!']);
            await talk.through([]);
        });

        it('whom flash powder dazes for long enough to run by', async () => {
            await midRun([3016, 5060]);
            self().giveItem({ itemId: gameId('rs:flash_powder'), amount: 5 });
            await time.advance(1);
            await player.click(`item:${self().inventory.findIndex(gameId('rs:flash_powder'))}`, 'Use');
            const { ref } = (await player.look(10)).entities.find(({ type, index }) => type === 'npc' && index === guard.worldIndex)!;
            const row = (await player.menuFor(ref)).menu.find(each => each.option.startsWith('Use'))!;
            await player.click(ref, row.option);
            await until('the birds', () => guard.delayManager.isDelayed());
            expect(self().inventory.amountInStack(self().inventory.findIndex(gameId('rs:flash_powder')))).toBe(4);
            self().settings.runEnabled = true;
            await walkOn(3028, 5060);
            await until('past him', () => standsAt([3028, 5060]));
            self().settings.runEnabled = false;
            expect(said).toEqual([]);
        });
    });

    it('has blades that go round its square against the clock, and miss whoever stands in an alcove', async () => {
        const blade = await scene.world.spawnNpc('rs:spin_blades', new Position(3044, 5105, 1), 'WEST', 0, null, { respawn: false });
        await midRun([3044, 5089]);
        const seen: string[] = [];
        for (let ticks = 0; ticks < 24; ticks++) {
            seen.push(`${blade.position.x},${blade.position.y}`);
            await time.advance(1);
        }
        expect(seen).toEqual(expect.arrayContaining(['3044,5095', '3044,5090', '3048,5090']));
        expect(said).toEqual([]);
        // In its way
        self().teleport(new Position(3059, 5095, 1));
        await until('the lobby', isOut);
        expect(said).toEqual(['You were hit by the spinning blades!']);
        await talk.through([]);
        blade.despawn();
    });

    it('pays a kit that turns into any of four tools', async () => {
        self().inventory.clear();
        self().giveItem({ itemId: gameId('rs:rogue_kit'), amount: 2 });
        await time.advance(1);
        await player.click('item:0', 'Build');
        expect(await talk.until('What do you want to make?')).toEqual(expect.arrayContaining(['Spade', 'Chisel', 'Rope', 'Tinderbox']));
        await talk.click('Rope');
        await time.advance(2);
        expect(self().inventory.items.filter(Boolean)).toEqual([
            { itemId: gameId('rs:rogue_kit'), amount: 1 },
            { itemId: gameId('rs:rope'), amount: 1 },
        ]);
    });
});

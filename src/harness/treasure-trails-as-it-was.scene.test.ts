import { findNpc } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { rollAlways, seedRandom } from '@engine/util/rng';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { slid, whole } from '@plugins/minigames/treasure-trails/puzzle.plugin';
import { isTrailItem, levels } from '@plugins/minigames/treasure-trails/scrolls';
import { CLUE_SCROLL, FINDS } from '@plugins/skills/thieving/ham-members.plugin';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { pushPiece } from './util/push-piece';
import { Walker } from './util/walker/walker';

/**
 * Treasure trails as Jagex's Knowledge Base (article 1989, archived 5 November 2006) and the films of that year have them, where the place's
 * own scenes do not show it: TwihE8LB6FE (2 July 2006), _WMyqrv1SeQ (16 July), Yb53SKVt7z8 (16 August), YT_tGdVMjGs (26 November) and, of
 * the wizard of Saradomin, JU6DlEsgv5Q (23 February 2007). Among the world's own people.
 */
describe('treasure trails, as they were', () => {
    const SPADE = 'rs:spade';
    const TOOLS = ['rs:sextant', 'rs:watch', 'rs:chart'];
    const [BOLKOYS, BLEEMADGES, ABBOTS] = [7270, 3570, 2793];
    const [BOLKOYS_QUESTION, BLEEMADGES_PUZZLE] = [7271, 3571];
    const COORDINATES = 2801;
    const PUZZLE_SCREEN = 363;
    const REWARDS = 364;
    const SMOKE = 188;
    const COMPLETED = `Well done you've completed the Treasure Trail!`;
    /** One second, in ticks of 0.6. */
    const WITHIN_A_SECOND = 2;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let seen: Observation[] = [];

    const self = () => walker.me;
    const trailItems = () => self().inventory.items.flatMap(item => (item && isTrailItem(item.itemId) ? [item.itemId] : []));
    const holds = (itemId: number) => self().inventory.has(itemId);
    const screen = async () => (await player.look(0)).interfaces.screen;
    const goTo = async (x: number, y: number, level = 0) => {
        self().teleport(new Position(x, y, level));
        await walker.step(3);
    };
    const beside = async (key: string) => {
        const { x, y, level } = scene.world.npcList.find(npc => npc?.key === key)!.position;
        await goTo(x, y, level);
    };
    /** Sets out with this scroll, so many steps behind it, and these things. */
    const setOut = async (scroll: number, steps: number, ...more: string[]) => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        self().giveItem(scroll);
        more.forEach(key => self().giveItem(gameId(key)));
        self().savedMetadata.treasureTrail = { item: scroll, steps };
        await walker.step();
    };
    const clicksItem = async (itemId: number, option: string) => {
        await player.openTab(3);
        await walker.step();
        await player.click(`item:${self().inventory.findIndex(itemId)}`, option);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1989, leaveOutNpcSpawns: [] });
        const best = { attack: 99, strength: 99, defence: 99, hitpoints: 99, thieving: 99 };
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: best, settings: { autoRetaliateEnabled: false, runEnabled: true } });
        ({ player, time } = await scene.begin());
        const advance = time.advance.bind(time);
        time.advance = async (ticks?: number) => {
            const result = await advance(ticks);
            seen.push(...result.observations);
            return result;
        };
        walker = new Walker(scene, player, time);
        await walker.step(2);
    }, 240_000);

    afterAll(async () => {
        seedRandom(1);
        await scene.destroy();
    });

    it('drop no second scroll for one that lies in the bank, nor for its casket', async () => {
        const clue = findNpc('rs:man')!.dropTable!.find(({ maker }) => maker === CLUE_SCROLL)!;
        const { frequency } = clue;
        clue.frequency = 'always';
        const scrollsDropped = async (): Promise<number> => {
            const at = new Position(3222, 3220, 0);
            const man = await scene.world.spawnNpc('rs:man', at, 'SOUTH', 0, null, { respawn: false });
            dealDamage(man, { damage: 50, source: self() });
            await walker.step(8);
            const { worldItems } = self().instance.getTileModifications(at).mods;
            return worldItems.filter(({ itemId }) => isTrailItem(itemId)).length;
        };
        try {
            const { scroll, casket } = levels.easy.scrolls.find(each => each.casket)!;
            for (const banked of [scroll, casket!]) {
                self().bank.add({ itemId: banked, amount: 1 });
                expect(await scrollsDropped()).toBe(0);
                self().bank.clear();
            }
            expect(await scrollsDropped()).toBe(1);
        } finally {
            clue.frequency = frequency;
        }
    }, 240_000);

    it("come out of a H.A.M. member's pocket too", async () => {
        self().inventory.clear();
        await beside('rs:h_a_m_member');
        // Where the scroll begins among what the pockets hold
        const weigh = (finds: typeof FINDS) => finds.reduce((sum, { weight }) => sum + weight, 0);
        rollAlways(
            (weigh(
                FINDS.slice(
                    0,
                    FINDS.findIndex(({ item }) => item === CLUE_SCROLL),
                ),
            ) +
                0.5) /
                weigh(FINDS),
        );
        await walker.useNpc('H.A.M. Member', 'Pickpocket');
        seedRandom(1989);
        expect(walker.chat).toContain('You steal a clue scroll.');
        expect(trailItems()).toHaveLength(1);
    }, 240_000);

    it("ask Bolkoy's question, with the number typed in", async () => {
        await setOut(BOLKOYS, 0);
        await beside('rs:bolkoy');
        expect(await walker.talk('Bolkoy')).toEqual([
            "Bolkoy Hello! I take it you're here about the trail?",
            'Harness Yes, do you have a challenge for me?',
            'Bolkoy Yes, right here!',
            'Bolkoy has given you a challenge scroll!',
        ]);
        expect(holds(BOLKOYS_QUESTION)).toBe(true);
        const answers = async (number: string) => {
            expect(await walker.talk('Bolkoy')).toEqual(['Bolkoy Please enter the answer to the question.']);
            await player.say(number);
            return walker.outcome();
        };
        expect(await answers('12')).toEqual(["Bolkoy What's the matter with you? Can't you count? Try harder!"]);
        expect(trailItems()).toEqual([BOLKOYS]);
        expect(await answers('13')).toEqual(['Bolkoy Lucky for you thats the right answer!', 'Bolkoy has given you another clue scroll!']);
        expect([holds(BOLKOYS_QUESTION), trailItems().length]).toEqual([false, 1]);
    }, 240_000);

    it("want Captain Bleemadge's puzzle solved, and the box brought along", async () => {
        await setOut(BLEEMADGES, 0);
        await beside('rs:captain_bleemadge');
        // The mountain's wolves strike whoever stands there, and a blow shuts the box, as it does in the game
        for (const npc of scene.world.npcList) {
            if (
                npc &&
                npc.key !== 'rs:captain_bleemadge' &&
                npc.position.level === self().position.level &&
                npc.position.distanceBetween(self().position) < 20
            ) {
                scene.world.deregisterNpc(npc);
            }
        }
        expect(await walker.talk('Captain Bleemadge')).toEqual([
            'Captain Bleemadge You must complete this!',
            'The pilot has given you a puzzle box!',
        ]);
        self().inventory.remove(self().inventory.findIndex(BLEEMADGES_PUZZLE));
        self().bank.add({ itemId: BLEEMADGES_PUZZLE, amount: 1 });
        await walker.step();
        expect(await walker.talk('Captain Bleemadge')).toEqual([
            "Harness I don't have the puzzle box with me.",
            "Captain Bleemadge That's not much use - go and fetch it!",
        ]);
        self().bank.clear();
        self().giveItem(BLEEMADGES_PUZZLE);
        // One push short of the picture
        self().savedMetadata.treasureTrailPuzzle = slid(whole('troll'), 23);
        await walker.step();
        expect(await walker.talk('Captain Bleemadge')).toEqual(['Captain Bleemadge Please finish the puzzle for me!']);
        // Away from the mountain's wolves: any blow shuts the box, and the pieces with it
        await goTo(3222, 3218);
        await clicksItem(BLEEMADGES_PUZZLE, 'Open');
        await walker.step(2);
        expect(await screen()).toBe(PUZZLE_SCREEN);
        await pushPiece(player, 24);
        await walker.step(2);
        expect(self().savedMetadata.treasureTrailPuzzle).toEqual(whole('troll'));
        await walker.closeScreen();
        await beside('rs:captain_bleemadge');
        expect(await walker.talk('Captain Bleemadge')).toEqual([
            'Captain Bleemadge Well done!',
            'The pilot has given you another clue scroll!',
        ]);
        expect([holds(BLEEMADGES_PUZZLE), trailItems().length]).toEqual([false, 1]);
    }, 300_000);

    it('end with somebody on their last words, and the reward at once', async () => {
        const last = levels.hard.mostSteps - 1;
        await setOut(ABBOTS, last);
        await beside('rs:abbot_langley');
        expect(await walker.talk('Abbot Langley')).toEqual(['Abbot Langley Congratulations traveller!']);
        expect(await screen()).toBe(REWARDS);
        expect(walker.chat[walker.chat.length - 1]).toBe(COMPLETED);
        await walker.closeScreen();
        expect(trailItems()).toEqual([]);
    }, 240_000);

    /** One of the choices of his talk, for who carries such a scroll. */
    const OF_TRAILS = 'Talk about Treasure Trails.';
    it("send for the navigator's three things on foot, from the Observatory to Port Khazard and the Clock Tower", async () => {
        await setOut(COORDINATES, 0);
        await goTo(2438, 3184);
        await walker.talk('Observatory professor', [OF_TRAILS]);
        await walker.go(2668, 3161, 1);
        expect(await walker.talk('Murphy')).toContain('Murphy has given you his old sextant.');
        await walker.go(2569, 3249, 1);
        expect(await walker.talk('Brother Kojo')).toContain('Brother Kojo has given you a watch.');
        await walker.go(2438, 3186, 2);
        expect(await walker.talk('Observatory professor', [OF_TRAILS])).toContain('The professor has given you a navigation chart.');
        expect(TOOLS.map(key => walker.count(key))).toEqual([1, 1, 1]);
    }, 600_000);

    it.each([
        ['Zamorak', 7262, 'Die human!'],
        ['Saradomin', 3554, 'For Saradomin!'],
    ])(
        'have a wizard of %s come in smoke, cry out, and strike within a second',
        async (god, scroll, cry) => {
            const { dig } = levels.hard.scrolls.find(each => each.scroll === scroll)!;
            await setOut(scroll, 0, SPADE, ...TOOLS);
            await goTo(dig!.x, dig!.y);
            seen = [];
            await walker.item(SPADE, 'Dig');
            await walker.step(12);
            const wizard = (await walker.seen(`${god} Wizard`, 'npc'))!;
            const came = seen.find(({ type, id }) => type === 'message.CreateStationaryGFX' && Number(id) === SMOKE)!.tick;
            expect(seen.find(({ type, text }) => type === 'npc.chat' && text === cry)?.tick).toBe(came);
            const strikes = seen.find(({ type, index, tick }) => type === 'npc.animation' && index === wizard.index && tick >= came)!;
            expect(strikes.tick - came).toBeLessThanOrEqual(WITHIN_A_SECOND);
            expect(seen.some(({ type }) => type === 'self.hit')).toBe(true);
            expect(trailItems()).toEqual([scroll]);
        },
        240_000,
    );
});

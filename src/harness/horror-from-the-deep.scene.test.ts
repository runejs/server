import { ActionPipeline } from '@engine/action/action-pipeline';
import type { CombatHitAction } from '@engine/action/pipe/combat-hit.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { MOTHER, MOTHER_RISES, YOUNG_ONE, goesFrom, harms, isInCave } from '@plugins/quests/horror-from-the-deep/dagannoths';
import { type Done, QUEST_ID, Stage, does, isComplete, stageOf } from '@plugins/quests/horror-from-the-deep/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/** Horror from the Deep through the client: bridge, door, light, wall, both dagannoths and the book, by Lost City 289's ticks. */
describe('Horror from the Deep', () => {
    const PLAY = 900_000;
    const VARBITS_VARP = 351;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const self = (): Player => scene.world.findPlayer(scene.username)!;
    const give = (key: string, amount = 1): void => void self().giveItem({ itemId: gameId(key), amount });
    const put = async (x: number, y: number, level = 0): Promise<void> => {
        self().teleport(new Position(x, y, level));
        await time.advance(3);
    };
    const reach = (stage: number, ...done: Done[]): void => {
        if (stageOf(self()) < stage) {
            self().setQuestProgress(QUEST_ID, stage);
        }
        done.forEach(each => does(self(), each));
    };
    /** What was said in boxes and in the chat meanwhile. */
    const hears = async (doing: Promise<string[]>): Promise<string> => {
        const from = walker.chat.length;
        const said = await doing;
        return [...said, ...walker.chat.slice(from)].join(' ');
    };
    const standing = (key: string): Npc | undefined => activeWorld.findNpcsByKey(key).find(npc => npc.exists);
    const waitFor = async (is: () => boolean, ticks: number): Promise<void> => {
        for (let waited = 0; !is() && waited < ticks; waited++) {
            await time.advance(1);
        }
        expect(is()).toBe(true);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 351, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 2508, y: 3633, level: 0 },
            skills: { agility: 60, hitpoints: 90, defence: 80, prayer: 60 },
            inventory: ['rs:hammer', 'rs:tinderbox'].map(gameId),
            settings: { runEnabled: true },
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
    }, 240_000);
    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'shuts the lighthouse to whoever has not begun, and begins with Larrissa',
        async () => {
            expect(await hears(walker.use('Doorway', 'Walk-through'))).toContain('This door is locked securely shut.');
            const told = await walker.talk('Larrissa', ['With what?', 'But how can I help?', "Okay, I'll help!", "I'll see what I can do"]);
            expect(told.join(' ')).toContain('Thank you so much!');
            expect([stageOf(self()), (await player.varp(VARBITS_VARP)).value]).toEqual([Stage.started, 1]);
            await put(2540, 3548);
            expect(await hears(walker.talk('Gunnjorn'))).toContain('Sure. Here you go.');
            expect(walker.count('rs:lighthouse_key')).toBe(1);
        },
        PLAY,
    );

    it(
        'has a bridge leapt over till a plank of thirty nails is on either side',
        async () => {
            reach(Stage.started);
            give('rs:plank');
            give('rs:plank');
            give('rs:steel_nails', 59);
            await put(2600, 3608);
            const before = self().skills.agility.exp;
            await walker.use('Broken bridge', 'Cross', { near: { x: 2598, y: 3608 } });
            expect(walker.at.x).toBeLessThanOrEqual(2596);
            expect(walker.at.level).toBe(0);
            expect(self().skills.agility.exp - before).toBeCloseTo(0.5);
            await walker.useOn('rs:plank', 'Broken bridge', 'object', { near: { x: 2596, y: 3608 } });
            expect(walker.count('rs:plank')).toBe(1);
            // Neither half is within reach of the other's bank: back over it for the second
            await walker.use('Broken bridge', 'Cross', { near: { x: 2596, y: 3608 } });
            expect(walker.at.x).toBeGreaterThanOrEqual(2598);
            expect(await hears(walker.useOn('rs:plank', 'Broken bridge', 'object', { near: { x: 2598, y: 3608 } }))).toContain(
                'You need 30 steel nails',
            );
            give('rs:steel_nails');
            expect(await hears(walker.useOn('rs:plank', 'Broken bridge', 'object', { near: { x: 2598, y: 3608 } }))).toContain(
                'You have now made a makeshift walkway over the bridge.',
            );
            expect([walker.count('rs:plank'), walker.count('rs:steel_nails')]).toEqual([0, 0]);
        },
        PLAY,
    );

    it(
        'opens with the key to a lighthouse whose light is out, and lets one out again',
        async () => {
            reach(Stage.started, 'westPlank', 'eastPlank');
            if (!walker.count('rs:lighthouse_key')) {
                give('rs:lighthouse_key');
            }
            await put(2509, 3634);
            expect(await hears(walker.use('Doorway', 'Walk-through'))).toContain('You unlock the Lighthouse front door.');
            expect(walker.count('rs:lighthouse_key')).toBe(0);
            await walker.use('Doorway', 'Walk-through');
            expect(walker.at).toMatchObject({ x: 2445, y: 4596 });
            await walker.use('Doorway', 'Walk-through');
            expect(walker.at).toMatchObject({ x: 2509, y: 3635 });
            await walker.use('Doorway', 'Walk-through');
            expect(await hears(walker.use('Iron ladder', 'Climb'))).toContain('You must fix the lighthouse before any ships crash!');
            expect(await hears(walker.talk('Larrissa'))).toContain('This is terrible...');
            expect(stageOf(self())).toBe(Stage.fixing);
        },
        PLAY,
    );

    it(
        'has its light mended with tar, a flame and glass, by the manual on the shelf',
        async () => {
            reach(Stage.fixing);
            await put(2444, 4602, 1);
            await walker.use('Bookcase', 'Search', { choices: ['Take the Lighthouse Manual'] });
            expect(walker.count('rs:manual')).toBe(1);
            await walker.item('rs:manual', 'Read');
            await walker.window();
            await walker.closeScreen();

            give('rs:swamp_tar');
            give('rs:molten_glass');
            // At the head of the stairs, beside the mechanism
            await put(2441, 4601, 2);
            const light = { near: { x: 2443, y: 4599 } };
            expect(await hears(walker.useOn('rs:tinderbox', 'Lighting mechanism', 'object', light))).toContain('not seem to be flammable');
            await walker.useOn('rs:swamp_tar', 'Lighting mechanism', 'object', light);
            await walker.useOn('rs:tinderbox', 'Lighting mechanism', 'object', light);
            expect(await hears(walker.useOn('rs:molten_glass', 'Lighting mechanism', 'object', light))).toContain(
                'You have managed to repair the lighthouse torch!',
            );
            expect(stageOf(self())).toBe(Stage.repaired);
            expect([walker.at.level, walker.at.y > 3630 && walker.at.y < 3650]).toEqual([2, true]);
            // Down from the lit one's lamp is the dark one's floor, and up again
            await walker.use('Staircase', 'Climb-down');
            expect(walker.at).toMatchObject({ x: 2442, y: 4602, level: 1 });
            await walker.use('Staircase', 'Climb-up');
            expect(walker.at).toMatchObject({ x: 2505, y: 3641, level: 2 });
        },
        PLAY,
    );

    it(
        'has a wall below that opens for four runes, a blade and an arrow',
        async () => {
            reach(Stage.repaired);
            const GIVEN = ['rs:fire_rune', 'rs:water_rune', 'rs:earth_rune', 'rs:air_rune', 'rs:bronze_dagger', 'rs:bronze_arrow'];
            GIVEN.forEach(key => give(key));
            await put(2445, 4602);
            await walker.use('Iron ladder', 'Climb', { near: { x: 2445, y: 4604 } });
            expect(walker.at).toMatchObject({ x: 2518, y: 4618, level: 1 });
            await put(2515, 4625, 1);
            const PANE = { near: { x: 2515, y: 4627 } };
            const IN = { near: { x: 2516, y: 4627 } };
            expect(await hears(walker.use('Strange wall', 'Open', IN))).toContain('You cannot see any way to move this part');
            let told = '';
            for (const key of GIVEN) {
                told = await hears(walker.useOn(key, 'Strange wall', 'object', { ...PANE, choices: ['Yes'] }));
                expect([key, walker.count(key)]).toEqual([key, 0]);
            }
            expect(told).toContain('You hear the sound of something moving within the wall.');
            await walker.use('Strange wall', 'Study', PANE);
            await walker.window();
            await walker.closeScreen();
            await walker.use('Strange wall', 'Open', IN);
            expect(walker.at.y).toBeGreaterThanOrEqual(4627);
            await walker.use('Strange wall', 'Open', { near: { x: 2513, y: 4627 } });
            expect(walker.at.y).toBeLessThan(4627);
        },
        PLAY,
    );

    describe('in the cave', () => {
        const inCave = async (stage: number): Promise<void> => {
            reach(stage, 'fire', 'water', 'earth', 'air', 'sword', 'arrow', 'tar', 'glass', 'light');
            await put(2518, 4636);
            self().skills.hitpoints.level = 90;
        };

        /** Whatever comes of it is at the player as he ends: nothing is waited for. */
        const asksJossik = (): Promise<string> => hears(walker.talk('Jossik', [], 'Talk-to', 0));

        it(
            'has Jossik hurt, and a young dagannoth that comes out of the water for the player alone',
            async () => {
                await inCave(Stage.repaired);
                // Not for whoever walks off before he cries out
                await walker.useNpc('Jossik', 'Talk-to', { quiet: 0 });
                await waitFor(() => self().interfaceState.widgetOpen('chatbox'), 10);
                self().interfaceState.closeAllSlots();
                await time.advance(12);
                expect(standing(YOUNG_ONE)).toBeUndefined();

                const heard = jest.spyOn(self(), 'playSound');
                expect(await asksJossik()).toContain("They're coming again! Do something!");
                await waitFor(() => standing(YOUNG_ONE) !== undefined, 20);
                expect(heard.mock.calls.map(([sound]) => sound)).toContain('rs:sound/dagganoth_chitters');
                heard.mockRestore();
                const young = standing(YOUNG_ONE)!;
                await waitFor(() => combatStateOf(young).target === self(), 6);
                dealDamage(young, { damage: 120, source: self(), atOnce: true });
                await waitFor(() => stageOf(self()) === Stage.beatenYoung, 12);
                expect(await hears(walker.hearOut())).toContain('That was one of its babies...');
                await waitFor(() => standing(MOTHER[0]) !== undefined, 20);
            },
            PLAY,
        );

        it(
            'has the mother gone when one climbs out, and back when Jossik is asked',
            async () => {
                await inCave(Stage.beatenYoung);
                if (!MOTHER.some(standing)) {
                    await asksJossik();
                    await waitFor(() => standing(MOTHER[0]) !== undefined, 20);
                }
                await put(2515, 4633);
                await walker.use('Iron ladder', 'Climb', { near: { x: 2515, y: 4631 } });
                expect(walker.at.level).toBe(1);
                expect(MOTHER.some(standing)).toBe(false);
            },
            PLAY,
        );

        it(
            'gives the eye back to whoever climbs out as she rises, and has her come for nobody who is out',
            async () => {
                const rising = (): boolean => MOTHER_RISES.slice(0, -1).some(standing);
                await inCave(Stage.beatenYoung);
                await asksJossik();
                await waitFor(rising, 6);
                const givenBack = jest.spyOn(self().camera, 'reset');
                // As the ladder does
                goesFrom(self());
                await put(2515, 10001, 1);
                await time.advance(3);
                expect([givenBack.mock.calls.length, rising(), MOTHER.some(standing)]).toEqual([1, false, false]);

                await inCave(Stage.beatenYoung);
                await walker.useNpc('Jossik', 'Talk-to', { quiet: 0 });
                await waitFor(() => self().interfaceState.widgetOpen('chatbox'), 10);
                self().teleport(new Position(2515, 10001, 1));
                self().interfaceState.closeAllSlots();
                await time.advance(10);
                expect([givenBack.mock.calls.length, rising(), MOTHER.some(standing)]).toEqual([1, false, false]);
                givenBack.mockRestore();
            },
            PLAY,
        );

        it(
            'has her change colour every thirty ticks, hurt by one thing in each',
            async () => {
                await inCave(Stage.beatenYoung);
                journal.splice(0);
                await asksJossik();
                await waitFor(() => standing(MOTHER[0]) !== undefined, 20);
                const mother = standing(MOTHER[0])!;
                await time.advance(3);
                /** What has hurt her, with her colour then and, for a blow on its way as she changed, the tick before. */
                const hurts: { colours: string[]; combatType: string; spell?: string; what: string }[] = [];
                let [was, is] = [mother.key, mother.key];
                const unwatch = ActionPipeline.observe((type, [action]) => {
                    const { hit, source, target } = (type === 'combat_hit' ? action : {}) as Partial<CombatHitAction>;
                    if (hit?.damage && target === mother) {
                        const { combatType = 'none', spell } = hit;
                        const what = `${hit.damage} by ${source === self() ? 'the player' : source ? 'another' : 'nobody'}, ${JSON.stringify(hit)}`;
                        hurts.push({ colours: [was, mother.key], combatType, spell, what });
                    }
                });
                const seen: string[] = [];
                for (let ticks = 0; seen.length < 6 && ticks < 200; ticks++) {
                    self().skills.hitpoints.level = 90;
                    [was, is] = [is, mother.key];
                    await time.advance(1);
                    const last = journal.filter(({ what }) => what === 'line').map(({ detail }) => String(detail));
                    seen.splice(0, seen.length, ...last.filter(line => line.startsWith('The Dagannoth changes to')));
                }
                expect(seen).toEqual(
                    ['blue', 'orange', 'brown', 'red', 'green', 'white'].map(each => `The Dagannoth changes to ${each}...`),
                );
                const at = seen.map(line => ticksOf(journal, 'line', line)[0]);
                expect(at.slice(1).map((tick, i) => tick - at[i])).toEqual([30, 30, 30, 30, 30]);
                unwatch();
                // They strike back with their fists by themselves, which harms her while she is orange and never else
                expect(
                    hurts.filter(by => !by.colours.some(key => harms(key, by))).map(({ colours, what }) => `${colours}: ${what}`),
                ).toEqual([]);
                expect(mother.exists).toBe(true);
                // Nor does she leave after her thousand ticks while she is fought
                for (let ticks = 0; ticks < 1000; ticks += 2) {
                    self().skills.hitpoints.level = 90;
                    await time.advance(2);
                }
                expect(mother.exists).toBe(true);
            },
            PLAY,
        );

        it(
            'ends with her, and with a book of the god one reads on the casket',
            async () => {
                await inCave(Stage.beatenYoung);
                if (!MOTHER.some(standing)) {
                    await asksJossik();
                    await waitFor(() => standing(MOTHER[0]) !== undefined, 20);
                }
                const before = self().skills.magic.exp;
                // The last blow a ring of recoil's
                const mother = MOTHER.map(standing).find(npc => npc)!;
                dealDamage(mother, { damage: 119, source: self(), atOnce: true });
                await time.advance(1);
                dealDamage(mother, { damage: 120, atOnce: true });
                await waitFor(() => isComplete(self()), 15);
                expect(self().skills.magic.exp - before).toBeCloseTo(4662.5);
                await time.advance(2);
                expect(await hears(walker.screen())).toContain('2 Quest Points');
                await walker.closeScreen();
                expect(await hears(walker.outcome())).toContain('Bring it to my library');
                expect([walker.count('rs:rusty_casket'), isInCave(self().position), walker.at.level]).toEqual([1, false, 1]);

                await walker.use('Iron ladder', 'Climb', { near: { x: 2519, y: 9994 } });
                expect(walker.at).toMatchObject({ x: 2510, y: 3644, level: 0 });
                await put(2510, 3640, 1);
                const told = await walker.talk('Jossik', ['Saradomin', 'Saradomin']);
                expect(told.join(' ')).toContain("Wow! It's a Holy Book of Saradomin!");
                expect([walker.count('rs:rusty_casket'), walker.count('rs:damaged_book')]).toEqual([0, 1]);
            },
            PLAY,
        );
    });

    it(
        'mends the book page by page, and blesses with it',
        async () => {
            self().setQuestProgress(QUEST_ID, 'complete');
            await time.advance(3);
            await walker.closeScreen();
            if (!walker.count('rs:damaged_book')) {
                await put(2510, 3640, 1);
                await walker.talk('Jossik', ['Saradomin', 'Saradomin']);
            }
            give('rs:zamorak_page_1');
            expect(await hears(walker.combine('rs:zamorak_page_1', 'rs:damaged_book'))).toContain(
                'does not appear to come from this book.',
            );
            for (const page of [1, 2, 3, 4]) {
                give(`rs:saradomin_page_${page}`);
                await walker.combine(`rs:saradomin_page_${page}`, 'rs:damaged_book');
            }
            expect([walker.count('rs:holy_book'), walker.count('rs:damaged_book')]).toEqual([1, 0]);
            give('rs:unblessed_symbol');
            const { level } = self().skills.prayer;
            expect(await hears(walker.combine('rs:unblessed_symbol', 'rs:holy_book'))).toContain('You bless the holy symbol.');
            expect([walker.count('rs:holy_symbol'), level - self().skills.prayer.level]).toEqual([1, 1 + Math.floor(60 * 0.05)]);
        },
        PLAY,
    );

    it(
        'lets out whoever comes back to the world in either lighthouse',
        async () => {
            for (const [x, y] of [
                [2445, 4600],
                [2509, 3640],
            ]) {
                await put(x, y);
                await scene.relog(time);
                await time.advance(3);
                await walker.use('Doorway', 'Walk-through');
                expect(walker.at).toMatchObject({ x: 2509, y: 3635 });
            }
        },
        PLAY,
    );
});

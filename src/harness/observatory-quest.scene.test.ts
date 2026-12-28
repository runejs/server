import { gameId } from '@engine/config/item-keys';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { poisonOf } from '@plugins/combat/core/poison';
import { SIGNS, VIEW } from '@plugins/quests/observatory-quest/dome';
import { Stage, isDone, stageOf, stateOf } from '@plugins/quests/observatory-quest/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal } from './talk';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Observatory Quest on foot and by the client: the reception and its three parts, down the ladder to the chests, the keep and its sack, back for
 * the lens, through the cavern to the dome and the stars, the wine, and the grave of Scorpius. What must be so:
 * plans/server/review/quest-observatory-quest.md, whose numbers the tests name.
 */
describe('Observatory Quest', () => {
    const PLAY = 1_800_000;
    const OUTSIDE = [2446, 3199] as const;
    const WITH_PROFESSOR = [2438, 3187] as const;
    const LADDER_DOWN = { x: 2444, y: 3191 };
    const LADDER_UP = { x: 2420, y: 9460 };
    const LADDER_TO_DOME = { x: 2423, y: 9439 };
    const LADDER_FROM_DOME = { x: 2440, y: 3164 };
    const KEY_CHEST = { x: 2428, y: 9419 };
    const SPIDER_CHEST = { x: 2424, y: 9430 };
    const DOSE_CHEST = { x: 2412, y: 9447 };
    const EMPTY_CHEST = { x: 2376, y: 9464 };
    const GATE = { x: 2391, y: 9457 };
    const BEFORE_GATE = [2391, 9459] as const;
    const SACK = { x: 2389, y: 9454 };
    const TELESCOPE = { x: 2440, y: 3157 };
    const GRAVE = { x: 2462, y: 3227 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const stage = (): number => stageOf(walker.me);
    const said = (lines: string[]): string => lines.join(' / ');
    const varp = async (): Promise<number> => (await player.varp(112)).value;
    const page = async (): Promise<string> => {
        const { text, clipped } = await readJournal(player, time, 'Observatory Quest');
        expect(clipped).toEqual([]);
        await walker.closeScreen();
        return text;
    };
    const linesOf = async (act: () => Promise<unknown>): Promise<string[]> => {
        journal.splice(0);
        await act();
        return journal.filter(({ what }) => what === 'line').map(({ detail }) => String(detail));
    };
    const opens = async (chest: { x: number; y: number }): Promise<void> => {
        await walker.go(chest.x, chest.y, 2);
        expect(await linesOf(() => walker.use('Chest', 'Open', { near: chest }))).toEqual(['You open the chest.']);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 95, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: OUTSIDE[0], y: OUTSIDE[1] },
            skills: { hitpoints: 99, attack: 99, strength: 99, defence: 99, crafting: 9 },
            settings: { runEnabled: true },
            equipment: { main_hand: gameId('rs:rune_scimitar') },
            inventory: [
                ...Array.from({ length: 3 }, () => gameId('rs:plank')),
                gameId('rs:bronze_bar'),
                gameId('rs:molten_glass'),
                gameId('rs:unpowered_symbol'),
            ],
        } as Parameters<Scene['placePlayer']>[0]);
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is asked in the reception, and gives planks, bronze and glass, each in a talk of its own (1, 2, 6)',
        async () => {
            expect(await page()).toContain('I can start this quest by talking to the professor');
            await walker.go(...WITH_PROFESSOR, 2);
            expect(said(await walker.talk('Observatory professor', ["What's the ladder over there for?"]))).toContain(
                'entrance of the cavern',
            );
            expect(stage()).toBe(Stage.notStarted);
            const look = `I'd like to have a look through that telescope.`;
            const asked = await walker.talk('Observatory professor', [look, 'Sounds interesting, what can I do for you?']);
            expect(said(asked)).toContain('First I need three planks of wood for the tripod.');
            expect([stage(), await varp()]).toEqual([Stage.needsPlanks, 1]);
            expect(said(await walker.talk('Observatory assistant', [`I can't find any planks!`]))).toContain('barbarian outpost');

            expect(said(await walker.talk('Observatory professor'))).toContain('Now, the bronze for the tube.');
            expect([stage(), walker.count('rs:plank')]).toEqual([Stage.needsBronze, 0]);
            expect(said(await walker.talk('Observatory professor'))).toContain('Please get me some molten glass.');
            expect([stage(), walker.count('rs:bronze_bar')]).toEqual([Stage.needsGlass, 0]);
            expect(said(await walker.talk('Observatory professor'))).toContain(`I'll have to ask you to try and find it.`);
            expect([stage(), walker.count('rs:molten_glass'), await varp()]).toEqual([Stage.needsMould, 0, 4]);
            expect(said(await walker.talk('Observatory professor'))).toContain('Perhaps the goblins have stolen it?');
            expect(await page()).toContain('1 lens mould');
        },
        PLAY,
    );

    it(
        'is warned at the ladder, and finds in the chests a spider, a dose, nothing and the key (7, 8)',
        async () => {
            const warned = await walker.use('Ladder', 'Climb-down', { near: LADDER_DOWN });
            expect(said(warned)).toContain('Remember the goblins have taken over the cavern.');
            expect([walker.at.x, walker.at.y]).toEqual([2420, 9459]);

            await opens(SPIDER_CHEST);
            const spider = await linesOf(() => walker.use('Chest', 'Search', { near: SPIDER_CHEST, quiet: 2 }));
            expect(spider).toEqual(expect.arrayContaining(['The chest contains a poisonous spider.', 'You have been poisoned!']));
            expect(poisonOf(walker.me)).toBeGreaterThan(0);
            const foes = scene.world.npcList.filter(npc => npc?.exists && combatStateOf(npc).target === walker.me);
            expect(foes.map(npc => npc!.key)).toContain('rs:poison_spider:1009');
            await walker.fight('Poison spider');

            await opens(DOSE_CHEST);
            await walker.use('Chest', 'Search', { near: DOSE_CHEST });
            expect(walker.count('rs:antipoison_1')).toBe(1);
            await walker.item('rs:antipoison_1', 'Drink');
            await walker.step(2);
            expect(poisonOf(walker.me)).toBeLessThanOrEqual(0);

            await opens(EMPTY_CHEST);
            expect(await linesOf(() => walker.use('Chest', 'Search', { near: EMPTY_CHEST }))).toEqual([
                'You search the chest.',
                'The chest contains nothing.',
            ]);
            expect(await linesOf(() => walker.use('Chest', 'Close', { near: EMPTY_CHEST }))).toEqual(['You close the chest.']);
        },
        PLAY,
    );

    it(
        'is kept out of the keep without its key, which opens it for good, and finds one mould under the sack (9, 10, 11)',
        async () => {
            await walker.go(...BEFORE_GATE, 1);
            expect(await linesOf(() => walker.use('Keep gate', 'Open', { near: GATE }))).toEqual(['The gate is locked.']);

            await opens(KEY_CHEST);
            expect(said(await walker.use('Chest', 'Search', { near: KEY_CHEST }))).toContain('You find a keep key.');
            expect(walker.count('rs:keep_key')).toBe(1);
            await opens(KEY_CHEST);
            expect(await linesOf(() => walker.use('Chest', 'Search', { near: KEY_CHEST }))).toEqual([
                'You already have a keep key.',
                'Another one will be of no use.',
            ]);

            await walker.go(...BEFORE_GATE, 1);
            journal.splice(0);
            const inside = await walker.useOn('rs:keep_key', 'Keep gate', 'object', { near: GATE });
            expect(said(inside)).toContain('there may be more guards about.');
            expect(ticksOf(journal, 'line', 'The key is useless now. You discard it.')).toHaveLength(1);
            expect([walker.at.y <= GATE.y, walker.count('rs:keep_key'), stateOf(walker.me).gateIsOpen]).toEqual([true, 0, true]);

            expect(await linesOf(() => walker.use('Sack', 'Search', { near: SACK }))).toEqual([
                'Underneath the sack you find a peculiar mould.',
            ]);
            expect(await linesOf(() => walker.use('Sack', 'Search', { near: SACK }))).toEqual([
                'You already have this lens mould.',
                'Another one will be of no use.',
            ]);
            expect(walker.count('rs:lens_mould')).toBe(1);

            await walker.use('Keep gate', 'Open', { near: GATE });
            expect(walker.at.y).toBeGreaterThan(GATE.y);
            // He set upon them at the gate, and they struck back: he may have fallen, and comes back to his post
            await walker.go(...BEFORE_GATE);
            for (let wait = 0; wait < 300 && !(await walker.seen('Goblin guard', 'npc')); wait++) {
                await walker.step();
            }
            // He goes for them as the box is shut, and may have fallen by the time all is quiet
            let isAfterThem = false;
            const watch = scene.world.tickComplete.subscribe(() => {
                isAfterThem ||= scene.world.findNpcsByKey('rs:goblin_guard').some(npc => combatStateOf(npc).target === walker.me);
            });
            expect(said(await walker.talk('Goblin guard', [], 'Talk-to', 0))).toContain('Begone foul human!');
            await walker.step(3);
            watch.unsubscribe();
            expect(isAfterThem).toBe(true);
        },
        PLAY,
    );

    it(
        'has the glass back, makes the lens with Crafting 10, and gives it (3, 4, 5)',
        async () => {
            await walker.go(LADDER_UP.x, LADDER_UP.y, 2);
            await walker.climb('Climb-up', LADDER_UP);
            expect([walker.at.x, walker.at.y]).toEqual([2444, 3192]);
            await walker.go(...WITH_PROFESSOR, 2);
            expect(said(await walker.talk('Observatory professor'))).toContain('The professor gives you back the molten glass.');
            expect([stage(), walker.count('rs:molten_glass'), walker.count('rs:lens_mould')]).toEqual([Stage.needsLens, 1, 1]);
            expect(said(await walker.talk('Observatory assistant', [`I can't make the lens!`]))).toContain('requires skill');

            await linesOf(() => walker.combine('rs:molten_glass', 'rs:lens_mould'));
            expect([walker.count('rs:lens'), walker.count('rs:molten_glass')]).toEqual([0, 1]);
            walker.me.skills.setLevel('crafting', 10);
            expect(said(await walker.combine('rs:molten_glass', 'rs:lens_mould'))).toContain('It has produced a small convex glass disc.');
            expect([walker.count('rs:lens'), walker.count('rs:molten_glass')]).toEqual([1, 0]);

            expect(said(await walker.talk('Observatory professor'))).toContain('Meet me at the Observatory later...');
            expect([stage(), walker.count('rs:lens'), walker.count('rs:lens_mould'), await varp()]).toEqual([Stage.mayLook, 0, 0, 6]);
            expect(said(await walker.talk('Observatory assistant'))).toContain('waiting for you in the Observatory.');
        },
        PLAY,
    );

    it(
        'looks at the stars in the dome, another sign with each look, and is told of the last one by himself (12, 13, 14)',
        async () => {
            await walker.use('Ladder', 'Climb-down', { near: LADDER_DOWN });
            await walker.go(LADDER_TO_DOME.x, LADDER_TO_DOME.y, 2);
            await walker.climb('Climb-up', LADDER_TO_DOME);
            expect([walker.at.x, walker.at.y]).toEqual([2440, 3165]);

            const looks = async (): Promise<string> => {
                expect(said(await walker.use('Telescope', 'Use', { near: TELESCOPE }))).toContain('Well done, well done!!');
                await walker.window();
                expect((await player.look(0)).interfaces.screen).toBe(VIEW.widgetId);
                const { sign } = stateOf(walker.me);
                expect(SIGNS.map(({ name }) => name)).toContain(sign);
                await player.screenshot('.harness/observatory-quest-sign.png');
                await walker.closeScreen();
                return sign!;
            };
            await looks();
            // Gone before he has spoken of it: no gift, and the telescope once more
            for (let wait = 0; wait < 6 && !(await walker.isTalking()); wait++) {
                await walker.step();
            }
            expect(await walker.isTalking()).toBe(true);
            await walker.go(2440, 3163, 1);
            expect(stage()).toBe(Stage.mayLook);

            const sign = await looks();
            journal.splice(0);
            const told = said(await walker.outcome(['I can see a constellation.'], 6));
            expect(told).toContain('The constellation you saw was...');
            expect(told.toLowerCase()).toContain(`${sign} the`);
            expect(told).toContain(`By Saradomin's earlobes!`);
            expect(isDone(walker.me)).toBe(true);
            await walker.window();
            expect(said(await walker.screen())).toContain('You have completed the Observatory Quest!');
            await player.screenshot('.harness/observatory-quest-scroll.png');
            await walker.closeScreen();
            expect([walker.count('rs:uncut_sapphire'), await varp()]).toEqual([1, 7]);
            expect(ticksOf(journal, 'experience', 'crafting')).toHaveLength(1);
        },
        PLAY,
    );

    it(
        'sees Scorpio afterwards, and goes back by the ladders for the wine (6, 15)',
        async () => {
            await walker.use('Telescope', 'Use', { near: TELESCOPE });
            await walker.window();
            await walker.closeScreen();
            expect(said(await walker.talk('Observatory professor'))).toContain('The moon rises in Scorpio...');
            await walker.climb('Climb-down', LADDER_FROM_DOME);
            await walker.go(LADDER_UP.x, LADDER_UP.y, 2);
            await walker.climb('Climb-up', LADDER_UP);
            expect(said(await walker.talk('Observatory assistant'))).toContain('The assistant gives you some wine.');
            expect([walker.count('rs:wine'), await varp()]).toEqual([1, 8]);
            expect(await walker.talk('Observatory assistant')).toHaveLength(1);
            expect(await page()).toContain('QUEST COMPLETE!');
        },
        PLAY,
    );

    it(
        "has Scorpius' mould, another when it is lost, and a blessing (16)",
        async () => {
            await walker.go(GRAVE.x, GRAVE.y - 1, 3);
            expect(said(await walker.use('Grave of Scorpius', 'Read', { near: GRAVE }))).toContain('Here lies Scorpius');
            await walker.talk('Spirit of Scorpius', ['I seek your wisdom.']);
            expect(walker.count('rs:unholy_mould')).toBe(1);
            const another = 'I need another mould for the unholy symbol.';
            expect(said(await walker.talk('Spirit of Scorpius', [another]))).toContain('One you already have');
            walker.me.removeFirstItem('rs:unholy_mould');
            await walker.talk('Spirit of Scorpius', [another]);
            expect(walker.count('rs:unholy_mould')).toBe(1);
            await walker.talk('Spirit of Scorpius', ['I have come to seek a blessing.']);
            await walker.step(8);
            expect(['rs:unpowered_symbol', 'rs:unholy_symbol'].map(key => walker.count(key))).toEqual([0, 1]);
        },
        PLAY,
    );
});

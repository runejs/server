import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { QUEST_ID as DEMON_SLAYER, Stage as DemonStage } from '@plugins/quests/demon-slayer/stages';
import { QUEST_ID as DRAGON_SLAYER, Stage as DragonStage, Oracle } from '@plugins/quests/dragon-slayer/stages';
import { QUEST_ID as NATURE_SPIRIT, Stage as SpiritStage } from '@plugins/quests/nature-spirit/stages';
import { QUEST_ID as PRIEST_IN_PERIL, Stage as PriestStage } from '@plugins/quests/priest-in-peril/stages';
import { Priest, QUEST_ID as STORM, Stage as StormStage } from '@plugins/quests/shadow-of-the-storm/stages';
import { QUEST_ID as ELID, Stage as ElidStage } from '@plugins/quests/spirits-of-the-elid/stages';
import { QUEST_ID as TRIALS, TradeStep, stateOf as trialsOf } from '@plugins/quests/the-fremennik-trials/stages';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Walker } from './util/walker/walker';

/**
 * What a quest has asked for and its player has lost, had again through the client at the stage where it hurts most: one quest after another, each
 * begun at that stage with nothing in the pack but what the way back takes.
 */
describe('What is lost on a quest', () => {
    const PLAY = 1_200_000;
    let scene: Scene;
    let time: Lockstep;
    let walker: Walker;

    const self = (): Player => scene.world.findPlayer(scene.username)!;
    const give = (...keys: string[]): void => keys.forEach(key => self().giveItem(key));
    const counts = (...keys: string[]): number[] => keys.map(key => walker.count(key));
    const stage = (id: string): QuestKey => self().getQuest(id).progress;
    /** At a stage of a quest, with only these on them, and there. */
    const stands = async (
        id: string,
        progress: number | 'complete',
        [x, y]: readonly [number, number],
        { state = {}, items = [] }: { state?: Record<string, unknown>; items?: string[] } = {},
    ): Promise<void> => {
        Object.assign(self().getQuest(id).metadata, state);
        self().setQuestProgress(id, progress);
        await time.advance(2);
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        self().equipment.clear();
        self().bank.clear();
        give(...items);
        self().teleport(new Position(x, y, 0));
        await time.advance(3);
    };
    /** All that was in boxes and in the chat meanwhile. */
    const hears = async (doing: Promise<string[]>): Promise<string> => {
        const from = walker.chat.length;
        const said = await doing;
        return [...said, ...walker.chat.slice(from)].join(' ');
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1228, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 3204, y: 3472, level: 0 },
            skills: { hitpoints: 99, defence: 99, crafting: 60 },
            settings: { runEnabled: true },
        });
        const begun = await scene.begin();
        time = begun.time;
        walker = new Walker(scene, begun.player, time);
    }, 300_000);
    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'has Sir Prysin give a bright Silverlight to who has stained theirs before Delrith, and only one',
        async () => {
            await stands(DEMON_SLAYER, DemonStage.silverlight, [3204, 3472], { items: ['rs:silverlight', 'rs:black_mushroom'] });
            await walker.combine('rs:black_mushroom', 'rs:silverlight');
            expect(counts('rs:silverlight', 'rs:silverlight:6745')).toEqual([0, 1]);
            expect(await hears(walker.talk('Sir Prysin'))).toContain('And I, um, lost Silverlight.');
            expect(counts('rs:silverlight', 'rs:silverlight:6745')).toEqual([1, 1]);
            expect(await hears(walker.talk('Sir Prysin'))).toContain('No, not yet.');
            expect(counts('rs:silverlight', 'rs:silverlight:6745')).toEqual([1, 1]);
        },
        PLAY,
    );

    it(
        'has him sell one while the storm blows, once Father Reen has gone in to the ritual; and the book is in its kiln until it is read',
        async () => {
            self().setQuestProgress(DEMON_SLAYER, 'complete');
            await stands(STORM, StormStage.tanyaDead, [3204, 3472], {
                state: { words: [0, 1, 2, 3, 4], kiln: 1, reen: Priest.inRoom },
            });
            self().giveItem({ itemId: gameId('rs:coins'), amount: 500 });
            await walker.talk('Sir Prysin', [
                "Yes, although I'm afraid I've lost Silverlight.",
                'Is there any chance of me borrowing it again?',
                "Okay, I'll pay.",
            ]);
            expect(counts('rs:silverlight', 'rs:coins')).toEqual([1, 0]);

            // A kiln can be looked into at this stage alone: the cache's
            await stands(STORM, StormStage.knowsOfKiln, [3478, 3084]);
            expect(await hears(walker.use(/kiln/i, 'Look-in', { near: { x: 3478, y: 3082 } }))).toContain('You find a book in the kiln.');
            expect(counts('rs:demonic_tome')).toEqual([1]);
        },
        PLAY,
    );

    it(
        "begins Sigmund's trades anew for who has lost the goods, but not while one is in the bank",
        async () => {
            const MERCHANT = "Ask about the Merchant's trial";
            const BY_SIGMUND = [2641, 3679] as const;
            const state = { trials: { sigmund: 'started' }, trade: TradeStep.thora };
            await stands(TRIALS, 1, BY_SIGMUND, { state });
            self().giveBankItem({ itemId: gameId('rs:weather_forecast'), amount: 1 });
            await walker.talk('Sigmund The Merchant');
            expect(trialsOf(self()).trade).toBe(TradeStep.thora);

            await stands(TRIALS, 1, BY_SIGMUND, { state });
            expect(await hears(walker.talk('Sigmund The Merchant'))).toContain('try and start again at the beginning.');
            expect(trialsOf(self()).trade).toBe(TradeStep.started);
            // And the first of the thirteen answers as he did
            await stands(TRIALS, 1, [2629, 3692]);
            expect(await hears(walker.talk('Sailor', [MERCHANT]))).toContain('That sounds like a fair deal to me');
            expect(trialsOf(self()).trade).toBe(TradeStep.sailor);
        },
        PLAY,
    );

    it(
        "gives again what the Elid's way asks for: the ballad, the robes, the shoes and the statuette",
        async () => {
            await stands(ELID, ElidStage.robedDoorOpen, [3440, 2932]);
            await walker.talk('Ghaslor the Elder', [
                "I am trying to find out the cause of this town's curse.",
                'River spirits, what are they?',
            ]);
            expect(counts('rs:ballad')).toEqual([1]);

            await stands(ELID, ElidStage.robedDoorOpen, [3422, 2928]);
            await walker.use('Cupboard', 'Open', { near: { x: 3420, y: 2930 } });
            for (let search = 0; search < 3; search++) {
                await walker.use('Cupboard', 'Search', { near: { x: 3420, y: 2930 } });
            }
            expect(counts('rs:torn_robe', 'rs:torn_robe:6789')).toEqual([1, 1]);

            // By a candle: the crevice is dark, and what bites there shuts a talk
            await stands(ELID, ElidStage.hasStatuette, [3371, 9318], { items: ['rs:lit_candle'] });
            expect(await hears(walker.talk('Genie'))).toContain('I will go and get one then.');
            expect(counts('rs:statuette:6785')).toEqual([0]);

            await stands(ELID, ElidStage.hasStatuette, [3439, 2914]);
            await walker.take('rs:shoes');
            expect(counts('rs:shoes')).toEqual([1]);

            // Out of the mayor's sight
            await stands(ELID, ElidStage.hasStatuette, [3371, 9318], { items: ['rs:shoes', 'rs:knife', 'rs:lit_candle'] });
            await walker.combine('rs:knife', 'rs:shoes');
            expect(counts('rs:sole')).toEqual([2]);
            expect(await hears(walker.talk('Genie'))).toContain("It's good doing business with you again.");
            expect(counts('rs:sole', 'rs:statuette:6785')).toEqual([1, 1]);
        },
        PLAY,
    );

    it(
        'changes a second golden key at the monument, once the iron one is lost',
        async () => {
            const MONUMENT = { x: 3416, y: 9890 };
            for (let lost = 0; lost < 2; lost++) {
                // The first of the seven has the key in this round
                await stands(PRIEST_IN_PERIL, PriestStage.findKey, [3418, 9890], { state: { layout: 6 }, items: ['rs:golden_key'] });
                await walker.useOn('rs:golden_key', 'Monument', 'object', { near: MONUMENT });
                expect(counts('rs:golden_key', 'rs:iron_key')).toEqual([0, 1]);
            }
            expect(stage(PRIEST_IN_PERIL)).toBe(PriestStage.findKey);
        },
        PLAY,
    );

    it(
        'has the three pieces of the map to Crandor again, the whole map lost with the ship already mended',
        async () => {
            const state = { oracle: Oracle.throughTheDoor, knowsAboutShield: true, knowsAboutGoblin: true, nedHired: true, planks: 3 };
            const searches = async (at: readonly [number, number], chest: { x: number; y: number }): Promise<string> => {
                await stands(DRAGON_SLAYER, DragonStage.repairedShip, at, { state });
                await walker.use('Chest', 'Open', { near: chest });
                return await hears(walker.use('Chest', 'Search', { near: chest }));
            };
            expect(await searches([3051, 9840], { x: 3057, y: 9841 })).toContain('You find a map piece in the chest.');
            expect(counts('rs:map_part:1537')).toEqual([1]);
            expect(await searches([2936, 9656], { x: 2935, y: 9657 })).toContain('You find a map piece in the chest.');
            expect(counts('rs:map_part')).toEqual([1]);

            await stands(DRAGON_SLAYER, DragonStage.repairedShip, [3011, 3186], { state });
            self().giveItem({ itemId: gameId('rs:coins'), amount: 10_000 });
            await walker.talk('Wormbrain', [
                "I believe you've got a piece of map that I need.",
                'I suppose I could pay you for the map piece...',
                'Alright then, 10,000 it is.',
            ]);
            expect(counts('rs:map_part:1536', 'rs:coins')).toEqual([1, 0]);
            give('rs:map_part', 'rs:map_part:1537');
            await walker.combine('rs:map_part', 'rs:map_part:1536');
            expect(counts('rs:crandor_map')).toEqual([1]);
        },
        PLAY,
    );

    it(
        "has Filliman's spell again with all but the stones done, and a second sickle blessed in the grotto's water",
        async () => {
            self().setQuestProgress('rs:the_restless_ghost', 'complete');
            // The camp's own stay away: a blow shuts whatever is open
            for (const npc of scene.world.npcList) {
                if (npc?.key === 'rs:ghast' && npc.position.distanceBetween(new Position(3440, 3338, 0)) <= 25) {
                    npc.kill(false);
                }
            }
            await stands(NATURE_SPIRIT, SpiritStage.shownFungus, [3440, 3337], { items: ['rs:ghostspeak_amulet'] });
            await walker.item('rs:ghostspeak_amulet', 'Wear');
            const said = await hears(walker.use('Grotto', 'Enter', { choices: ['Could I have another bloom scroll please?'] }));
            expect(said).toContain('Sure, but please look after this one.');
            expect(counts('rs:druidic_spell')).toEqual([1]);

            await stands(NATURE_SPIRIT, SpiritStage.sickleBlessed, [3442, 9737], { items: ['rs:silver_sickle'] });
            await walker.useOn('rs:silver_sickle', 'Grotto', 'object');
            await walker.outcome();
            expect(counts('rs:silver_sickle', 'rs:silver_sickle_b')).toEqual([0, 1]);
        },
        PLAY,
    );

    it(
        'sends out once more who has lost the talisman with the Draugen in it',
        async () => {
            const state = { trials: { sigli: 'started' }, hasBeatenDraugen: true };
            await stands(TRIALS, 1, [2660, 3652], { state });
            expect(await hears(walker.talk('Sigli the Huntsman'))).toContain('Take this and try once more.');
            expect(counts('rs:hunters_talisman', 'rs:hunters_talisman:3697')).toEqual([0, 1]);
            expect(trialsOf(self()).hasBeatenDraugen).toBe(false);
        },
        PLAY,
    );
});

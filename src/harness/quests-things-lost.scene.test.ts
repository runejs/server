import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { QUEST_ID as DEMON_SLAYER, Stage as DemonStage } from '@plugins/quests/demon-slayer/stages';
import { QUEST_ID as DRAGON_SLAYER, Stage as DragonStage, Oracle } from '@plugins/quests/dragon-slayer/stages';
import { QUEST_ID as ERNEST, Stage as ErnestStage } from '@plugins/quests/ernest-the-chicken/stages';
import { Stage as ArenaStage, QUEST_ID as FIGHT_ARENA } from '@plugins/quests/fight-arena/stages';
import { Stage as CultStage, QUEST_ID as HAZEEL_CULT } from '@plugins/quests/hazeel-cult/stages';
import { QUEST_ID as MONKS_FRIEND, Stage as MonkStage } from '@plugins/quests/monks-friend/stages';
import { QUEST_ID as NATURE_SPIRIT, Stage as SpiritStage } from '@plugins/quests/nature-spirit/stages';
import { QUEST_ID as PIRATES_TREASURE, Stage as TreasureStage } from '@plugins/quests/pirates-treasure/stages';
import { BLESSED_WATER, MURKY_WATER, QUEST_ID as PRIEST_IN_PERIL, Stage as PriestStage } from '@plugins/quests/priest-in-peril/stages';
import { QUEST_ID as PRINCE_ALI, Stage as RescueStage } from '@plugins/quests/prince-ali-rescue/stages';
import { Stage as MorttonStage, QUEST_ID as SHADES } from '@plugins/quests/shades-of-mortton/stages';
import { Priest, QUEST_ID as STORM, Stage as StormStage } from '@plugins/quests/shadow-of-the-storm/stages';
import { Phoenix, QUEST_ID as SHIELD_OF_ARRAV } from '@plugins/quests/shield-of-arrav/stages';
import { QUEST_ID as ELID, Stage as ElidStage } from '@plugins/quests/spirits-of-the-elid/stages';
import { QUEST_ID as IKOV, Stage as IkovStage } from '@plugins/quests/temple-of-ikov/stages';
import { LyreStep, QUEST_ID as TRIALS, TradeStep, stateOf as trialsOf } from '@plugins/quests/the-fremennik-trials/stages';
import { QUEST_ID as KNIGHTS_SWORD, Stage as SwordStage } from '@plugins/quests/the-knights-sword/stages';
import { QUEST_ID as TRIBAL_TOTEM, Stage as TotemStage } from '@plugins/quests/tribal-totem/stages';
import { QUEST_ID as VAMPIRE_SLAYER, Stage as VampireStage } from '@plugins/quests/vampire-slayer/stages';
import { Stage as HouseStage, QUEST_ID as WITCHS_HOUSE } from '@plugins/quests/witchs-house/stages';
import { ArenaStage as MageStage, arenaStageOf, setArenaStage } from '@plugins/world/mage-arena/state';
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
        [x, y, level = 0]: readonly [number, number, number?],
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
        self().teleport(new Position(x, y, level));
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
            skills: { hitpoints: 99, defence: 99, crafting: 60, herblore: 15 },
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
        'has the three keys of Silverlight again from Rovin, from Traiborn for as many bones, and out of the sewer',
        async () => {
            await stands(DEMON_SLAYER, DemonStage.gotTraibornKey, [3204, 3494, 2]);
            await walker.talk('Captain Rovin', [
                'Yes I know, but this is important.',
                "There's a demon who wants to invade this city.",
                'Yes, very.',
                "It's not them who are going to fight the demon, it's me.",
                'Otherwise the demon will destroy the city!',
                'Sir Prysin said you would give me the key.',
                'Why did he give you one of the keys then?',
            ]);
            expect(counts('rs:silverlight_key:2400')).toEqual([1]);

            // Washed down the first time: it lies in the sewer again, and asks for no more water
            await stands(DEMON_SLAYER, DemonStage.gotTraibornKey, [3226, 9897], { state: { keyWashed: true } });
            await walker.use('Rusty key', 'Take');
            expect(counts('rs:silverlight_key:2401')).toEqual([1]);

            await stands(DEMON_SLAYER, DemonStage.gotTraibornKey, [3111, 3161, 1], { items: Array(25).fill('rs:bones') });
            expect(await hears(walker.talk('Traiborn'))).toContain("I've lost the key you gave to me.");
            expect(stage(DEMON_SLAYER)).toBe(DemonStage.findBones);
            await walker.talk('Traiborn');
            await walker.outcome([], 12);
            expect([stage(DEMON_SLAYER), ...counts('rs:bones', 'rs:silverlight_key')]).toEqual([DemonStage.gotTraibornKey, 0, 1]);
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

    it(
        "gives again the Duke's shield, the print of Keli's key and the portrait of the sword",
        async () => {
            const SHIELD = "I seek a shield that will protect me from the dragon's breath.";
            for (let lost = 0; lost < 2; lost++) {
                await stands(DRAGON_SLAYER, DragonStage.repairedShip, [3210, 3220, 1], { state: { knowsAboutShield: true } });
                await walker.talk('Duke Horacio', [SHIELD]);
                expect(counts('rs:anti_dragon_shield')).toEqual([1]);
            }

            for (let lost = 0; lost < 2; lost++) {
                await stands(PRINCE_ALI, RescueStage.spokenOsman, [3125, 3245], { items: ['rs:soft_clay'] });
                await walker.talk('Lady Keli', [
                    'Heard of you? You are famous in RuneScape!',
                    'What is your latest plan then?',
                    'Can you be sure they will not try to get him out?',
                    'Could I see the key please?',
                    'Could I touch the key for a moment please?',
                ]);
                expect(counts('rs:soft_clay', 'rs:key_print')).toEqual([0, 1]);
            }

            const CUPBOARD = { x: 2984, y: 3336 };
            const [vyvin] = scene.world.findNpcsByKey('rs:sir_vyvin');
            vyvin.haltRandomMovement();
            vyvin.teleport(new Position(2979, 3338, 2));
            for (let lost = 0; lost < 2; lost++) {
                await stands(KNIGHTS_SWORD, SwordStage.lookingPortrait, [2984, 3335, 2]);
                if (await walker.seen('Cupboard', 'object', { near: CUPBOARD, option: 'Open' })) {
                    await walker.use('Cupboard', 'Open', { near: CUPBOARD });
                }
                await walker.use('Cupboard', 'Search', { near: CUPBOARD });
                expect(counts('rs:portrait')).toEqual([1]);
            }
            vyvin.resumeWandering();
        },
        PLAY,
    );

    it(
        "finds a second key and a second scroll in the Carnilleans' house, for Hazeel",
        async () => {
            const state = { side: 'hazeel' };
            const CHEST = { x: 2571, y: 3269 };
            for (let lost = 0; lost < 2; lost++) {
                await stands(HAZEEL_CULT, CultStage.didTask, [2571, 9670], { state });
                await walker.use(2858, 'Search');
                expect(counts('rs:chest_key:2404')).toEqual([1]);
            }
            for (const at of [CultStage.didTask, CultStage.gaveOrFound]) {
                await stands(HAZEEL_CULT, at, [2572, 3270, 2], { state, items: ['rs:chest_key:2404'] });
                if (await walker.seen('Chest', 'object', { near: CHEST, option: 'Open' })) {
                    await walker.useOn('rs:chest_key:2404', 'Chest', 'object', { near: CHEST });
                }
                await walker.use('Chest', 'Search', { near: CHEST });
                expect([stage(HAZEEL_CULT), ...counts('rs:hazeel_scroll')]).toEqual([CultStage.gaveOrFound, 1]);
            }
            // And the wall still turns for who has lost it on the way out
            await stands(HAZEEL_CULT, CultStage.gaveOrFound, [2572, 3270, 1], { state });
            await walker.use('Wall', 'Knock-at', { near: { x: 2572, y: 3270 } });
            expect(walker.at.y).toBe(3271);
        },
        PLAY,
    );

    it(
        "has the witch's shed key and the boy's ball a second time",
        async () => {
            for (let lost = 0; lost < 2; lost++) {
                await stands(WITCHS_HOUSE, HouseStage.readDiary, [2908, 3471]);
                expect(await hears(walker.use('Fountain', 'Check'))).toContain('Inside it you find a small key.');
                expect(counts('rs:key:2411')).toEqual([1]);
            }
            for (let lost = 0; lost < 2; lost++) {
                await stands(WITCHS_HOUSE, HouseStage.beatExperiment, [2935, 3462]);
                await walker.take('rs:ball');
                expect(counts('rs:ball')).toEqual([1]);
            }
            // Without the key: whoever has beaten what is in there is let in
            await stands(WITCHS_HOUSE, HouseStage.beatExperiment, [2933, 3463]);
            await walker.use('Door', 'Open', { near: { x: 2934, y: 3463 } });
            expect(walker.at.x).toBe(2934);
        },
        PLAY,
    );

    it(
        'has a second shiny key out of the lava caves, and a second pendant from the Guardians',
        async () => {
            for (let lost = 0; lost < 2; lost++) {
                await stands(IKOV, IkovStage.crossedLava, [2629, 9860]);
                await walker.take('rs:shiny_key');
                expect(counts('rs:shiny_key')).toEqual([1]);
            }
            await stands(IKOV, IkovStage.helpsArmadyl, [2643, 9897]);
            expect(await hears(walker.talk(/^Guardian of Armadyl/))).toContain("I've lost the pendant you gave me!");
            expect(counts('rs:armadyl_pendant')).toEqual([1]);
            await walker.talk(/^Guardian of Armadyl/);
            expect(counts('rs:armadyl_pendant')).toEqual([1]);
        },
        PLAY,
    );

    it(
        'has a second rock from Askeladden, and a second fleece from Lalli for the same soup',
        async () => {
            const trials = { olaf: 'started' };
            await stands(TRIALS, 1, [2658, 3658], { state: { trials, lyre: LyreStep.hasRock } });
            expect(await hears(walker.talk('Askeladden'))).toContain('Can I have another rock? I lost mine...');
            expect(counts('rs:pet_rock')).toEqual([1]);
            for (let lost = 0; lost < 2; lost++) {
                await stands(TRIALS, 1, [2771, 3620], { state: { trials, lyre: LyreStep.madeSoup } });
                await walker.talk('Lalli');
                expect(counts('rs:golden_fleece')).toEqual([1]);
            }
        },
        PLAY,
    );

    it(
        "opens the way out of Peer's house to who has lost all that was in the pack with one disk in the mural",
        async () => {
            const MURAL = 'Abstract mural';
            const state = { trials: { peer: 'started' }, house: { isSolved: true, disks: 1, hasOpenedChest: true } };
            await stands(TRIALS, 1, [2634, 3663, 2], { state });
            // The unicorn's eye is in the mural, and the bull's is of wood
            expect(await hears(walker.use("Unicorn's head", 'Study'))).toContain('There is a hole in this unicorn head');
            await walker.use("Bull's head", 'Study');
            await walker.use('Bookcase', 'Search');
            await walker.useOn('rs:red_herring', 'Cooking range', 'object');
            await walker.combine('rs:sticky_red_goop', 'rs:wooden_disk');
            expect(counts('rs:red_disk:3743')).toEqual([1]);
            // The vase, whose chest was opened before
            await walker.use('Chest', 'Open', { near: { x: 2632, y: 3665 } });
            expect(counts('rs:vase:3734')).toEqual([1]);
            self().teleport(new Position(2634, 3663, 0));
            await walker.step(2);
            await walker.useOn('rs:red_disk:3743', MURAL, 'object');
            expect(counts('rs:vase_lid')).toEqual([1]);
            // And the lid out of the mural a second time
            await stands(TRIALS, 1, [2634, 3663]);
            expect(await hears(walker.use(MURAL, 'Study'))).toContain('You take the vase lid back out of the mural.');
            await walker.closeScreen();
            expect(counts('rs:vase_lid')).toEqual([1]);
        },
        PLAY,
    );

    it(
        "has the chest's key again from Frank, and the closet's key and the gauge out of the heap and the fountain",
        async () => {
            for (let lost = 0; lost < 2; lost++) {
                await stands(PIRATES_TREASURE, TreasureStage.receivedKey, [3053, 3252]);
                expect(await hears(walker.talk('Redbeard Frank', ['Do you have anything for trade?']))).toContain(
                    'I took the precaution to have another one made.',
                );
                expect(counts('rs:chest_key')).toEqual([1]);

                await stands(ERNEST, ErnestStage.spokenToOddenstein, [3086, 3360], { items: ['rs:spade'] });
                await walker.use('Compost heap', 'Search');
                expect(counts('rs:key')).toEqual([1]);
                await stands(ERNEST, ErnestStage.spokenToOddenstein, [3089, 3335], { state: { fountainPoisoned: true } });
                await walker.use('Fountain', 'Search', { near: { x: 3087, y: 3334 } });
                expect(counts('rs:pressure_gauge')).toEqual([1]);
            }
        },
        PLAY,
    );

    it(
        "has the guard's armour again out of the chest, the missing half alone too, and his keys of whom he has drunk with",
        async () => {
            const CHEST = { x: 2613, y: 3189 };
            const ARMOUR = ['rs:khazard_helmet', 'rs:khazard_armour'];
            for (const carried of [[], ARMOUR.slice(0, 1), ARMOUR.slice(1)]) {
                await stands(FIGHT_ARENA, ArenaStage.givenKhaliBrew, [2613, 3191], { items: carried });
                if (await walker.seen('Chest', 'object', { near: CHEST, option: 'Open' })) {
                    await walker.use('Chest', 'Open', { near: CHEST });
                }
                await walker.use('Chest', 'Search', { near: CHEST });
                expect(counts(...ARMOUR)).toEqual([1, 1]);
            }
            await stands(FIGHT_ARENA, ArenaStage.givenKhaliBrew, [2615, 3142], { items: ARMOUR });
            for (const piece of ARMOUR) {
                await walker.item(piece, 'Wear');
            }
            expect(await hears(walker.talk(254))).toContain('Here, take my spare set.');
            expect(counts('rs:khazard_cell_keys')).toEqual([1]);
        },
        PLAY,
    );

    it(
        "has a second mirror from under Filliman's bowl, and a second journal out of his tree",
        async () => {
            for (let lost = 0; lost < 2; lost++) {
                await stands(NATURE_SPIRIT, SpiritStage.shownMirror, [3440, 3337]);
                await walker.take('rs:washing_bowl');
                await walker.take('rs:mirror');
                await walker.use('Grotto tree', 'Search');
                expect(counts('rs:mirror', 'rs:journal')).toEqual([1, 1]);
            }
        },
        PLAY,
    );

    it(
        "peels a second label off Handelmort's crate, and has a second stake of Dr Harlow for another beer",
        async () => {
            for (let lost = 0; lost < 2; lost++) {
                await stands(TRIBAL_TOTEM, TotemStage.started, [2649, 3272]);
                await walker.use(2707, 'Investigate');
                expect(counts('rs:address_label')).toEqual([1]);
                await stands(VAMPIRE_SLAYER, VampireStage.toldHowToKill, [3222, 3397], { items: ['rs:beer'] });
                await walker.talk('Dr Harlow');
                expect(counts('rs:beer', 'rs:stake')).toEqual([0, 1]);
            }
        },
        PLAY,
    );

    it(
        'fills a second bucket at the well under the temple, and has it blessed',
        async () => {
            for (let lost = 0; lost < 2; lost++) {
                await stands(PRIEST_IN_PERIL, PriestStage.unlockedCell, [3423, 9893], { items: ['rs:bucket'] });
                await walker.useOn('rs:bucket', 'Well', 'object');
                expect(counts('rs:bucket', MURKY_WATER)).toEqual([0, 1]);
                await stands(PRIEST_IN_PERIL, PriestStage.unlockedCell, [3417, 3489, 2], { items: [MURKY_WATER] });
                await walker.talk('Drezel');
                expect(counts(MURKY_WATER, BLESSED_WATER)).toEqual([0, 1]);
            }
        },
        PLAY,
    );

    it(
        "has a second lever and second boots for the temple's gate, which is open for good once the lever has been pulled",
        async () => {
            const GATE = { near: { x: 2662, y: 9803 } };
            for (let lost = 0; lost < 2; lost++) {
                await stands(IKOV, IkovStage.started, [2654, 9766], { state: { openedSouthGate: false } });
                await walker.take('rs:boots_of_lightness');
                await stands(IKOV, IkovStage.started, [2638, 9820]);
                await walker.take('rs:lever');
                expect(counts('rs:lever')).toEqual([1]);
            }
            await stands(IKOV, IkovStage.started, [2662, 9804]);
            expect(await hears(walker.use('Gate', 'Open', GATE))).toContain("The door won't open!");
            await stands(IKOV, IkovStage.started, [2670, 9805], { items: ['rs:lever'] });
            // Whoever is struck on and on is never done with it, and the lever is out of the bracket again after 200 ticks: the giant bats are sent away
            for (const npc of scene.world.findNearbyNpcs(walker.me.position, 41).filter(({ key }) => key.includes('giant_bat'))) {
                npc.teleport(new Position(2654, 9766, 0));
            }
            await walker.useOn('rs:lever', 'Lever bracket', 'object');
            expect(counts('rs:lever')).toEqual([0]);
            expect(await hears(walker.use('Lever', 'Pull', { near: { x: 2671, y: 9804 } }))).toContain('some hidden machinery.');
            await stands(IKOV, IkovStage.started, [2662, 9804]);
            await walker.go(2662, 9801);
            expect([walker.at.x, walker.at.y]).toEqual([2662, 9801]);
        },
        PLAY,
    );

    it(
        'lays the Staff of Armadyl there again for who has lost it before Lucien had it',
        async () => {
            const STAFF = 'rs:staff_of_armadyl';
            for (let lost = 0; lost < 2; lost++) {
                await stands(IKOV, IkovStage.crossedLava, [2638, 9907]);
                // Where none of the Guardians sees it taken
                for (const npc of scene.world
                    .findNearbyNpcs(walker.me.position, 11)
                    .filter(({ key }) => key.includes('guardian_of_armadyl'))) {
                    npc.teleport(new Position(2643, 9890, 0));
                }
                await walker.take(STAFF);
                expect(counts(STAFF)).toEqual([1]);
            }
        },
        PLAY,
    );

    it(
        "lays the child's blanket in the thieves' cave again, and brings the ladder for who has been down before",
        async () => {
            for (let lost = 0; lost < 2; lost++) {
                await stands(MONKS_FRIEND, MonkStage.looksForBlanket, [2561, 3225]);
                await walker.go(2561, 3223);
                // It comes the tick after; until then the next ladder is another cave's
                await walker.step(2);
                await walker.climb('Climb-down', { x: 2561, y: 3222 });
                expect([walker.at.x, walker.at.y]).toEqual([2561, 9621]);
                await walker.go(2570, 9603);
                await walker.take('rs:child_s_blanket');
                expect(counts('rs:child_s_blanket')).toEqual([1]);
            }
        },
        PLAY,
    );

    it(
        "has the witch's key under the pot and the magnet in the cupboard again, once the diary has been read as well",
        async () => {
            const CUPBOARD = { near: { x: 2898, y: 9873 } };
            for (const at of [HouseStage.foundMagnet, HouseStage.readDiary]) {
                await stands(WITCHS_HOUSE, at, [2899, 3473]);
                expect(await hears(walker.use('Potted plant', 'Look-under'))).toContain('You find a key hidden under the flower pot.');
                await walker.go(2899, 3473);
                await walker.use('Door', 'Open', { near: { x: 2900, y: 3473 } });
                expect(walker.at.x).toBe(2901);

                await stands(WITCHS_HOUSE, at, [2899, 9874]);
                if (await walker.seen('Cupboard', 'object', { ...CUPBOARD, option: 'Open' })) {
                    await walker.use('Cupboard', 'Open', CUPBOARD);
                }
                expect(await hears(walker.use('Cupboard', 'Search', CUPBOARD))).toContain('You find a magnet in the cupboard.');
                expect([stage(WITCHS_HOUSE), ...counts('rs:magnet')]).toEqual([at, 1]);
            }
        },
        PLAY,
    );

    it(
        "has the golem's strange implement in the ruins again for who needs him in the eighth place",
        async () => {
            for (let lost = 0; lost < 2; lost++) {
                await stands(STORM, StormStage.denathGone, [2713, 4911]);
                await walker.take('rs:strange_implement');
                expect(counts('rs:strange_implement')).toEqual([1]);
            }
        },
        PLAY,
    );

    it(
        'has the book of the shield out of the palace bookcase again for who lost it unread, and no more once it is read',
        async () => {
            const BOOKCASE = { near: { x: 3212, y: 3493 } };
            for (let lost = 0; lost < 2; lost++) {
                await stands(SHIELD_OF_ARRAV, Phoenix.started, [3210, 3493]);
                expect(await hears(walker.use(2402, 'Check', BOOKCASE))).toContain('You take the book from the bookcase.');
                expect([stage(SHIELD_OF_ARRAV), ...counts('rs:book')]).toEqual([Phoenix.started, 1]);
            }
            await stands(SHIELD_OF_ARRAV, Phoenix.readBook, [3210, 3493]);
            expect(await hears(walker.use(2402, 'Check', BOOKCASE))).toContain('A large collection of books.');
            expect(counts('rs:book')).toEqual([0]);
        },
        PLAY,
    );

    it(
        "has Herbi Flax's diary on its shelf again, and his serum made anew for who has lost it before Razmire",
        async () => {
            self().setQuestProgress(PRIEST_IN_PERIL, 'complete');
            for (const at of [MorttonStage.notStarted, MorttonStage.madeSerum]) {
                await stands(SHADES, at, [3482, 3278]);
                expect(await hears(walker.use('Shelf', 'Search'))).toContain('You find an interesting looking book on the shelf.');
                expect(counts('rs:diary:3395')).toEqual([1]);
            }
            await stands(SHADES, MorttonStage.madeSerum, [3482, 3278], { items: ['rs:vial:water', 'rs:ashes', 'rs:tarromin'] });
            expect(await hears(walker.combine('rs:ashes', 'rs:vial:water'))).toContain('You mix the ashes into the water.');
            expect(await hears(walker.combine('rs:tarromin', 'rs:unfinished_potion:3406'))).toContain('You make serum 207.');
            expect([stage(SHADES), ...counts('rs:serum_207_3')]).toEqual([MorttonStage.madeSerum, 1]);
        },
        PLAY,
    );

    it(
        "lays a god's cape before who lost theirs before the Guardian had seen it, and he gives the staff for it",
        async () => {
            const lays = async (): Promise<void> => {
                self().inventory.clear();
                self().equipment.clear();
                self().bank.clear();
                self().teleport(new Position(2500, 4718, 0));
                await time.advance(3);
                expect(await hears(walker.use('Statue of Saradomin', 'Pray at'))).toContain('Suddenly a cape appears before you.');
                await walker.take('rs:saradomin_cape');
            };
            setArenaStage(self(), MageStage.Complete);
            await lays();
            await lays();
            expect([arenaStageOf(self()), ...counts('rs:saradomin_cape')]).toEqual([MageStage.PrayedAtStatue, 1]);
            self().teleport(new Position(2508, 4695, 0));
            await time.advance(3);
            await walker.talk('Chamber guardian');
            expect([arenaStageOf(self()), ...counts('rs:saradomin_staff')]).toEqual([MageStage.StaffGiven, 1]);
        },
        PLAY,
    );
});

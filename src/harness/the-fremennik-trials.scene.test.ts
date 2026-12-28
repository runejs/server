import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { combatStateOf, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { comesFor } from '@plugins/quests/own-foe';
import { DRAUGEN, locates } from '@plugins/quests/the-fremennik-trials/hunt';
import { LALLI } from '@plugins/quests/the-fremennik-trials/lalli';
import {
    QUEST_ID,
    TradeStep,
    type Trial,
    fremennikName,
    isFremennik,
    stateOf,
    takesOn,
    trialOf,
    update,
    votesOf,
    wins,
} from '@plugins/quests/the-fremennik-trials/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/** The Fremennik Trials through the client: Brundt, Manni's drinking contest, Olaf's lyre, Sigmund's flower, Sigli's hunt, Swensen's maze, Peer's house and Thorvald's Koschei, by Lost City 289's ticks. */
describe('The Fremennik Trials', () => {
    const PLAY = 900_000;
    const VARP = 347;
    const Seq = { TANKARD: 1327, KEG: 1330, PLAYS: 1321, PUTS_AWAY: 1319 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const self = (): Player => scene.world.findPlayer(scene.username)!;
    const shown = async (): Promise<number> => (await player.varp(VARP)).value;
    const give = (...keys: string[]): void => keys.forEach(key => self().giveItem(key));
    const put = async (x: number, y: number): Promise<void> => {
        self().teleport(new Position(x, y, 0));
        await time.advance(3);
    };
    const begun = (): void => {
        if (!votesOf(self()) && !isFremennik(self())) {
            self().setQuestProgress(QUEST_ID, 1);
        }
    };
    /** What was said in boxes and in the chat meanwhile. */
    const hears = async (doing: Promise<string[]>): Promise<string> => {
        const from = walker.chat.length;
        const said = await doing;
        return [...said, ...walker.chat.slice(from)].join(' ');
    };
    const first = (what: Entry['what'], detail?: number | string): number => ticksOf(journal, what, detail)[0];

    /** To the end of the match, in which nobody speaks for six ticks at a time. */
    const drinksWithManni = async (): Promise<string[]> => [
        ...(await walker.talk('Manni the Reveller', ['Yes'])),
        ...(await walker.outcome([], 9)),
    ];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 347, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 2659, y: 3667, level: 0 },
            skills: { crafting: 40, fletching: 25, woodcutting: 40, hitpoints: 60 },
            inventory: ['rs:tinderbox', 'rs:beer'].map(gameId),
            settings: { runEnabled: true },
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        self().giveItem({ itemId: gameId('rs:coins'), amount: 1000 });
        journal = keepJournal(walker.me);
    }, 240_000);
    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'begins with Brundt, who tells the tribe',
        async () => {
            const told = await walker.talk('Brundt the Chieftain', [
                'Do you have any quests?',
                'Yes, I am interested.',
                'I want to become a Fremennik!',
            ]);
            expect(told.join(' ')).toContain('If you can gain the support of seven of the twelve');
            expect([votesOf(self()), await shown()]).toEqual([0, 1]);
            expect(await hears(walker.talk('Brundt the Chieftain'))).toContain("I don't have any votes yet.");
        },
        PLAY,
    );

    it(
        "keeps Manni's keg from whoever he does not drink with",
        async () => {
            begun();
            await walker.go(2659, 3674, 1);
            await walker.take('rs:keg_of_beer', 8).catch(() => undefined);
            expect(walker.count('rs:keg_of_beer')).toBe(0);
            expect(await hears(walker.outcome())).toContain("I don't take kindly to people coming here and stealing my beer!");
            const told = await walker.talk('Manni the Reveller', ['Yes']);
            expect(told.join(' ')).toContain('go and pick up a keg from that table over there');
            expect(trialOf(self(), 'manni')).toBe('started');
        },
        PLAY,
    );

    it(
        'has a souvenir for a beer at the bridge and beer without alcohol in the inn',
        async () => {
            begun();
            takesOn(self(), 'manni');
            await put(2655, 3595);
            expect(await hears(walker.useOn('rs:beer', 'Council workman', 'npc'))).toContain("it don't half make a loud noise!");
            expect([walker.count('rs:strange_object'), walker.count('rs:beer')]).toEqual([1, 0]);

            const [salesman] = activeWorld.findNpcsByKey('rs:poison_salesman');
            await put(salesman.position.x, salesman.position.y - 1);
            const told = await walker.talk('Poison Salesman', ['Talk about the Fremennik Trials', 'Yes']);
            expect(told.join(' ')).toContain("I'll sell you a keg of it for only 250 gold pieces!");
            expect([walker.count('rs:low_alcohol_keg'), walker.count('rs:coins')]).toEqual([1, 750]);
        },
        PLAY,
    );

    it(
        'is lost with beer in the keg, and the weak beer is seen by Manni',
        async () => {
            begun();
            takesOn(self(), 'manni');
            if (!walker.count('rs:low_alcohol_keg')) {
                give('rs:low_alcohol_keg');
            }
            await put(2659, 3674);
            await walker.take('rs:keg_of_beer');
            expect(await hears(walker.combine('rs:low_alcohol_keg', 'rs:keg_of_beer'))).toContain(
                'Thinking of cheating my test, outerlander?',
            );
            expect(walker.count('rs:low_alcohol_keg')).toBe(1);

            journal.splice(0);
            const told = await drinksWithManni();
            const his = first('line', 'The Fremennik drinks his tankard first. He staggers a little bit.');
            const mine = first('line', 'You drink from your keg. You feel extremely drunk...');
            expect(mine - his).toBe(5);
            expect(ticksOf(journal, 'gesture', Seq.KEG)).toEqual([mine]);
            expect(told.join(' ')).toContain("Come back if'n you fanshy a rematch!");
            expect([walker.count('rs:keg_of_beer'), votesOf(self())]).toEqual([0, 0]);
        },
        PLAY,
    );

    it(
        'is won once a bang in the pipe turns all heads',
        async () => {
            begun();
            takesOn(self(), 'manni');
            give(...['rs:strange_object', 'rs:low_alcohol_keg', 'rs:keg_of_beer'].filter(key => !walker.count(key)));
            await put(2665, 3674);
            await walker.combine('rs:tinderbox', 'rs:strange_object');
            expect(walker.count('rs:lit_strange_object')).toBe(1);
            const said = await hears(walker.useOn('rs:lit_strange_object', 'Pipe', 'object'));
            expect(said).toContain('That is going to make a really loud bang when it goes off!');
            expect(walker.count('rs:lit_strange_object')).toBe(0);

            await put(2659, 3674);
            await walker.combine('rs:low_alcohol_keg', 'rs:keg_of_beer');
            expect([walker.count('rs:low_alcohol_keg'), walker.count('rs:keg_of_beer')]).toEqual([0, 1]);
            const before = votesOf(self());
            const told = await drinksWithManni();
            expect(told.join(' ')).toContain('getsh my vote atta consh.. counsh... gets my vote!');
            expect([trialOf(self(), 'manni'), votesOf(self()) - before]).toEqual(['won', 1]);
        },
        PLAY,
    );

    it(
        'goes off in the pack of whoever holds it too long, once for all of them',
        async () => {
            await put(2665, 3674);
            give('rs:strange_object', 'rs:strange_object');
            await walker.combine('rs:tinderbox', 'rs:strange_object');
            await walker.combine('rs:tinderbox', 'rs:strange_object');
            journal.splice(0);
            await time.advance(170);
            const bang = first('line', 'The strange object you lit earlier explodes in your inventory!');
            expect(ticksOf(journal, 'hurt', 2)).toEqual([bang]);
            expect([walker.count('rs:lit_strange_object'), walker.count('rs:strange_object')]).toEqual([0, 1]);
        },
        PLAY,
    );

    it(
        'has a troll give his golden fleece for soup of a stone',
        async () => {
            begun();
            await put(2672, 3682);
            expect(await hears(walker.talk('Olaf the Bard', ['Yes']))).toContain('We always need more music lovers here!');
            expect(await hears(walker.talk('Olaf the Bard', ["I don't need a reminder"]))).toContain(
                'A raw shark, manta ray, or sea turtle',
            );

            await put(2771, 3620);
            expect(await hears(walker.talk('Lalli', ['Other human?']))).toContain('Human call itself Askeladden!');
            await put(2658, 3658);
            expect(await hears(walker.talk('Askeladden'))).toContain('A pet ROCK!');
            expect(walker.count('rs:pet_rock')).toBe(1);
            await put(2771, 3620);
            expect(await hears(walker.talk('Lalli'))).toContain('You have a cunning plan to trick this troll.');

            // He strolls, and speaks up at the pot only within five tiles of whoever stands there, as in Lost City
            const [lalli] = scene.world.findNpcsByKey(LALLI);
            lalli.haltRandomMovement();
            lalli.teleport(lalli.initialPosition.copy());
            give('rs:cabbage', 'rs:potato', 'rs:onion');
            for (const key of ['rs:onion', 'rs:cabbage', 'rs:pet_rock']) {
                expect(await hears(walker.useOn(key, "Lalli's Stew", 'object'))).toContain('Not just yet...');
            }
            expect(await hears(walker.useOn('rs:potato', "Lalli's Stew", 'object'))).toContain('That are delicious!');
            lalli.resumeWandering();
            expect(await hears(walker.talk('Lalli'))).toContain('All you got is worthless golden fleece!');
            expect(walker.count('rs:golden_fleece')).toBe(1);
        },
        PLAY,
    );

    it(
        'makes a lyre of the swaying tree, which the spirit of the lake blesses for a shark',
        async () => {
            begun();
            takesOn(self(), 'olaf');
            give('rs:steel_axe', 'rs:knife', ...['rs:golden_fleece'].filter(key => !walker.count(key)));
            await put(2738, 3636);
            await walker.use('Swaying tree', 'Cut-branch');
            expect(walker.count('rs:branch')).toBe(1);
            await walker.combine('rs:knife', 'rs:branch');
            // Not on Rellekka's own
            await put(2618, 3659);
            expect(await hears(walker.useOn('rs:golden_fleece', 'Spinning wheel', 'object'))).toContain('Only Fremenniks may use this');
            self().teleport(new Position(2711, 3472, 1));
            await time.advance(3);
            await walker.useOn('rs:golden_fleece', 'Spinning wheel', 'object');
            await walker.combine('rs:golden_wool', 'rs:unstrung_lyre');
            expect(walker.count('rs:lyre')).toBe(1);

            give('rs:raw_lobster', 'rs:raw_shark');
            await put(2626, 3600);
            await walker.useOn('rs:raw_lobster', 'Strange altar', 'object');
            expect([walker.count('rs:raw_lobster'), walker.count('rs:lyre')]).toEqual([1, 1]);
            expect(await hears(walker.useOn('rs:raw_shark', 'Strange altar', 'object'))).toContain(
                'Many thanks for the offering outerlander.',
            );
            expect([walker.count('rs:raw_shark'), walker.count('rs:lyre'), walker.count('rs:enchanted_lyre')]).toEqual([0, 0, 1]);
        },
        PLAY,
    );

    it(
        'sings four verses on the stage, past a bouncer who lets nobody through without a lyre',
        async () => {
            begun();
            takesOn(self(), 'olaf');
            const blessed = walker.count('rs:enchanted_lyre');
            for (let lyre = 0; lyre < blessed; lyre++) {
                self().removeFirstItem('rs:enchanted_lyre');
            }
            await put(2668, 3683);
            const refused = await walker.use('Door', 'Open', { near: { x: 2667, y: 3683 }, choices: ['Murphy Row The Boat Ashore'] });
            expect(refused.join(' ')).toContain("You're a bard like I'm a goblin.");
            expect(walker.at.x).toBeGreaterThanOrEqual(2667);

            give('rs:enchanted_lyre');
            await walker.use('Door', 'Open', { near: { x: 2667, y: 3683 } });
            await walker.go(2659, 3684);
            const before = votesOf(self());
            journal.splice(0);
            await walker.item('rs:enchanted_lyre', 'Play');
            const told = await hears(walker.outcome([], 30));
            const verses = ticksOf(journal, 'gesture', Seq.PLAYS);
            expect(verses.map(each => each - verses[0])).toEqual([0, 4, 8, 12]);
            expect(first('line', 'Your lyre is perfectly tuned.') - verses[0]).toBe(16);
            expect(ticksOf(journal, 'jingle')).toHaveLength(5);
            expect(told).toContain('I hope we can duet together soon!');
            expect([trialOf(self(), 'olaf'), votesOf(self()) - before]).toEqual(['won', 1]);
            expect([walker.count('rs:enchanted_lyre'), walker.count('rs:lyre')]).toEqual([0, 1]);
        },
        PLAY,
    );

    it(
        "goes through thirteen wishes for Sigmund's flower, and back by thirteen things",
        async () => {
            const MERCHANT = "Ask about the Merchant's trial";
            /** Each in turn, where they stand, and the thing they give on the way back. */
            const CHAIN: [name: string, at: [number, number], gives: string][] = [
                ['Sailor', [2629, 3692], 'rs:exotic_flower'],
                ['Olaf the Bard', [2672, 3682], 'rs:fremennik_ballad'],
                ['Yrsa', [2625, 3674], 'rs:sturdy_boots'],
                ['Brundt the Chieftain', [2659, 3667], 'rs:fiscal_statement'],
                ['Sigli the Huntsman', [2660, 3652], 'rs:hunters_map'],
                ['Skulgrimen', [2663, 3693], 'rs:custom_bow_string'],
                ['Fisherman', [2641, 3698], 'rs:unusual_fish'],
                ['Swensen the Navigator', [2646, 3659], 'rs:sea_fishing_map'],
                ['Peer the Seer', [2634, 3669], 'rs:weather_forecast'],
                ['Thorvald the Warrior', [2666, 3692], 'rs:warriors_contract'],
                ['Manni the Reveller', [2659, 3674], 'rs:champions_token'],
                ['Thora the Barkeep', [2662, 3674], 'rs:legendary_cocktail'],
                ['Askeladden', [2658, 3659], 'rs:promissory_note'],
            ];
            const ask = async (name: string, [x, y]: [number, number], choices: string[]): Promise<string> => {
                await put(x, y);
                return await hears(walker.talk(name, choices, name.startsWith('Thora') ? 'Talk to' : 'Talk-to'));
            };
            begun();
            self().giveItem({ itemId: gameId('rs:coins'), amount: 5000 });
            expect(await ask('Sigmund The Merchant', [2641, 3679], ['Yes'])).toContain('No help at ALL?');
            for (const [name, at] of CHAIN.slice(0, -1)) {
                await ask(name, at, [MERCHANT]);
            }
            expect(stateOf(self()).trade).toBe(TradeStep.thora);
            for (const [name, at, gives] of [...CHAIN].reverse()) {
                await ask(name, at, name === 'Askeladden' ? [MERCHANT, 'Yes'] : [MERCHANT]);
                expect([name, walker.count(gives)]).toEqual([name, 1]);
            }
            const before = votesOf(self());
            expect(await ask('Sigmund The Merchant', [2641, 3679], [])).toContain('Your merchanting skills might even match my own!');
            expect([trialOf(self(), 'sigmund'), votesOf(self()) - before, walker.count('rs:exotic_flower')]).toEqual(['won', 1, 0]);
        },
        PLAY,
    );

    it(
        'hunts the Draugen by its talisman, and shuts it up in there',
        async () => {
            begun();
            await put(2660, 3652);
            const told = await walker.talk('Sigli the Huntsman', ["What's a Draugen?", 'Yes']);
            expect(told.join(' ')).toContain('it will let you track the Draugen');
            expect(walker.count('rs:hunters_talisman:3697')).toBe(1);

            const says = async (): Promise<string> => {
                journal.splice(0);
                await walker.item('rs:hunters_talisman:3697', 'Locate');
                await time.advance(2);
                return journal
                    .filter(({ what }) => what === 'line')
                    .map(({ detail }) => detail)
                    .at(-1) as string;
            };
            // Two clicks read in one go send one butterfly out
            await Promise.all([1, 2].map(() => locates({ player: self() } as Parameters<typeof locates>[0])));
            expect(activeWorld.findNpcsByKey('rs:butterfly:1280')).toHaveLength(1);
            expect(await says()).toMatch(/^The talisman guides you (north|south|east|west|(north|south)-(east|west))\.$/);
            const butterfly = activeWorld.findNpcsByKey('rs:butterfly:1280')[0];
            // It flutters on meanwhile
            butterfly.haltRandomMovement();
            await put(butterfly.position.x, butterfly.position.y);
            expect(await says()).toBe('The Draugen is here! Beware!');
            const draugen = activeWorld.findNpcsByKey('rs:the_draugen')[0];
            await time.advance(6);
            expect(combatStateOf(draugen).target).toBe(self());

            journal.splice(0);
            dealDamage(draugen, { damage: 60, source: self(), atOnce: true });
            await time.advance(2);
            expect(ticksOf(journal, 'line', "You absorb the Draugen's essence into your talisman.")).toHaveLength(1);
            expect(draugen.exists).toBe(false);
            expect([walker.count('rs:hunters_talisman:3697'), walker.count('rs:hunters_talisman')]).toEqual([0, 1]);

            await put(2660, 3652);
            const before = votesOf(self());
            expect(await hears(walker.talk('Sigli the Huntsman'))).toContain('I saw the entire hunt.');
            expect([trialOf(self(), 'sigli'), votesOf(self()) - before, walker.count('rs:hunters_talisman')]).toEqual(['won', 1, 0]);
        },
        PLAY,
    );

    it(
        "walks Swensen's maze from room to room, by one portal in each",
        async () => {
            begun();
            await put(2645, 3659);
            const told = await walker.talk('Swensen the Navigator', ['Yes']);
            expect(told.join(' ')).toContain('this maze was designed by myself');
            await walker.use('Ladder', 'Climb-down', { near: { x: 2644, y: 3657 } });
            expect(walker.at).toMatchObject({ x: 2631, y: 10004 });
            // A wrong one, and the rope out
            await walker.use('Portal', 'Use', { near: { x: 2628, y: 10005 } });
            await walker.use('Escape rope', 'Climb-up');
            expect(walker.at.y).toBeLessThan(3700);

            await walker.use('Ladder', 'Climb-down', { near: { x: 2644, y: 3657 } });
            const RIGHT: [number, number][] = [
                [2631, 10002],
                [2639, 10015],
                [2656, 10004],
                [2665, 10018],
                [2630, 10023],
                [2656, 10037],
                [2666, 10029],
            ];
            for (const [x, y] of RIGHT) {
                await walker.use('Portal', 'Use', { near: { x, y } });
            }
            const before = votesOf(self());
            expect(await hears(walker.use('Ladder', 'Climb-up', { near: { x: 2665, y: 10037 } }))).toContain('You have finished my maze!');
            expect([trialOf(self(), 'swensen'), votesOf(self()) - before]).toEqual(['won', 1]);
        },
        PLAY,
    );

    it(
        "is a riddle, two disks and frozen water in Peer's house, into which nothing is taken",
        async () => {
            begun();
            const FIRST = { near: { x: 2631, y: 3667 } };
            const LAST = { near: { x: 2636, y: 3667 } };
            const LOCK = 298;
            give(...['rs:pot'].filter(key => !walker.count(key)));
            await put(2632, 3669);
            expect(await hears(walker.talk('Peer the Seer', ['Yes', 'Yes']))).toContain('The task is done.');
            expect([walker.count('rs:pot'), trialOf(self(), 'peer')]).toEqual([0, 'started']);

            update(self(), { riddle: 4 });
            await walker.use('Door', 'Open', { ...FIRST, choices: ['Solve the riddle'] });
            await walker.window();
            expect(await hears(walker.press(LOCK, 57).then(() => walker.outcome()))).toContain('You have failed to solve the riddle.');
            expect(await hears(walker.use('Door', 'Open', { ...FIRST, choices: ['Read the riddle'] }))).toContain(
                'All that live fear my passing.',
            );
            await walker.window();
            // TIME: from A, T is nearer backwards
            for (const [button, times] of [
                [47, 7],
                [50, 8],
                [52, 12],
                [54, 4],
            ]) {
                for (let time = 0; time < times; time++) {
                    await walker.press(LOCK, button);
                }
            }
            expect(await hears(walker.press(LOCK, 57).then(() => walker.outcome()))).toContain('You have solved the riddle!');

            give('rs:pot');
            expect(await hears(walker.use('Door', 'Open', { ...FIRST, choices: ['No'] }))).toContain('I can bring nothing with me');
            expect(walker.at.y).toBeGreaterThanOrEqual(3667);
            self().removeFirstItem('rs:pot');
            await walker.use('Door', 'Open', FIRST);
            expect(walker.at.y).toBe(3666);

            await walker.use('Ladder', 'Climb-up', { near: { x: 2631, y: 3663 } });
            expect(walker.at.level).toBe(2);
            await walker.use('Cupboard', 'Open');
            await walker.use('Cupboard', 'Search');
            await walker.use('Chest', 'Open', { near: { x: 2635, y: 3660 } });
            await walker.use('Chest', 'Search', { near: { x: 2635, y: 3660 } });
            expect([walker.count('rs:empty_bucket'), walker.count('rs:empty_jug')]).toEqual([1, 1]);
            await walker.use("Unicorn's head", 'Study');
            await walker.use("Bull's head", 'Study');
            journal.splice(0);
            await walker.use('Bookcase', 'Search');
            expect(
                first('line', 'Hidden behind some old books, you find a red herring.') - first('line', 'You search the bookcase...'),
            ).toBe(4);
            expect(await hears(walker.useOn('rs:red_herring', 'Cooking range', 'object'))).toContain('peels off separately');
            await walker.combine('rs:sticky_red_goop', 'rs:wooden_disk');
            expect([walker.count('rs:red_disk:3743'), walker.count('rs:wooden_disk'), walker.count('rs:herring')]).toEqual([2, 0, 1]);

            // Five less three is two; five less one is four
            expect(await hears(walker.useOn('rs:empty_bucket', 'Chest', 'object', { near: { x: 2632, y: 3665 } }))).toContain('too light');
            await walker.useOn('rs:empty_bucket', 'Tap', 'object');
            expect(await hears(walker.useOn('rs:full_bucket', 'Chest', 'object', { near: { x: 2632, y: 3665 } }))).toContain('too heavy');
            await walker.combine('rs:full_bucket', 'rs:empty_jug');
            await walker.useOn('rs:full_jug', 'Drain', 'object');
            await walker.combine('rs:2_5ths_full_bucket', 'rs:empty_jug');
            await walker.useOn('rs:empty_bucket', 'Tap', 'object');
            await walker.combine('rs:full_bucket', 'rs:2_3rds_full_jug');
            expect([walker.count('rs:4_5ths_full_bucket'), walker.count('rs:full_jug')]).toEqual([1, 1]);
            await walker.useOn('rs:4_5ths_full_bucket', 'Chest', 'object', { near: { x: 2632, y: 3665 } });
            expect(walker.count('rs:vase:3734')).toBe(1);
            await walker.useOn('rs:vase:3734', 'Tap', 'object');

            await walker.use('Trapdoor', 'Open', { near: { x: 2636, y: 3663 } });
            await walker.use('Trapdoor', 'Climb-down', { near: { x: 2636, y: 3663 } });
            expect(walker.at.level).toBe(0);
            await walker.useOn('rs:red_disk:3743', 'Abstract mural', 'object');
            expect(await hears(walker.useOn('rs:red_disk:3743', 'Abstract mural', 'object'))).toContain(
                'The center of the mural falls out!',
            );
            await walker.use('Abstract mural', 'Study');
            await walker.closeScreen();
            await walker.combine('rs:vase_lid', 'rs:vase_of_water');
            expect(await hears(walker.use('Door', 'Open', LAST))).toContain('This door is locked tightly shut.');

            await walker.use('Ladder', 'Climb-up', { near: { x: 2636, y: 3663 } });
            await walker.useOn('rs:sealed_vase:3740', 'Frozen table', 'object');
            await walker.useOn('rs:frozen_key', 'Cooking range', 'object');
            expect(walker.count('rs:seer_s_key')).toBe(1);
            await walker.use('Trapdoor', 'Climb-down', { near: { x: 2636, y: 3663 } });
            const before = votesOf(self());
            expect(await hears(walker.use('Door', 'Open', LAST))).toContain('I have no choice but to vote in your favour!');
            expect(walker.at.y).toBeGreaterThanOrEqual(3667);
            expect([trialOf(self(), 'peer'), votesOf(self()) - before]).toEqual(['won', 1]);
            // The herring, which is anybody's, is all that comes out of it
            expect(self().inventory.items.filter(item => item)).toEqual([{ itemId: gameId('rs:herring'), amount: 1 }]);
        },
        PLAY,
    );

    describe('Koschei the deathless', () => {
        const FORMS = [
            'rs:koschei_the_deathless',
            'rs:koschei_the_deathless:1291',
            'rs:koschei_the_deathless:1292',
            'rs:koschei_the_deathless:1293',
        ];
        const HITPOINTS = [30, 50, 70, 255];
        const LADDER = { near: { x: 2667, y: 3694 } };
        const standing = (form: number): Npc | undefined => activeWorld.findNpcsByKey(FORMS[form]).find(npc => npc.exists);

        /** Down to him, bare of everything, as he comes. */
        const goesDownToHim = async (): Promise<void> => {
            begun();
            if (trialOf(self(), 'thorvald') === 'won') {
                const { thorvald: _, ...others } = stateOf(self()).trials;
                self().setQuestProgress(QUEST_ID, votesOf(self()));
                update(self(), { trials: others });
            }
            takesOn(self(), 'thorvald');
            self().inventory.clear();
            self().equipment.clear();
            await put(2666, 3693);
            await walker.use('Ladder', 'Climb-down', LADDER);
            expect(walker.at).toMatchObject({ x: 2671, y: 10098, level: 2 });
            for (let waited = 0; !standing(0) && waited < 75; waited++) {
                await time.advance(1);
            }
            expect(standing(0)).toBeDefined();
        };
        /** Through his first three forms, each at its own hitpoints. */
        const beatsThree = async (): Promise<string[]> => {
            const told: string[] = [];
            for (const form of [0, 1, 2]) {
                const koschei = standing(form)!;
                await time.advance(3);
                expect(combatStateOf(koschei).target).toBe(self());
                expect(maxHitpointsOf(koschei)).toBe(HITPOINTS[form]);
                setHitpoints(self(), 60);
                dealDamage(koschei, { damage: HITPOINTS[form], source: self(), atOnce: true });
                told.push(...(await walker.hearOut()));
                expect(standing(form + 1)?.worldIndex).toBe(koschei.worldIndex);
            }
            return told;
        };

        it(
            'lets nobody down with a weapon',
            async () => {
                begun();
                takesOn(self(), 'thorvald');
                give('rs:bronze_dagger');
                await put(2666, 3693);
                expect(await hears(walker.use('Ladder', 'Climb-down', LADDER))).toContain('any armour or weaponry of any kind.');
                expect(walker.at.level).toBe(0);
            },
            PLAY,
        );

        it(
            'comes back three times, stronger, and has a blade for whoever beats him then',
            async () => {
                await goesDownToHim();
                const told = (await beatsThree()).join(' ');
                expect(told).toContain('I will not hold back so much this time!');
                expect(told).toContain('This time you lose your prayer');
                expect(self().skills.prayer.level).toBe(0);
                const before = votesOf(self());
                await time.advance(3);
                // Nobody's blow, as a ring of recoil's is, wins as well
                dealDamage(standing(3)!, { damage: 255, atOnce: true });
                await time.advance(2);
                expect(await hears(walker.outcome())).toContain('to defeat ME?!?!');
                expect([walker.count('rs:fremennik_blade'), votesOf(self()) - before]).toEqual([1, 1]);
                expect(standing(3)).toBeUndefined();
                await walker.use('Ladder', 'Climb-up');
                expect(walker.at).toMatchObject({ level: 0 });
            },
            PLAY,
        );

        it(
            'has lost nothing to whoever leaves the world before he has said they won',
            async () => {
                await goesDownToHim();
                await beatsThree();
                const before = votesOf(self());
                await time.advance(3);
                dealDamage(standing(3)!, { damage: 255, source: self(), atOnce: true });
                await time.advance(3);
                expect(await walker.isTalking()).toBe(true);
                await scene.relog(time);
                await time.advance(3);
                expect([walker.count('rs:fremennik_blade'), votesOf(self()) - before]).toEqual([1, 1]);
                expect(trialOf(self(), 'thorvald')).toBe('won');
                expect(walker.at).toMatchObject({ x: 2666, y: 3694, level: 0 });
            },
            PLAY,
        );

        it(
            'gives his vote to whoever falls to the last, who wakes on the roof',
            async () => {
                // Fled from, it still stands somewhere
                const draugen = await comesFor(self(), DRAUGEN, { refusal: '', stays: 1000 });
                await goesDownToHim();
                await beatsThree();
                const before = votesOf(self());
                setHitpoints(self(), 1);
                for (let waited = 0; votesOf(self()) === before && waited < 100; waited++) {
                    await time.advance(1);
                }
                const { observations } = await time.advance(14);
                expect(walker.at).toMatchObject({ x: 2667, y: 3692, level: 1 });
                // Down on the knee, and up from it nine ticks on
                const moves = observations.filter(({ type, id }) => type === 'self.animation' && [1331, 1332].includes(Number(id)));
                expect(moves.map(({ tick, id }) => [id, tick - moves[0].tick])).toEqual([
                    [1331, 0],
                    [1332, 9],
                ]);
                expect(await hears(walker.outcome())).toContain('The death was your own!');
                expect([votesOf(self()) - before, self().skills.hitpoints.level]).toEqual([1, 60]);
                expect([standing(3), draugen?.exists]).toEqual([undefined, true]);
                await walker.use('Ladder', 'Climb-down');
                expect(walker.at.level).toBe(0);
            },
            PLAY,
        );
    });

    it(
        "refuses an outerlander the town's own fires and tools, but not Borrokar's fire",
        async () => {
            begun();
            // One shrimp: of two one is asked how many
            give('rs:raw_shrimp', 'rs:soft_clay', 'rs:bronze_bar', 'rs:hammer');
            await put(2658, 3669);
            const refused = 'Only members of the Fremennik may use this fire.';
            expect(await hears(walker.useOn('rs:raw_shrimp', 'Fire', 'object'))).toContain(refused);
            await put(2680, 3690);
            expect(await hears(walker.useOn('rs:raw_shrimp', 'Fire', 'object'))).not.toContain(refused);
            await put(2619, 3661);
            expect(await hears(walker.use('Spinning wheel', 'Spin'))).toContain('Only Fremenniks may use this spinning wheel.');
            expect(await hears(walker.use('Furnace', 'Smelt'))).toContain('Only Fremenniks may use this furnace.');
            expect(await hears(walker.useOn('rs:bronze_bar', 'Anvil', 'object'))).toContain('Only Fremenniks may use this anvil.');
            expect(await hears(walker.useOn('rs:soft_clay', "Potter's Wheel", 'object'))).toContain(
                'Only Fremenniks may use this pottery wheel.',
            );
            await put(2682, 3695);
            expect(await hears(walker.use('Gate', 'Open'))).toContain('Only Fremenniks may pass this gate.');
        },
        PLAY,
    );

    it(
        'ends with seven votes, the scroll and a name',
        async () => {
            begun();
            for (const trial of ['manni', 'olaf', 'sigmund', 'sigli', 'swensen', 'peer', 'thorvald'] satisfies Trial[]) {
                takesOn(self(), trial);
                wins(self(), trial);
            }
            await time.advance(1);
            expect(await shown()).toBe(8);
            await put(2659, 3667);
            const told = await walker.talk('Brundt the Chieftain');
            expect(told.join(' ')).toContain('May you bring us honour!');
            expect(isFremennik(self())).toBe(true);
            await time.advance(2);
            expect(await hears(walker.screen())).toContain('3 Quest Points');
            await walker.closeScreen();
            expect(await hears(walker.outcome())).toContain(`You will now be called ${fremennikName(self())}.`);
            expect(await shown()).toBe(10);
        },
        PLAY,
    );

    it(
        'has the town open to its own: its wheel, its mine and new shoes',
        async () => {
            self().setQuestProgress(QUEST_ID, 'complete');
            await time.advance(3);
            await walker.closeScreen();
            self().inventory.clear();
            give('rs:wool');
            await put(2619, 3660);
            await walker.use('Spinning wheel', 'Spin');
            await walker.window();
            await walker.closeScreen();

            await put(2682, 3695);
            await walker.use('Gate', 'Open');
            expect(walker.at.y).toBeGreaterThan(3697);
            await walker.use('Gate', 'Open');
            expect(walker.at.y).toBeLessThanOrEqual(3697);

            // Paid for with the pack full, it lies at their feet
            self().inventory.clear();
            self().giveItem({ itemId: gameId('rs:coins'), amount: 1001 });
            while (self().inventory.hasSpace()) {
                give('rs:wool');
            }
            await put(2771, 3620);
            await walker.talk('Lalli', ['Pay']);
            expect([walker.count('rs:coins'), walker.count('rs:golden_fleece')]).toEqual([1, 0]);
            self().inventory.clear();
            await walker.take('rs:golden_fleece', 5);

            // So does Manni's beer; and the drunk hears their name as everybody sees it
            while (self().inventory.hasSpace()) {
                give('rs:wool');
            }
            await put(2659, 3674);
            expect(await hears(walker.talk('Manni the Reveller'))).toContain('There ya go!');
            expect(walker.count('rs:beer')).toBe(0);
            self().inventory.clear();
            await walker.take('rs:beer', 5);
            expect(await hears(walker.talk('Eldgrim'))).toContain(`${self().displayName}?`);
            expect(self().displayName).not.toBe(self().username);
            self().inventory.clear();

            self().giveItem({ itemId: gameId('rs:coins'), amount: 500 });
            await put(2625, 3674);
            await walker.talk('Yrsa', ["I'd like to change my shoes"]);
            await walker.window();
            await walker.press(200, 99);
            await walker.press(200, 89);
            expect(await hears(walker.outcome())).toContain('Thanks!');
            expect([walker.count('rs:coins'), self().appearance.feetColor]).toEqual([0, 3]);
        },
        PLAY,
    );

    it(
        'lets out whoever comes back to the world inside: of the mine, of the house, and from under it',
        async () => {
            self().teleport(new Position(2671, 10098, 2));
            await time.advance(3);
            await scene.relog(time);
            await time.advance(3);
            expect(walker.at).toMatchObject({ x: 2666, y: 3694, level: 0 });

            await put(2682, 3700);
            await scene.relog(time);
            await time.advance(3);
            await walker.use('Gate', 'Open');
            expect(walker.at.y).toBeLessThanOrEqual(3697);

            self().teleport(new Position(2632, 3662, 2));
            await time.advance(3);
            await scene.relog(time);
            await time.advance(3);
            await walker.use('Trapdoor', 'Climb-down', { near: { x: 2631, y: 3663 } });
            await walker.use('Door', 'Open', { near: { x: 2631, y: 3667 } });
            expect(walker.at.y).toBeGreaterThanOrEqual(3667);
        },
        PLAY,
    );
});

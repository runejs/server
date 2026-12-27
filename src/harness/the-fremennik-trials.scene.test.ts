import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import {
    QUEST_ID,
    TradeStep,
    type Trial,
    fremennikName,
    isFremennik,
    stateOf,
    takesOn,
    trialOf,
    votesOf,
    wins,
} from '@plugins/quests/the-fremennik-trials/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/** The Fremennik Trials through the client: Brundt, Manni's drinking contest Olaf's lyre and Sigmund's flower, by Lost City 289's ticks. */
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
    const first = (what: Entry['what'], detail?: number | string): number => ticksOf(journal, what, detail)[0];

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
            expect((await walker.talk('Brundt the Chieftain')).join(' ')).toContain("I don't have any votes yet.");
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
            expect((await walker.outcome()).join(' ')).toContain("I don't take kindly to people coming here and stealing my beer!");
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
            expect((await walker.useOn('rs:beer', 'Council workman', 'npc')).join(' ')).toContain("it don't half make a loud noise!");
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
            expect((await walker.combine('rs:low_alcohol_keg', 'rs:keg_of_beer')).join(' ')).toContain(
                'Thinking of cheating my test, outerlander?',
            );
            expect(walker.count('rs:low_alcohol_keg')).toBe(1);

            journal.splice(0);
            const told = await walker.talk('Manni the Reveller', ['Yes']);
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
            const said = (await walker.useOn('rs:lit_strange_object', 'Pipe', 'object')).join(' ');
            expect(said).toContain('That is going to make a really loud bang when it goes off!');
            expect(walker.count('rs:lit_strange_object')).toBe(0);

            await put(2659, 3674);
            await walker.combine('rs:low_alcohol_keg', 'rs:keg_of_beer');
            expect([walker.count('rs:low_alcohol_keg'), walker.count('rs:keg_of_beer')]).toEqual([0, 1]);
            const before = votesOf(self());
            const told = await walker.talk('Manni the Reveller', ['Yes']);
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
            expect((await walker.talk('Olaf the Bard', ['Yes'])).join(' ')).toContain('We always need more music lovers here!');
            expect((await walker.talk('Olaf the Bard', ["I don't need a reminder"])).join(' ')).toContain(
                'A raw shark, manta ray, or sea turtle',
            );

            await put(2771, 3620);
            expect((await walker.talk('Lalli', ['Other human?'])).join(' ')).toContain('Human call itself Askeladden!');
            await put(2658, 3658);
            expect((await walker.talk('Askeladden')).join(' ')).toContain('A pet ROCK!');
            expect(walker.count('rs:pet_rock')).toBe(1);
            await put(2771, 3620);
            expect((await walker.talk('Lalli')).join(' ')).toContain('You have a cunning plan to trick this troll.');

            give('rs:cabbage', 'rs:potato', 'rs:onion');
            for (const key of ['rs:onion', 'rs:cabbage', 'rs:pet_rock']) {
                expect((await walker.useOn(key, "Lalli's Stew", 'object')).join(' ')).toContain('Not just yet...');
            }
            expect((await walker.useOn('rs:potato', "Lalli's Stew", 'object')).join(' ')).toContain('That are delicious!');
            expect((await walker.talk('Lalli')).join(' ')).toContain('All you got is worthless golden fleece!');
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
            await put(2618, 3659);
            await walker.useOn('rs:golden_fleece', 'Spinning wheel', 'object');
            await walker.combine('rs:golden_wool', 'rs:unstrung_lyre');
            expect(walker.count('rs:lyre')).toBe(1);

            give('rs:raw_lobster', 'rs:raw_shark');
            await put(2626, 3600);
            await walker.useOn('rs:raw_lobster', 'Strange altar', 'object');
            expect([walker.count('rs:raw_lobster'), walker.count('rs:lyre')]).toEqual([1, 1]);
            expect((await walker.useOn('rs:raw_shark', 'Strange altar', 'object')).join(' ')).toContain(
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
            const told = (await walker.outcome([], 30)).join(' ');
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
                return (await walker.talk(name, choices, name.startsWith('Thora') ? 'Talk to' : 'Talk-to')).join(' ');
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
        'ends with seven votes, the scroll and a name',
        async () => {
            begun();
            for (const trial of ['manni', 'olaf', 'sigmund', 'sigli', 'swensen', 'peer', 'thorvald'] satisfies Trial[]) {
                takesOn(self(), trial);
                wins(self(), trial);
            }
            expect(await shown()).toBe(8);
            await put(2659, 3667);
            const told = await walker.talk('Brundt the Chieftain');
            expect(told.join(' ')).toContain('May you bring us honour!');
            expect(isFremennik(self())).toBe(true);
            await time.advance(2);
            expect((await walker.screen()).join(' ')).toContain('3 Quest Points');
            await walker.closeScreen();
            expect((await walker.outcome()).join(' ')).toContain(`You will now be called ${fremennikName(self())}.`);
            expect(await shown()).toBe(10);
        },
        PLAY,
    );
});

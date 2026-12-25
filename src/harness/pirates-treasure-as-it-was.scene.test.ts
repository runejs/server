import { gameId } from '@engine/config/item-keys';
import { CrateRum, Employer, stateOf } from '@plugins/quests/pirates-treasure/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Hands, handsOf } from './util/hands';
import { walkOnFoot } from './util/walk-on-foot';

/**
 * Pirate's Treasure held to research/QUESTS-SHOULD-BE-SO.md, list 13, which was made without looking at our code: the rows that no other scene
 * shows, by their numbers there. 1, 6, 7, 9, 13, 14 and 16 to 20 are in pirates-treasure.scene.test.ts.
 */
describe("Pirate's Treasure, as it was", () => {
    const BY_FRANK = { x: 3051, y: 3248 };
    const BY_THE_SHIP = { x: 3028, y: 3219 };
    const GANGPLANK_TO_KARAMJA = { x: 2956, y: 3144 };
    const ON_KARAMJA = { x: 2956, y: 3146 };
    const BY_ZAMBO = { x: 2927, y: 3144 };
    const BY_LUTHAS = { x: 2940, y: 3152 };
    const CRATE = { x: 2943, y: 3151 };
    const BY_THESSALIA = { x: 3205, y: 3416 };
    const IN_WYDINS_STORE = { x: 3014, y: 3206 };
    const EMPLOYMENT = 'Could you offer me employment on your plantation?';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let i: Hands;

    const packs = async (): Promise<string> => {
        await i.useAt('rs:banana', 'Crate', CRATE, 'Search');
        return i.hearOut([], 20);
    };
    const looksIntoTheCrate = async (): Promise<string[]> => {
        i.chat.splice(0);
        await i.at('Crate', CRATE, 'Search');
        // From wherever one stands in the plantation
        for (let tick = 0; tick < 15 && !i.chat.some(line => line.startsWith('The crate')); tick++) {
            await time.advance(1);
        }
        return i.chat.splice(0);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1313, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({ at: BY_FRANK, inventory: [{ itemId: gameId('rs:coins'), amount: 100 }] });
        ({ player, time } = await scene.begin());
        i = handsOf(scene, player, time);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('2, 3: Frank is asked about treasure, wants rum from Karamja, and is promised it', async () => {
        const said = await i.talkTo('Redbeard Frank', ["I'm in search of treasure.", 'Ok, I will bring you some rum']);
        for (const line of [
            'Arr, Matey!',
            'Do you have anything for trade?',
            'Arr, treasure you be after eh? Well I might be able to tell you where to find some... For a price...',
            'Not right now',
            "Yer a saint, although it'll take a miracle to get it off Karamja.",
        ]) {
            expect(said).toContain(line);
        }
    }, 180_000);

    it('4: walks to the ship and sails to Karamja for 30 coins', async () => {
        await walkOnFoot(player, time, BY_THE_SHIP, 1);
        const said = await i.talkTo('Seaman Lorris', ['Yes please.']);
        expect(said).toContain('The trip will cost you 30 coins.');
        await i.reads('You pay 30 coins and board the ship.');
        expect(await i.hearOut([], 40)).toContain('The ship arrives at Karamja.');
        // Read once the voyage's picture is off the pack
        expect(await i.has('rs:coins')).toBe(70);
        await i.at('Gangplank', GANGPLANK_TO_KARAMJA, 'Cross', 8);
        expect((await player.look(0)).self.position).toMatchObject(ON_KARAMJA);
    }, 180_000);

    it("5: buys rum over Zambo's counter for some 30 coins", async () => {
        await walkOnFoot(player, time, BY_ZAMBO, 1);
        const before = await i.has('rs:coins');
        await i.buys('Zambo', 'rs:karamjan_rum');
        expect(await i.has('rs:karamjan_rum')).toBe(1);
        expect(before - (await i.has('rs:coins'))).toBe(30);
    }, 180_000);

    it('8: Luthas has a word on the customs officer, and work: a crate to fill with bananas', async () => {
        await walkOnFoot(player, time, BY_LUTHAS, 1);
        const said = await i.talkTo('Luthas', ["That customs officer is annoying isn't she?"]);
        expect(said).toContain(EMPLOYMENT);
        // Gk55SKrpRGE (25 February 2013), 3:47 to 3:50
        expect(said).toContain('Really? How interesting. Whereabouts do you send those to?');
        expect(said).toContain('I believe it is run by a man called Wydin.');
        expect(await i.talkTo('Luthas', [EMPLOYMENT])).toContain("If you could fill it up with bananas, I'll pay you 30 gold.");
        expect(stateOf(i.self()).employed).toBe(Employer.plantation);
    }, 180_000);

    it('10: packs bananas one by one, reads how many there are, and gets no eleventh in', async () => {
        await i.give('rs:banana', 11);
        for (let packed = 1; packed <= 3; packed++) {
            expect(await packs()).toContain('You pack a banana into the crate.');
        }
        expect(await i.has('rs:banana')).toBe(8);
        expect(await looksIntoTheCrate()).toContain('The crate has 3 bananas inside.');
        for (let packed = 4; packed <= 10; packed++) {
            await packs();
        }
        expect(await i.has('rs:banana')).toBe(1);
        i.chat.splice(0);
        await i.useAt('rs:banana', 'Crate', CRATE, 'Search');
        await i.reads('The crate is already full.');
        expect(await i.has('rs:banana')).toBe(1);
    }, 240_000);

    it('11, 12: is paid 30 coins for the crate, and for another one after it', async () => {
        for (const again of [true, false]) {
            const before = await i.has('rs:coins');
            i.chat.splice(0);
            const said = await i.talkTo('Luthas');
            expect(said).toContain("I've filled a crate with bananas.");
            expect(said).toContain("Well done, here's your payment.");
            await i.reads('Luthas hands you 30 coins.');
            const after = await i.hearOut([again ? 'Will you pay me for another crate full?' : "Thank you, I'll be on my way"], 40);
            expect(after).toContain("Thank you, I'll be on my way");
            expect(after).toContain('So where are these bananas going to be delivered to?');
            expect((await i.has('rs:coins')) - before).toBe(30);
            expect(await looksIntoTheCrate()).toContain('The crate is completely empty.');
            if (again) {
                await i.give('rs:banana', 9);
                await i.at('Crate', CRATE, 'Fill');
                expect(await i.hearOut([], 20)).toContain('You fill the crate with bananas.');
            }
        }
        expect(stateOf(i.self())).toMatchObject({ employed: 0, crateBananas: 0, crateRum: CrateRum.none });
    }, 240_000);

    it("15: hears from Wydin where white aprons are had, and finds one in Varrock's clothes shop", async () => {
        await i.put(IN_WYDINS_STORE);
        const said = await i.talkTo('Wydin', ['Can I get a job here?']);
        // Gk55SKrpRGE, 4:58 to 5:05
        expect(said).toContain('Where can I get one of those?');
        expect(said).toContain('Well, I get all of mine over at the clothing shop in Varrock. They sell them cheap there.');
        expect(said).toContain("It's the little place just north of here.");
        expect(stateOf(i.self()).employed).toBe(0);
        await i.put(BY_THESSALIA);
        await i.buys('Thessalia', 'rs:white_apron');
        expect(await i.has('rs:white_apron')).toBe(1);
    }, 180_000);
});

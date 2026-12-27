import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { fremennikName } from '@plugins/quests/the-fremennik-trials/stages';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { JARVALD_ON_THE_ISLAND, Traveller, placeJarvald } from './util/waterbirth';

/**
 * Jarvald's boat to Waterbirth Island and back (travel/waterbirth-ship.plugin.ts): 1,000 coins to an outlander and nothing home, his
 * Travel option for one who has sailed before, and a crossing of seven ticks as OSRS records it.
 */
const COINS = gameId('rs:coins');
const CROSSING_SCREEN = 224;
const CROSSING_JINGLE = 171;
const ASKED = 'So do you have the 1,000 coins for my service, and are you ready to leave now?';
const WARNED = 'I suggest you head to the cave with some urgency outerlander';

describe("Jarvald's boat", () => {
    let scene: Scene;
    let time: Lockstep;
    let player: Traveller;
    const coins = () => player.me.inventory.amount(COINS);
    const jingles: { id: number; tick: number }[] = [];
    const listen = (): void => {
        const { outgoingPackets } = player.me;
        const play = outgoingPackets.playQuickSong.bind(outgoingPackets);
        outgoingPackets.playQuickSong = (id, length) => {
            jingles.push({ id, tick: scene.world.currentTick });
            play(id, length);
        };
    };

    /** From the jingle that sets them off to the other shore: the ticks at sea, and what the client shows on the way. */
    const cross = async (x: number, y: number) => {
        await player.until('the crossing', () => player.me.interfaceState.widgetOpen('screen', CROSSING_SCREEN), 12);
        await time.advance(1);
        const { interfaces } = await player.client.look(0);
        await player.until('the other shore', () => player.isAt(x, y), 20);
        const { id: jingle, tick } = jingles[jingles.length - 1];
        // The clock is a tick on by the time the arrival can be seen here
        const ticks = scene.world.currentTick - 1 - tick;
        return { ticks, jingle, screen: interfaces.screen, tabs: interfaces.tabs.flatMap((widget, tab) => (widget > 0 ? [tab] : [])) };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2593 });
        await placeJarvald(scene);
        scene.placePlayer({ at: { x: 2621, y: 3680 }, inventory: [{ itemId: COINS, amount: 999 }] });
        const begun = await scene.begin();
        time = begun.time;
        player = new Traveller(scene.world.findPlayer(scene.username)!, begun.player, time);
        listen();
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('has no Travel option for one who has not sailed, and wants a thousand coins', async () => {
        const jarvald = (await player.client.look(8)).entities.find(({ name }) => name === 'Jarvald')!;
        expect((await player.client.menuFor(jarvald.ref)).options).not.toContain('Travel');
        await player.speakTo('Jarvald', 'Talk-to');
        const said = await player.choose('What Jarvald is doing.', 'Waterbirth Island?', 'Can I come?', 'YES');
        for (const line of [
            'What do you want from me outerlander?',
            'What would you like to ask about?',
            'It is a small crescent-shaped island',
            'An outerlander join us on an honoured hunt???',
            'Let us say... 1,000 coins.',
            'So do you have the 1,000 coins',
        ]) {
            expect(said).toContain(line);
        }
        await player.hear("Sorry, I don't have enough coins.");
        await player.hearOut();
        expect([coins(), player.at]).toEqual([999, [player.at[0], player.at[1], 0]]);
        expect(player.at[1]).toBeLessThan(3700);
    });

    it('takes them over for a thousand', async () => {
        player.me.giveItem({ itemId: COINS, amount: 501 });
        await player.speakTo('Jarvald', 'Talk-to');
        // He sails with the answer
        const moves = jest.spyOn(player.me.outgoingPackets, 'playWidgetAnimation');
        await player.choose('What Jarvald is doing.', 'Can I come?', 'YES');
        const crossing = await cross(2543, 3760);
        // The ship goes over the map
        expect(moves.mock.calls).toContainEqual([CROSSING_SCREEN, 6, 2344]);
        moves.mockRestore();
        expect(crossing).toMatchObject({ ticks: 7, jingle: CROSSING_JINGLE, screen: CROSSING_SCREEN });
        // The friends, ignore and music tabs alone
        expect(crossing.tabs).toEqual([8, 9, 13]);
        expect(coins()).toBe(500);
        await player.hear('The ship arrives at Waterbirth Island.');
        const said = await player.hearOut();
        expect(said).toContain(WARNED);
        const { tabs, screen } = (await player.client.look(0)).interfaces;
        expect(tabs.filter(widget => widget > 0).length).toBeGreaterThan(10);
        expect(screen).not.toBe(CROSSING_SCREEN);
    });

    it('brings them home for nothing, or lets them stay', async () => {
        await player.speakTo('Jarvald', 'Talk-to');
        expect(await player.choose('I want to stay here.')).toContain('Ah, you live yet, outerlander!');
        expect(await player.hearOut()).toContain('A true huntsman at heart!');
        await player.speakTo('Jarvald', 'Travel');
        const said = await player.choose('I wish to return to Rellekka.');
        expect(said).toContain('Have you had your fill of the hunt');
        expect(said).not.toContain('Ah, you live yet');
        await player.hear('Then let us away;');
        await player.next();
        expect((await cross(2620, 3685)).ticks).toBe(7);
        await player.hear('The ship arrives at Rellekka.');
        await player.hearOut();
        expect(coins()).toBe(500);
        // And away on foot
        await player.walk([2621, 3680]);
    });

    it('sails them at once from his Travel option from then on, and still after a logout', async () => {
        await scene.relog(time);
        player = new Traveller(scene.world.findPlayer(scene.username)!, player.client, time);
        listen();
        player.me.giveItem({ itemId: COINS, amount: 500 });
        await time.advance(2);
        await player.speakTo('Jarvald', 'Travel');
        expect(await player.choose('YES')).toContain(ASKED.slice(0, 30));
        await cross(2543, 3760);
        expect(coins()).toBe(0);
        await player.hearOut();
    });

    it('leaves a player who logs out at sea where they can walk', async () => {
        player.me.teleport(new Position(JARVALD_ON_THE_ISLAND.x - 1, JARVALD_ON_THE_ISLAND.y, 0));
        await time.advance(3);
        await player.speakTo('Jarvald', 'Travel');
        await player.choose('I wish to return to Rellekka.');
        await player.hear('Then let us away;');
        await player.next();
        await player.until('the crossing', () => player.me.interfaceState.widgetOpen('screen', CROSSING_SCREEN), 12);
        await scene.relog(time);
        player = new Traveller(scene.world.findPlayer(scene.username)!, player.client, time);
        const [x, y] = player.at;
        await player.walk([x - 1, y]);
        expect((await player.client.look(0)).interfaces.tabs.filter(widget => widget > 0).length).toBeGreaterThan(10);
    });

    it('greets one of the tribe by name, tells of the island and of what they found, and takes them for nothing', async () => {
        player.me.teleport(new Position(2621, 3680, 0));
        await time.advance(3);
        player.me.setQuestProgress('rs:the_fremennik_trials', 'complete');
        player.me.giveItem('rs:circular_hide');
        const name = fremennikName(player.me);
        await player.speakTo('Jarvald', 'Talk-to');
        expect(await player.choose('The animal parts you have collected')).toContain(`Greetings, ${name}!`);
        const shown = await player.hearOut();
        expect(shown).toContain('You show Jarvald the hide...');
        expect(shown).toContain('Sigli might be able to make you some sturdy headgear with that!');
        await player.speakTo('Jarvald', 'Talk-to');
        const said = await player.choose('What Jarvald is doing.', 'Waterbirth Island?', 'Nice hat!', 'Can I come?', 'YES');
        expect(said).toContain('dagger-mouth queen has nested');
        expect(said).toContain(`Of course, ${name}!`);
        await cross(2543, 3760);
        expect(coins()).toBe(0);
        expect(await player.hearOut()).not.toContain(WARNED);
        player.me.teleport(new Position(JARVALD_ON_THE_ISLAND.x - 1, JARVALD_ON_THE_ISLAND.y, 0));
        await time.advance(3);
        await player.speakTo('Jarvald', 'Talk-to');
        expect(await player.choose('I want to stay here.')).toContain(`Ah, ${name}! Such glorious battle`);
        await player.hearOut();
    });
});

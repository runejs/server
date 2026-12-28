import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { fremennikName } from '@plugins/quests/the-fremennik-trials/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { talkInPlace } from './util/talk-in-place';
import { Walker } from './util/walker/walker';

/** Miscellania and Etceteria to a Fremennik whom the longship has just set down there, and who has done nothing for either. */
describe('the two islands to a new Fremennik', () => {
    const PLAY = 240_000;
    const COINS = 'rs:coins';
    const PIER = { x: 2580, y: 3853 };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let people: ReturnType<typeof talkInPlace>;
    const self = (): Player => scene.world.findPlayer(scene.username)!;
    const put = async (x: number, y: number, level = 0): Promise<void> => {
        self().teleport(new Position(x, y, level));
        await walker.step(3);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 359, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 2580, y: 3845 }, skills: { hitpoints: 99, defence: 99, fishing: 99 } });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        people = talkInPlace(scene, time, walker);
        self().setQuestProgress('rs:the_fremennik_trials', 'complete');
        await walker.step(2);
    }, PLAY);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ...['ragnar', 'einar', 'alrik', 'broddi', 'ragnvald', 'thorhild', 'halla', 'rannveig', 'thora', 'valgerd', 'skraeling'].map(
            name => [`rs:${name}`, [], 'Good day.'] as [string, string[], string],
        ),
        ['rs:skraeling:1368', [], 'Good day.'],
        ['rs:skraeling:1389', [], 'Good day.'],
        ['rs:skraeling:1391', [], 'Good day.'],
        ['rs:lumberjack_leif', [], 'Thanks.'],
        ['rs:miner_magnus', [], 'Thanks.'],
        ['rs:fisherman_frodi', [], 'Thanks.'],
        ['rs:derrik', ['Can I use your anvil?'], 'You may.'],
        ['rs:guard:1374', [], 'he will definitely grant you an audience.'],
        ['rs:queen_sigrid', [], '...actually, no.'],
        ['rs:advisor_ghrim', [], 'I should consider the position.'],
        ['rs:prince_brand', [], 'Good day, Your Royal Highness.'],
        ['rs:princess_astrid', [], 'Good day, Your Royal Highness.'],
    ] as [string, string[], string][])(
        'has %s say a word, asked %j',
        async (key, choices, last) => {
            expect((await people.talk(key, choices)).at(-1)).toContain(last);
        },
        PLAY,
    );

    it.each(['arnor', 'haming', 'helga', 'matilda', 'ashild'])(
        'has %s of Etceteria answer a question',
        async name => {
            const said = await people.talk(`rs:${name}`, []);
            expect(said[1]).toContain('Yes?');
            expect(said.length).toBeGreaterThanOrEqual(4);
        },
        PLAY,
    );

    it.each([
        ['rs:greengrocer', `. You've come to the right place for yer greens!`],
        ['rs:fishmonger', '. My fish is fresher than any in Miscellania!'],
    ])(
        'is known by name to %s, who opens the shop',
        async (key, words) => {
            expect((await people.talk(key, [])).join(' ')).toContain(`${fremennikName(self())}${words}`);
            expect(self().interfaceState.widgetOpen('screen')).toBe(true);
            self().interfaceState.closeAllSlots();
        },
        PLAY,
    );

    it(
        'sells flowers, a rake and a sickle for fifteen coins each, and nothing for none',
        async () => {
            expect((await people.talk('rs:flower_girl', [])).at(-1)).toContain(`I don't have enough money.`);
            self().giveItem({ itemId: gameId(COINS), amount: 45 });
            await people.talk('rs:flower_girl', ['Yes, please.']);
            await people.talk('rs:gardener_gunnhild', ['What do you have for sale?', `I'd like a rake, please.`]);
            await people.talk('rs:gardener_gunnhild', [
                'What do you have for sale?',
                'What are iron sickles for?',
                `I'd like an iron sickle, please.`,
            ]);
            expect([COINS, 'rs:flowers:2472', 'rs:rake', 'rs:iron_sickle'].map(key => walker.count(key))).toEqual([0, 1, 1, 1]);
        },
        PLAY,
    );

    it(
        "is halted at the throne room's door",
        async () => {
            await put(2507, 3857, 1);
            const said = await walker.use('Throne Room Door', 'Open', { near: { x: 2506, y: 3857 } });
            expect(said.join(' ')).toContain('Halt! Who goes there?');
        },
        PLAY,
    );

    it(
        'has its stalls robbed, a chest locked, and the tree and the rock that are in hand left alone',
        async () => {
            const { thieving } = self().skills;
            self().skills.setExp('thieving', self().skills.getExpForLevel(99));
            // Nobody to see it
            scene.world.npcList.forEach(npc => npc?.key.startsWith('rs:skraeling') && npc.despawn());
            scene.world.npcList.find(npc => npc?.key === 'rs:greengrocer:1394')!.despawn();
            await put(2517, 3863);
            const before = thieving.exp;
            await walker.use('Veg stall', 'Steal-from', { near: { x: 2517, y: 3862 } });
            expect(walker.chat.join(' ')).toContain('from the vegetable stall.');
            expect(thieving.exp - before).toBeCloseTo(10);
            const from = walker.chat.length;
            await put(2620, 3895);
            await walker.use('Closed chest', 'Open', { near: { x: 2621, y: 3896 } });
            await put(2550, 3866);
            await walker.use('Maple tree', 'Chop down', { near: { x: 2550, y: 3867 } });
            await put(2526, 3891);
            await walker.use('Rocks', 'Mine', { near: { x: 2526, y: 3892 } });
            const said = walker.chat.slice(from).join(' ');
            expect(said).toContain('The chest is locked.');
            expect(said).toContain('Lumberjack Leif is already chopping that down.');
            expect(said).toContain('Miner Magnus is already mining that.');
        },
        PLAY,
    );

    it(
        'gives what is caught there to Fisherman Frodi',
        async () => {
            self().giveItem('rs:lobster_pot');
            // On the pier, beside whichever of the four is nearest by now: they move about
            await put(PIER.x, PIER.y);
            const away = ({ position: { x, y } }: Npc): number => Math.abs(x - PIER.x) + Math.abs(y - PIER.y);
            const [nearest] = scene.world.npcList.filter(npc => npc?.key === 'rs:fishing_spot:1399').sort((a, b) => away(a) - away(b));
            const before = walker.chat.length;
            const GIVEN = 'You catch a lobster and give it to Fisherman Frodi.';
            await walker.useNpc('Fishing spot', 'Cage', { near: nearest.position });
            expect(walker.chat.slice(before)).toContain(GIVEN);
            expect(walker.count('rs:raw_lobster')).toBe(0);
        },
        PLAY,
    );
});

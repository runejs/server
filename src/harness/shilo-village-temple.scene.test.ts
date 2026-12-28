import { soundId } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { Item, QUEST_ID, Stage, notes, notesOf, stageOf } from '@plugins/quests/shilo-village/stages';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { questAt } from './util/quest-at';
import { SentToPlayer } from './util/sent';
import { told } from './util/told';
import { Walker } from './util/walker/walker';

/**
 * Shilo Village from Mosol's warning to the bone shard of Zadimus, by clicks; from one land to another the player is taken by hand. Their Agility and
 * Crafting are far above anybody's, so that no throw of the dice has them slip: how one slips is in shilo-village-cut-short. The page:
 * plans/server/review/quest-shilo-village.md.
 */
describe('Shilo Village, to Ah Za Rhoon and back', () => {
    const PLAY = 900_000;
    let scene: Scene;
    let time: Lockstep;
    let walker: Walker;
    let lines: string[];
    let sent: SentToPlayer;

    const put = async (x: number, y: number, level = 0): Promise<void> => {
        walker.me.interfaceState.closeAllSlots();
        walker.me.teleport(new Position(x, y, level));
        await time.advance(3);
    };
    const give = (...keys: string[]): void => keys.forEach(key => walker.me.giveItem({ itemId: gameId(key), amount: 1 }));
    const heard = (boxes: string[]): string => boxes.join(' / ');
    const stage = (): number => stageOf(walker.me);
    const since = async (act: () => Promise<unknown>): Promise<string[]> => {
        const before = lines.length;
        await act();
        return lines.slice(before);
    };
    const stands = (): [number, number, number] => [walker.at.x, walker.at.y, walker.at.level];
    /** How many cycles into its tick each dig was heard. */
    const digs = (): number[] => sent.sounds.filter(({ id }) => id === soundId('rs:sound/digspade')).map(({ delay }) => delay);
    const MOUND = { x: 2921, y: 2999 };
    const TRUFITUS = [2809, 3086] as const;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 116, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 2882, y: 2951 },
            skills: { hitpoints: 99, defence: 99, attack: 99, strength: 99, agility: 32, crafting: 20 },
            settings: { autoRetaliateEnabled: false },
        });
        const begun = await scene.begin();
        ({ time } = begun);
        walker = new Walker(scene, begun.player, time);
        lines = told(walker.me);
        sent = new SentToPlayer(walker.me, scene.world);
        // Whoever is struck while they read has the scroll shut: the undead are in shilo-village-cut-short
        scene.world.npcList.forEach(npc => npc?.key.startsWith('rs:undead_one') && npc.despawn());
        walker.me.skills.setLevel('hitpoints', 2000);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is sent to Trufitus by Mosol, and with his belt once Trufitus has had his herbs',
        async () => {
            expect(heard(await walker.talk('Mosol Rei'))).toContain('Go and talk to Trufitus at Tai Bwo Wannai');
            questAt(walker.me, 'rs:druidic_ritual', 'complete');
            questAt(walker.me, 'rs:jungle_potion', 'complete');
            const asks = [
                'Why do I need to run?',
                'Rashiliyia? Who is she?',
                'What can we do?',
                "I'll go to see the Shaman.",
                "Yes, I'm sure and I'll take the Wampum belt to Trufitus.",
            ];
            expect(heard(await walker.talk('Mosol Rei', asks))).toContain('Mosol gives you a Wampum belt.');
            expect([walker.count(Item.belt), stage()]).toEqual([1, Stage.notStarted]);
            const again = ["Not yet, I've been busy.", 'Ok. Thanks for your help.'];
            expect(heard(await walker.talk('Mosol Rei', again))).toContain('have you delivered that Wampum Belt');
        },
        PLAY,
    );

    it(
        'shows Trufitus the belt, and promises to look for Ah Za Rhoon',
        async () => {
            await put(...TRUFITUS);
            const boxes = heard(
                await walker.useOn(Item.belt, 'Trufitus', 'npc', {
                    choices: [
                        'Mosol Rei said something about a legend?',
                        'Why was it called Ah Za Rhoon?',
                        'I am going to search for Ah Za Rhoon!',
                        "Yes, I will seriously look for Ah Za Rhoon and I'd appreciate your help.",
                    ],
                }),
            );
            expect(boxes).toContain('You show Trufitus the Wampum belt, he studies it for a long time.');
            expect(boxes).toContain("I'll hold on to this Wampum belt for you for the time being.");
            expect([walker.count(Item.belt), stage()]).toEqual([0, Stage.started]);
            await put(2882, 2951);
            const been = ['Yes, of course!', 'Ok. Thanks for your help.'];
            expect(heard(await walker.talk('Mosol Rei', been))).toContain('have you delivered that Wampum Belt');
            expect(walker.count(Item.belt)).toBe(0);
            await put(...TRUFITUS);
            const where = heard(
                await walker.talk('Trufitus', ["Erm, I don't know where to look?", 'Do you think it was floating on water?']),
            );
            expect(where).toContain('Perhaps on an island or between large bodies of water.');
            expect(stage()).toBe(Stage.foundMound);
        },
        PLAY,
    );

    it(
        'digs the mound, lights the fissure, ropes it, and is let down into the temple',
        async () => {
            await put(2920, 2998);
            expect(heard(await walker.use('Mound of earth', 'Look-at', { near: MOUND }))).toContain('something is buried here.');
            expect(heard(await walker.use('Mound of earth', 'Search', { near: MOUND }))).toContain('You may need some tools');
            expect(stage()).toBe(Stage.searchedMound);

            give(Item.spade, Item.rope, 'rs:lit_candle', Item.chisel);
            expect(await since(() => walker.item(Item.spade, 'Dig').then(() => time.advance(12)))).toEqual([
                'You start digging...',
                'You dig a small hole and almost immediately hit granite.',
                'You excavate the hole a bit more...',
                'And see that there is a small fissure...',
                'You might just be able to crawl through it...',
            ]);
            expect([stage(), digs()]).toEqual([Stage.dugMound, [25]]);

            const goesIn = (): Promise<string[]> => walker.use('Fissure', 'Search', { near: MOUND, choices: ["Yes, I'll give it a go!"] });
            expect(await since(() => walker.useOn(Item.rope, 'Fissure', 'object', { near: MOUND }))).toEqual([
                "It's too dark to clearly see where to fix that.",
            ]);
            expect(heard(await goesIn())).toContain("you're not sure what lies beyond.");
            const lit = heard(await walker.useOn('rs:lit_candle', 'Fissure', 'object', { near: MOUND }));
            expect(lit).toContain('You drop the lit candle into the fissure');
            expect(lit).toContain('Some rope might help here.');
            expect([stage(), walker.count('rs:lit_candle')]).toEqual([Stage.litMound, 0]);
            expect(heard(await goesIn())).toContain('there is a steep drop just after the fissure.');
            expect(heard(await walker.useOn(Item.rope, 'Fissure', 'object', { near: MOUND }))).toContain('You secure the rope well.');
            expect([stage(), walker.count(Item.rope)]).toEqual([Stage.ropedMound, 0]);

            const xp = walker.me.skills.agility.exp;
            const told = await since(goesIn);
            expect(told.at(-1)).toBe('You cleverly use the rope to slowly lower yourself to the floor.');
            expect(stands()).toEqual([2898, 9401, 0]);
            expect([stage(), walker.me.skills.agility.exp - xp]).toEqual([Stage.inAhZaRhoon, 3]);
        },
        PLAY,
    );

    it(
        'cuts the plaque, wriggles through the cave-in, and finds both scrolls and Zadimus',
        async () => {
            for (const skill of ['agility', 'crafting'] as const) {
                walker.me.skills.setLevel(skill, 500);
            }
            await walker.go(2901, 9378, 1);
            expect(heard(await walker.use('Strange looking stone', 'Investigate'))).toContain('the letters stand proud on a plaque');
            expect(heard(await walker.useOn(Item.chisel, 'Strange looking stone', 'object'))).toContain('You cleanly cut the plaque');
            expect(walker.count(Item.plaque)).toBe(1);

            await walker.go(2888, 9374, 1);
            await walker.use('Cave in', 'Search', { choices: ["Yes, I'll wriggle through."] });
            expect(stands()).toEqual([2888, 9283, 0]);
            await walker.go(2886, 9316, 1);
            const moves = { choices: ["Yes, I'll carefully move the rocks to see what's behind them."] };
            expect(heard(await walker.use('Loose rocks', 'Search', moves))).toContain('You gingerly remove a delicate scroll');
            await walker.item(Item.tattered, 'Read');
            await walker.hearOut(['Yes please.']);
            expect((await walker.screen()).join(' ')).toContain('Bervirius, son of King Danthalas, was killed in battle.');
            await walker.closeScreen();

            await walker.go(2938, 9286, 1);
            expect(heard(await walker.use('Old sacks', 'Search'))).toContain('You find a tattered but very ornate scroll');
            expect(await since(() => walker.use('Old sacks', 'Search'))).toContain('You find nothing in the sacks.');
            await walker.item(Item.crumpled, 'Read');
            await walker.hearOut(['Yes please.']);
            expect((await walker.screen()).join(' ')).toContain('protected by necklace wards to keep the Witch');
            await walker.closeScreen();

            await walker.go(2934, 9324, 1);
            const takes = { choices: ['Yes, I may find something else on the corpse.'], quiet: 6 };
            expect(heard(await walker.use('Ancient gallows', 'Search', takes))).toContain('lift the skull through the noose.');
            expect([Item.tattered, Item.crumpled, Item.zadimus].map(key => walker.count(key))).toEqual([1, 1, 1]);
            expect([notesOf(walker.me).readTattered, notesOf(walker.me).readCrumpled]).toEqual([true, true]);
        },
        PLAY,
    );

    it(
        'makes a raft of the table, and is carried through the waterfall and ashore',
        async () => {
            await put(2897, 9378);
            const crafting = walker.me.skills.crafting.exp;
            const told = await since(() => walker.use('Smashed table', 'Craft', { choices: ['A crude raft'], quiet: 34 }));
            expect(told).toEqual([
                'You place it carefully on the water!',
                'You board the raft!',
                'You push off!',
                'You come to a huge waterfall...',
                '...And plough through it!',
                'The raft soon breaks up.',
            ]);
            expect(stands()).toEqual([2931, 2953, 0]);
            expect([stage(), walker.me.skills.crafting.exp - crafting]).toEqual([Stage.leftAhZaRhoon, 3]);
            // No bit of a raft stays behind on the lake
            expect(await walker.seen(2227, 'object')).toBeUndefined();
        },
        PLAY,
    );

    it(
        'shows Trufitus what was found, and lays Zadimus to rest before the statue',
        async () => {
            await put(...TRUFITUS);
            expect(heard(await walker.useOn(Item.plaque, 'Trufitus', 'npc'))).toContain("'Here lies the traitor Zadimus");
            expect(notesOf(walker.me).readPlaque).toBe(true);
            expect(heard(await walker.useOn(Item.crumpled, 'Trufitus', 'npc', { choices: ['Ok, thanks!'] }))).toContain(
                'You must truly have found the temple of Ah Za Rhoon!',
            );
            const ground = ['Is there any sacred ground around here?'];
            expect(heard(await walker.useOn(Item.zadimus, 'Trufitus', 'npc', { choices: ground }))).toContain(
                'The ground in the centre of the village is very sacred to us.',
            );
            await walker.item(Item.zadimus, 'Bury');
            expect(heard(await walker.outcome())).toContain("'Let me rest in a sacred place and assist you I will'");
            expect(walker.count(Item.zadimus)).toBe(1);

            await walker.go(2796, 3088, 0);
            await walker.item(Item.zadimus, 'Bury');
            const spoken = heard(await walker.outcome([], 8));
            expect(spoken).toContain("'I am the key, but only kin may approach her.'");
            expect(spoken).toContain('a shard of bone forces its way to the surface');
            expect(digs()).toEqual([25, 0]);
            expect([walker.count(Item.zadimus), walker.count(Item.shard)]).toEqual([0, 1]);
            expect(await walker.seen('Spirit of Zadimus', 'npc')).toBeUndefined();

            await put(...TRUFITUS);
            const kin = ["I have just buried Zadimus' corpse.", 'The spirit said something about keys and kin?'];
            expect(heard(await walker.talk('Trufitus', kin))).toContain("Rashiliyia's only kin was a son, 'Bervirius'.");
        },
        PLAY,
    );

    it(
        'comes out by the ledge too, from either bank',
        async () => {
            for (const [from, near, to] of [
                [[2939, 9348], { x: 2940, y: 9349 }, [2929, 2946, 0]],
                [[2939, 9354], { x: 2940, y: 9353 }, [2929, 2952, 0]],
            ] as const) {
                questAt(walker.me, QUEST_ID, Stage.inAhZaRhoon);
                notes(walker.me, { usedTable: true });
                await put(from[0], from[1]);
                const told = await since(() =>
                    walker.use('Waterfall rocks', 'Search', { near, choices: ["Yes, I'll follow the path."], quiet: 12 }),
                );
                expect(told).toEqual([
                    'You start carefully edging along the slippery path...',
                    'You climb your way out of the cavern into the heat of the Jungle.',
                ]);
                expect(stands()).toEqual([...to]);
                expect(stage()).toBe(Stage.leftAhZaRhoon);
            }
        },
        PLAY,
    );
});

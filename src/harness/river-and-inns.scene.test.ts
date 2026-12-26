import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { TOLERANCE_TICKS } from '@plugins/combat/core/tolerance';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { trainedTo } from './util/trained-to';

/** A crowd about the player, small enough for each to be in the mouse's reach. */
const crowd = (seed: number, spawns: Record<string, string>) => {
    const TILES = [
        [3219, 3220],
        [3225, 3220],
        [3219, 3216],
        [3225, 3216],
        [3220, 3222],
        [3224, 3222],
        [3220, 3214],
    ];
    const npcs: Record<string, Npc> = {};
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed });
        for (const [k, [name, key]] of Object.entries(spawns).entries()) {
            const [x, y] = TILES[k];
            npcs[name] = await scene.spawnNpc(key, { x, y }, 'SOUTH');
        }
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const self = () => scene.world.findPlayer(scene.username)!;
    return {
        npcs,
        self,
        held: (key: string): number => self().inventory.amount(gameId(key)),
        holding: (...items: [string, number][]): void => {
            self().inventory.clear();
            for (const [key, amount] of items) {
                self().giveItem({ itemId: gameId(key), amount });
            }
        },
        /** Completes a quest and clicks away the levels its reward brings. */
        complete: async (quest: string): Promise<void> => {
            self().setQuestProgress(quest, 'complete');
            // Its scroll opens first, and the levels wait for it to be closed
            await time.advance(2);
            self().interfaceState.closeAllSlots();
            await talkThrough(player, time, [], 12);
        },
        talkTo: async (npc: Npc, choices: string[] = [], ticks?: number): Promise<string> => {
            self().interfaceState.closeAllSlots();
            await time.advance(1);
            const seen = (await player.look(12)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
            // The cache writes the canoeists' as Talk-To
            await clickInView(player, time, seen.ref, seen.options.find(option => option.toLowerCase() === 'talk-to')!);
            const said = await talkThrough(player, time, choices, ticks);
            await time.advance(2);
            return said;
        },
    };
};

/** The four canoeists of the River Lum, Donie and Gee, and Brother Althric. */
describe('people of the river and Lumbridge', () => {
    const { npcs, self, complete, talkTo } = crowd(116, {
        bill: 'rs:barfy_bill',
        tarquin: 'rs:tarquin',
        sigurd: 'rs:sigurd',
        hari: 'rs:hari',
        donie: 'rs:donie',
        gee: 'rs:gee',
        althric: 'rs:brother_althric',
    });

    it('has the canoeists teach what the player can make', async () => {
        const teach = ['Can you teach me about Canoeing?'];
        const taught: [string, number, string][] = [
            ['bill', 11, 'You need to have at least level 12 woodcutting.'],
            ['bill', 12, "Anyway, the only 'canoe' you can make is a log."],
            ['tarquin', 27, "I'm sure you can build a Dugout canoe."],
            ['sigurd', 42, 'You could make Stable Dugout canoes, like that snooty fella Tarquin.'],
            ['hari', 57, 'You will certainly be able to build a Waka.'],
        ];
        for (const [who, level, words] of taught) {
            trainedTo(self(), 'woodcutting', level);
            expect(await talkTo(npcs[who], teach)).toContain(words);
        }
        expect(await talkTo(npcs.sigurd, ['Who are you?', 'No'])).toContain('Smack the Tree?');
    });

    it('has Donie and Gee send the player to quests, and know those done', async () => {
        const quests = 'Are there any quests I can do here?';
        const small = [quests, 'I fancy a bit of a fight, anything dangerous?', 'Small.. something small would be good.'];
        expect(await talkTo(npcs.donie, small, 120)).toContain('Thanks for your help.');
        await complete('rs:imp_catcher');
        expect(await talkTo(npcs.gee, small, 120)).toContain('Imps will be imps!');
        const easy = [quests, "Something easy please, I'm new here.", 'The Lumbridge cook.'];
        const said = await talkTo(npcs.gee, easy, 120);
        expect(said).toContain('Tell me about..');
        expect(said).toContain('Thank you. I shall go speak with him.');
    });

    it('has Brother Althric proud of his roses', async () => {
        expect(await talkTo(npcs.althric)).toContain('near-perfection.');
    });
});

/** The candle seller, the Rusty Anchor's regulars, the Rising Sun's barmaids and Tassie Slipcast. */
describe('people of the inns, and two who sell or lend', () => {
    const { npcs, self, held, holding, complete, talkTo } = crowd(118, {
        candles: 'rs:candle_seller',
        ahab: 'rs:ahab',
        ben: 'rs:longbow_ben',
        jack: 'rs:jack_seagull',
        emily: 'rs:emily',
        tassie: 'rs:tassie_slipcast',
    });

    it('sells a lit candle for a thousand coins, and tells of lanterns once asked', async () => {
        holding(['rs:coins', 999]);
        expect(await talkTo(npcs.candles, ['Yes please.'])).toContain('Well then, no candle for you!');
        holding(['rs:coins', 1000]);
        const said = await talkTo(npcs.candles, ['Yes please.', 'How do you make lanterns?'], 120);
        expect(said).toContain('it can be dangerous to take a naked flame down there.');
        expect(said).toContain('Firstly you can make a simple candle lantern out of glass.');
        expect([held('rs:lit_candle'), held('rs:coins')]).toEqual([1, 0]);
        // Now the seller offers it at once
        const again = await talkTo(npcs.candles, ['How do you make lanterns?', "No thanks, I'd rather curse the darkness."], 120);
        expect(again).not.toContain('down that hole');
        expect(again).toContain('Out of glass.');
    });

    it("has the Rusty Anchor's regulars know where quests are to be had", async () => {
        expect(await talkTo(npcs.ahab, ['Arrr!', 'Do you want to trade?'])).toContain('the Customs Agents are on the warpath right now.');
        expect(await talkTo(npcs.ahab, ["I'm looking for Redbeard Frank."])).toContain('He be outside.');
        // Half the time Ben and Jack only quarrel
        const asked = async (who: string): Promise<string> => {
            for (let tries = 0; tries < 12; tries++) {
                const said = await talkTo(npcs[who], ['Have you got any quests I could do?']);
                if (!said.includes('So are you pirates?')) {
                    return said;
                }
                expect(said).toContain("I think I'll leave you two to sort it out.");
            }
            throw new Error('They never stopped.');
        };
        expect(await asked('ben')).toContain("Or Redbeard Frank, he's often spoken of buried treasure.");
        await complete('rs:pirates_treasure');
        expect(await asked('jack')).toContain('Perhaps ye should be asking him for a quest.');
        await complete('rs:goblin_diplomacy');
        expect(await asked('ben')).toContain("there's an old landlubber in Draynor Village");
        expect(await talkTo(npcs.ahab, ['Do you want to trade?'])).not.toContain('Redbeard Frank');
    });

    it('serves ale at the Rising Sun for three coins, and buys the glasses back', async () => {
        holding(['rs:coins', 2]);
        expect(await talkTo(npcs.emily, ["I'll try the Mind Bomb."])).toContain("You haven't got 3 coins!");
        holding(['rs:coins', 3]);
        expect(await talkTo(npcs.emily, ["I'll try the Mind Bomb."])).toContain('Thanks, Emily.');
        expect([held('rs:wizards_mind_bomb'), held('rs:coins')]).toEqual([1, 0]);
        holding(['rs:beer_glass', 3]);
        await talkTo(npcs.emily, ["I've got these beer glasses...", 'Okay, sure.']);
        expect([held('rs:beer_glass'), held('rs:coins')]).toEqual([0, 6]);
    });

    it('has the potter ask for tidiness', async () => {
        expect(await talkTo(npcs.tassie)).toContain('And make sure you tidy up after yourself!');
    });
});

/** The jail's guards attack on sight: one talks to a player who has been about for ten minutes (tolerance.ts). */
describe('a guard outside the jail', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let guard: Npc;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 117 });
        guard = await scene.spawnNpc('rs:jail_guard:448', { x: 3222, y: 3227 }, 'SOUTH');
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(TOLERANCE_TICKS + 5);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('talks, but had better not', async () => {
        const seen = (await player.look(14)).entities.find(entity => entity.type === 'npc' && entity.index === guard.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        const said = await talkThrough(player, time, ["I had better leave, I don't want trouble."]);
        expect(said).toContain('having your mouth stitched up.');
    });

    // AYgahiNzRkw (18 February 2007) 3:18 and 4:29; ySB0cdJs83U (19 April 2008) 4:21, half a minute of the same fight after it
    it('shouts at the blow that starts his fight, and not again in it', async () => {
        const shouts: number[] = [];
        const blows: number[] = [];
        await player.click(`npc:${guard.worldIndex}`, 'Attack');
        for (let tick = 0; tick < 30; tick++) {
            for (const seen of (await time.advance(1)).observations) {
                if (seen.type === 'npc.chat' && String(seen.text) === 'You will suffer for this!') {
                    shouts.push(tick);
                }
                if (seen.type === 'npc.hit' && seen.index === guard.worldIndex) {
                    blows.push(tick);
                }
            }
        }
        expect(blows.length).toBeGreaterThan(2);
        expect(shouts).toEqual([blows[0]]);
    });
});

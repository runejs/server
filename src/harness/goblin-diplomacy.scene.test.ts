import { findItem } from '@engine/config/config-handler';
import { getVarbitMorphIndex } from '@engine/util/varbits';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';
import { type Heard, listen } from './util/listen';

/**
 * Goblin Diplomacy played through the client, the 2006 rework: the generals ask for orange armour, three crates give
 * goblin mail (the third up the watchtower's ladder), a relog, Aggie makes the dyes, red and yellow mix to orange, two
 * mails are dyed, and Grubfoot tries each on behind the changing curtain in three cutscenes: orange, blue (handed
 * over by using it on a general) and the plain brown, after which the quest is complete.
 */
describe('Goblin Diplomacy', () => {
    const SEED = 97;
    const QUEST = 'rs:goblin_diplomacy';
    const INVENTORY_TAB = 3;
    const QUEST_VARP = 62;
    const BY_THE_GENERALS = { x: 2958, y: 3513, level: 0 };
    const GRUBFOOT_AT = { x: 2956, y: 3513, level: 0 };
    const BY_THE_WESTERN_HUT = { x: 2952, y: 3506, level: 0 };
    const BY_THE_LADDER = { x: 2955, y: 3497, level: 0 };
    const BY_AGGIE = { x: 3087, y: 3260, level: 0 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let heard: Heard[];

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const stage = () => server().getQuest(QUEST).progress;
    const held = (key: string) => server().inventory.amount(id(key));
    const varbit = async (varbitId: number) => getVarbitMorphIndex(varbitId, { [QUEST_VARP]: (await player.varp(QUEST_VARP)).value });
    const messages = (observations: Observation[]): string[] =>
        observations
            .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
            .map(observation => String(observation.message));
    const messagesOver = async (ticks: number): Promise<string[]> => {
        const said: string[] = [];
        for (let tick = 0; tick < ticks; tick++) {
            said.push(...messages((await time.advance(1)).observations));
        }
        return said;
    };
    const goTo = async (at: { x: number; y: number; level: number }) => {
        server().teleport(new Position(at.x, at.y, at.level));
        await time.advance(3);
    };
    const object = async (name: string, at: { x: number; y: number }) => {
        const found = (await player.look(10)).entities.find(
            seen => seen.type === 'object' && seen.name === name && seen.at.x === at.x && seen.at.y === at.y,
        );
        if (!found) {
            throw new Error(`No ${name} in view at ${at.x},${at.y}.`);
        }
        return found;
    };
    /** An NPC in view and in the mouse's reach; the generals wander, so the player waits for one that strays. */
    const npcInReach = async (name: string, option: string) => {
        for (let tries = 0; ; tries++) {
            const npc = (await player.look(8)).entities.find(seen => seen.type === 'npc' && seen.name === name);
            const menu = npc ? await player.menuFor(npc.ref).catch(() => null) : null;
            if (npc && menu?.menu.some(row => row.option.startsWith(option))) {
                return { npc, menu };
            }
            if (tries === 20) {
                throw new Error(`${name} never came within the player's reach.`);
            }
            await time.advance(2);
        }
    };
    /** Every place an NPC of a cutscene's stood in, tick by tick, and where the client saw each. */
    const staged = new Map<string, { x: number; y: number }[]>();
    /** Whether the quest's scroll was seen while the player was still on the cutscene's stage. */
    let scrollOverTheHut = false;
    /** Reads on through a talk and any cutscene it starts, closing the scroll at its end, until the player is free. */
    const readOn = async (choices: string[] = []): Promise<string> => {
        // Where the client has everybody, tick by tick, as long as the cutscene lasts
        const advance = time.advance.bind(time);
        const watched = jest.spyOn(time, 'advance').mockImplementation(async ticks => {
            const step = await advance(ticks);
            if (server().lock.has('cutscene')) {
                for (const seen of (await player.look(12)).entities.filter(each => each.type === 'npc')) {
                    staged.set(`npc:${seen.name}`, [...(staged.get(`npc:${seen.name}`) ?? []), { x: seen.at.x, y: seen.at.y }]);
                }
            }
            return step;
        });
        const said = [await talkThrough(player, time, choices, 200)];
        for (let round = 0; round < 200 && server().lock.has('cutscene'); round++) {
            said.push(await talkThrough(player, time, [], 4));
            if (server().interfaceState.hasModalOpen()) {
                scrollOverTheHut = server().getQuest(QUEST).complete;
                // Read for a moment, then closed; the level-up it held back is read in the village
                await time.advance(3);
                expect(server().lock.has('cutscene')).toBe(true);
                server().interfaceState.closeAllSlots();
                await time.advance(1);
                expect(server().lock.has('cutscene')).toBe(false);
                said.push(await talkThrough(player, time, [], 20));
            }
        }
        watched.mockRestore();
        await time.advance(2);
        return said.join(' ');
    };
    const talkTo = async (name: string, choices: string[] = []): Promise<string> => {
        const { npc } = await npcInReach(name, 'Talk-to');
        await player.click(npc.ref, 'Talk-to');
        return readOn(choices);
    };
    /** Selects an inventory item's Use, as a player does, for the next click to use it on something. */
    const use = async (key: string) => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${server().inventory.findIndex(id(key))}`, 'Use');
        await time.advance(1);
    };
    const useOnItem = async (key: string, onKey: string): Promise<string[]> => {
        await use(key);
        const target = `item:${server().inventory.findIndex(id(onKey))}`;
        const row = (await player.menuFor(target)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(target, row.option);
        return messagesOver(3);
    };
    const useOnNpc = async (key: string, name: string): Promise<string> => {
        await use(key);
        const { npc, menu } = await npcInReach(name, 'Use');
        await player.click(npc.ref, menu.menu.find(row => row.option.startsWith('Use'))!.option);
        return readOn();
    };
    const searchCrate = async (at: { x: number; y: number }): Promise<string> => {
        await player.click((await object('Crate', at)).ref, 'Search');
        return talkThrough(player, time, [], 40);
    };
    const journal = async (): Promise<{ text: string; clipped: string[] }> => {
        const read = await readJournal(player, time, 'Goblin Diplomacy');
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        return read;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        // The world has no Grubfoot yet: the cache's multi-NPC, dressed by the player's stage
        await scene.spawnNpc('rs:unnamed_4495', GRUBFOOT_AT, 'WEST');
        scene.placePlayer({
            at: BY_THE_GENERALS,
            inventory: [
                { itemId: id('rs:coins'), amount: 30 },
                id('rs:redberries'),
                id('rs:redberries'),
                id('rs:redberries'),
                id('rs:onion'),
                id('rs:onion'),
                id('rs:woad_leaf'),
                id('rs:woad_leaf'),
            ],
        });
        ({ player, time } = await scene.begin());
        heard = listen(time);
        scene.world.tickComplete.subscribe(() => {
            if (!server()?.lock.has('cutscene')) {
                return;
            }
            for (const npc of scene.world.npcList) {
                if (npc && npc.instance === server().instance) {
                    const { x, y } = npc.position;
                    staged.set(`npc:${npc.name}`, [...(staged.get(`npc:${npc.name}`) ?? []), { x, y }]);
                }
            }
        });
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    /** One of their five quarrels asks the player something first. */
    const NOT_FAT = "No, he doesn't look fat.";

    it('hears why the generals argue, and may take a side, which helps nobody', async () => {
        expect((await journal()).text).toContain('I can start this quest by speaking to Generals Wartface and Bentnoze');
        // Each answer leads back to the choice, and the last is walked away from
        const said = await talkTo('General Wartface', [
            NOT_FAT,
            'Why are you arguing about the colour of your armour?',
            "Wouldn't you prefer peace?",
            'Do you want me to pick an armour colour for you?',
            'You should wear red',
            'You should wear green',
        ]);
        expect(said).toContain('Problem is they want different change to us.');
        expect(said).toContain('But green too much like skin. Nearly make you look naked!');
        expect(said).toContain('Yes as long as you pick green.');
        expect(said).toContain('Go away human. You not helping.');
        expect(said).toContain('Go away human. You not know anything.');
        // Three choices in each menu, and no way out among them, as on film
        expect(said).not.toContain("I'll leave you to it.");
        expect(stage()).toBe(0);
        server().interfaceState.closeAllSlots();
        await time.advance(2);
    }, 180_000);

    it('is sent for orange armour once it names a different colour, and asks where to find that and the dye', async () => {
        const said = await talkTo('General Bentnoze', [
            NOT_FAT,
            'Do you want me to pick an armour colour for you?',
            'What about a different colour?',
        ]);
        expect(said).toContain('What about a different colour? Not green or red?');
        expect(said).toContain('That would mean me wrong... but at least Wartface not right!');
        expect(said).toContain('Me dunno what that look like. Have to see armour before we decide.');
        expect(said).toContain('Yep bring us orange armour.');
        expect(stage()).toBe(3);
        const armour = await talkTo('General Bentnoze', [
            NOT_FAT,
            'Where am I meant to get orange armour?',
            'But where do I get goblin armour?',
        ]);
        expect(armour).toContain('...And then you dye it orange!');
        expect(armour).toContain("It in crates somewhere. Can't remember which crates now.");
        // The talk is over with that answer; the dye takes another
        const dye = await talkTo('General Bentnoze', [NOT_FAT, 'Where am I meant to get orange armour?', 'But where do I get dye?']);
        expect(dye).toContain('Say he steal it from old witch in Draynor Village.');
        expect(dye).toContain('Maybe you can get more dye from her?');
        expect(await varbit(2378)).toBe(3);
    }, 240_000);

    it('meets Grubfoot, still in brown, who cannot please both generals', async () => {
        const said = await talkTo('Grubfoot');
        expect(said).toContain('Grubfoot wear red armour! Grubfoot wear green armour!');
        expect(said).toContain('Shut up Grubfoot!');
    }, 120_000);

    it('finds a goblin mail in the crate behind the generals’ hut, once', async () => {
        const heard = jest.spyOn(server(), 'playSound');
        expect(await searchCrate({ x: 2959, y: 3514 })).toContain('You find some goblin armour.');
        expect(held('rs:goblin_mail')).toBe(1);
        expect(heard).toHaveBeenCalledWith('rs:sound/pick');
        await player.click((await object('Crate', { x: 2959, y: 3514 })).ref, 'Search');
        expect(await talkThrough(player, time, [], 30)).toContain('You search the crate, but but find nothing of interest.');
        expect(held('rs:goblin_mail')).toBe(1);
        expect(await varbit(2379)).toBe(1);
    }, 120_000);

    it('finds another in the western hut', async () => {
        await goTo(BY_THE_WESTERN_HUT);
        expect(await searchCrate({ x: 2951, y: 3508 })).toContain('You find some goblin armour.');
        expect(held('rs:goblin_mail')).toBe(2);
    }, 120_000);

    it('climbs the watchtower for the third, and back down', async () => {
        await goTo(BY_THE_LADDER);
        await player.click((await object('Ladder', { x: 2954, y: 3497 })).ref, 'Climb-up');
        await time.advance(4);
        expect(server().position.level).toBe(2);
        expect(await searchCrate({ x: 2955, y: 3498 })).toContain('You find some goblin armour.');
        expect(held('rs:goblin_mail')).toBe(3);
        await player.click((await object('Ladder', { x: 2954, y: 3497 })).ref, 'Climb-down');
        await time.advance(4);
        expect(server().position.level).toBe(0);
    }, 120_000);

    it('keeps the stage and the searched crates over a relog', async () => {
        await scene.relog(time);
        await time.advance(2);
        expect(stage()).toBe(3);
        expect(server().getQuest(QUEST).metadata.searchedCrates).toEqual([16559, 16560, 16561]);
        expect([await varbit(2378), await varbit(2379), await varbit(2380), await varbit(2381)]).toEqual([3, 1, 1, 1]);
    }, 120_000);

    it('has the orange armour still to find in the journal', async () => {
        const read = await journal();
        expect(read.text).toContain(
            'I should bring the goblins some Orange Goblin Armour. Maybe the generals will know where to get some.',
        );
        expect(read.clipped).toEqual([]);
    }, 120_000);

    it('has Aggie make red and yellow dye from a talk, and blue from woad leaves handed to her', async () => {
        await goTo(BY_AGGIE);
        const aggie = scene.world.npcList.find(npc => npc?.key === 'rs:aggie')!;
        const stirs: string[] = [];
        const play = aggie.playAnimation.bind(aggie);
        jest.spyOn(aggie, 'playAnimation').mockImplementation(animation => {
            stirs.push(`${animation} at ${aggie.position.x},${aggie.position.y}`);
            play(animation);
        });
        // She walks to her cauldron first, eight ticks at the most, and stirs it on the tick after
        const hasStirred = async (times: number): Promise<void> => {
            for (let tick = 0; tick < 10 && stirs.length < times; tick++) {
                await time.advance(1);
            }
            expect(stirs).toHaveLength(times);
        };
        // Left to stroll she may be found in the nook by the wall (3083,3259), whose one way out is where whoever asks her then stands: no
        // stirring for that one, though they have their dye
        const standsAt = (x: number, y: number): void => {
            aggie.haltRandomMovement();
            aggie.teleport(new Position(x, y, 0));
        };
        standsAt(3084, 3260);
        // Round her menu and back to it: where the leaves grow, then another colour
        let said = await talkTo('Aggie', [
            'Can you make dyes for me please?',
            'What do you need to make blue dye?',
            'Where do I get woad leaves?',
            'What other colours can you make?',
            'What do you need to make red dye?',
            'Okay, make me some red dye please.',
        ]);
        expect(said).toContain('My other customers tell me the chief gardener in Falador grows them.');
        expect(said).toContain('Red, yellow and blue. Which one would you like?');
        expect(said).toContain('3 lots of redberries and 5 coins to you.');
        expect(said).toContain('Aggie produces a red bottle and hands it to you.');
        await hasStirred(1);
        standsAt(3087, 3257);
        said = await talkTo('Aggie', [
            'What could you make for me?',
            'What do you need to make yellow dye?',
            'Okay, make me some yellow dye please.',
        ]);
        expect(said).toContain("I can make red, yellow and blue dyes. If you'd like some, just bring me the appropriate ingredients.");
        expect(said).toContain('Aggie produces a yellow bottle and hands it to you.');
        await hasStirred(2);
        // With the player on her way to the cauldron: she goes round them
        await goTo({ x: 3086, y: 3259, level: 0 });
        standsAt(3087, 3260);
        said = await useOnNpc('rs:woad_leaf', 'Aggie');
        expect(said).toContain('Aggie produces a blue bottle and hands it to you.');
        expect([held('rs:red_dye'), held('rs:yellow_dye'), held('rs:blue_dye')]).toEqual([1, 1, 1]);
        // Each stirred from beside the cauldron, from wherever she stood
        await hasStirred(3);
        // The three tiles recorded, or its other corner when the player stands on all her ways to them
        for (const stir of stirs) {
            expect(['4352 at 3086,3259', '4352 at 3086,3258', '4352 at 3085,3259', '4352 at 3084,3259']).toContain(stir);
        }
        expect([held('rs:redberries'), held('rs:onion'), held('rs:woad_leaf'), held('rs:coins')]).toEqual([0, 0, 0, 15]);
    }, 180_000);

    it('mixes orange dye and dyes two of the goblin mails', async () => {
        const moves = jest.spyOn(server(), 'playAnimation');
        expect(await useOnItem('rs:red_dye', 'rs:yellow_dye')).toContain('You mix the two dyes and make an orange one.');
        expect(moves.mock.calls).toEqual([[4349]]);
        moves.mockRestore();
        // The dyed mail lies where the plain one lay, and the dye's place is empty (wsmyzUKOY14, 2:48 and 2:51)
        const slotOf = (key: string) => server().inventory.findIndex(id(key));
        const drips = jest.spyOn(server(), 'playSound');
        for (const colour of ['orange', 'blue']) {
            const [dye, mail] = [slotOf(`rs:${colour}_dye`), slotOf('rs:goblin_mail')];
            expect(await useOnItem(`rs:${colour}_dye`, 'rs:goblin_mail')).toContain(`You dye the goblin armour ${colour}.`);
            expect([slotOf(`rs:${colour}_goblin_mail`), server().inventory.items[dye]]).toEqual([mail, null]);
        }
        // Each drips once: CZ0g7pr1-9g (7 October 2006), 3:44 and 3:47
        expect(drips.mock.calls.map(([sound]) => sound)).toEqual(['rs:sound/drip_liquid', 'rs:sound/drip_liquid']);
        drips.mockRestore();
        expect([held('rs:goblin_mail'), held('rs:orange_goblin_mail'), held('rs:blue_goblin_mail')]).toEqual([1, 1, 1]);
        expect([held('rs:red_dye'), held('rs:yellow_dye'), held('rs:orange_dye'), held('rs:blue_dye')]).toEqual([0, 0, 0, 0]);
        await player.click(`item:${server().inventory.findIndex(id('rs:goblin_mail'))}`, 'Wear');
        expect(await messagesOver(2)).toContain('That armour is too small for a human.');
        expect((await journal()).text).toContain('I have some Orange Goblin Armour. I should show it to the generals.');
    }, 120_000);

    it('has Grubfoot try on the orange armour, which the generals do not like', async () => {
        await goTo(BY_THE_GENERALS);
        heard.splice(0);
        const said = await talkTo('General Bentnoze', [NOT_FAT, 'I have some orange armour here']);
        expect(said).toContain('Grubfoot!');
        expect(said).toContain('Grubfoot goes into the changing room...');
        expect(said).toContain('...And emerges wearing orange armour.');
        expect(said).toContain('Human! Get us blue armour!');
        expect(server().lock.has('cutscene')).toBe(false);
        expect(stage()).toBe(4);
        expect(held('rs:orange_goblin_mail')).toBe(0);
        // He changes in silence: 4AmdpaX2yb0 (27 February 2013) 1:30 to 2:14
        expect(heard).toEqual([]);
        // From before Wartface he goes to change, and is judged from the curtain on, where he strolls about; the world's now wears orange
        const places = (staged.get('npc:Grubfoot') ?? []).map(({ x, y }) => `${x},${y}`);
        expect(places).toContain('2957,3511');
        expect(places.lastIndexOf('2954,3511')).toBeGreaterThan(places.indexOf('2957,3511'));
        expect(await varbit(2378)).toBe(4);
        expect(await talkTo('Grubfoot')).toContain('Me not like this orange armour. Make me look like that thing.');
    }, 240_000);

    it('hands over the blue armour by using it on a general, and is sent for brown', async () => {
        const said = await useOnNpc('rs:blue_goblin_mail', 'General Wartface');
        expect(said).toContain('I have some blue armour here.');
        expect(said).toContain('...And emerges wearing blue armour.');
        expect(said).toContain('I thought that was the armour you were changing from. Never mind, anything is worth a try.');
        expect(stage()).toBe(5);
        expect(held('rs:blue_goblin_mail')).toBe(0);
        expect((await journal()).text).toContain('I have some Brown Goblin Armour. I should show it to the generals.');
    }, 240_000);

    it('settles the argument with the plain brown armour, and completes the quest', async () => {
        const craftingBefore = server().skills.crafting.exp;
        const said = await talkTo('General Wartface', [NOT_FAT, 'I have some brown armour here']);
        expect(said).toMatch(/your crafting level is now/i);
        // The scroll stands over the hut, the player still on its stage, until it is closed
        expect(scrollOverTheHut).toBe(true);
        expect(server().lock.has('cutscene')).toBe(false);
        expect(said).toContain('...And emerges wearing brown armour.');
        expect(said).toContain('It a deal then. Brown armour it is.');
        expect(said).toContain('Thank you for sorting out our argument. Take this gold bar as reward!');
        expect(server().getQuest(QUEST)).toMatchObject({ progress: 'complete', complete: true });
        expect(held('rs:goblin_mail')).toBe(0);
        expect(held('rs:gold_bar')).toBe(1);
        expect(server().skills.crafting.exp - craftingBefore).toBe(200);
        expect(server().getQuestPoints()).toBe(5);
        expect(await varbit(2378)).toBe(6);
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        const read = await readJournal(player, time, 'Goblin Diplomacy');
        expect(read.text).toContain("it turned out they liked the original colour the most. That's goblins for you I guess.");
        expect(read.text).toContain('The goblins gave me a gold bar and I also earned 200 Crafting XP and 5 quest points!');
        expect(read.clipped).toEqual([]);
        // The whole story is longer than the page: QUEST COMPLETE!, below it, scrolls into view
        const last = ((await player.interfaces()).widgets.screen ?? []).find(widget => widget.text === 'QUEST COMPLETE!');
        expect(last).toBeDefined();
        await player.scroll(last!.ref);
        await time.advance(1);
        expect(((await player.interfaces()).widgets.screen ?? []).find(widget => widget.ref === last!.ref)!.visible).toBe(true);
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        // One of their five talks for after, and one of Grubfoot's
        expect(await talkTo('General Bentnoze')).toMatch(
            /Shut up goblins!|Thanks human\.|we sort this one out ourselves!|Beetle pie give you wind!|Yep, we bored now\./,
        );
        expect(await talkTo('Grubfoot')).toMatch(
            /left out of both groups|whenever I talk|never satisfied!|not even say anything!|weren't so small/,
        );
    }, 240_000);
});

import { findItem } from '@engine/config/config-handler';
import { Npc } from '@engine/world/actor/npc';
import { Player } from '@engine/world/actor/player/player';
import { turnClock } from '@engine/world/actor/tick-queue';
import { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { incantationOf } from '@plugins/quests/demon-slayer/set-pieces/api';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { listen } from './util/listen';

/**
 * Demon Slayer played through the client, the 2006 rework: Gypsy Aris's fortune for a coin and her vision of Wally,
 * Sir Prysin and his three keys, Captain Rovin argued round, the bucket of water down the palace kitchen drain and the
 * rusty key picked out of the sewer's mud, a relog, Wizard Traiborn's 25 bones handed in in two goes and his ritual,
 * Silverlight out of its case, and the stone circle: the wizards summon Delrith, he is beaten and banished with the
 * player's own incantation, and the quest is done.
 *
 * The fight itself is the set piece's and is tested there; here Delrith is brought to nothing by the scene, and the
 * wizards who stay to fight are sent away first, as the set piece's scene does: a hit closes the chatbox the
 * incantation is said in.
 */
describe('Demon Slayer', () => {
    const SEED = 121;
    const QUEST = 'rs:demon_slayer';
    const INVENTORY_TAB = 3;
    const BY_ARIS = { x: 3204, y: 3423, level: 0 };
    const BY_PRYSIN = { x: 3204, y: 3472, level: 0 };
    const BY_ROVIN = { x: 3204, y: 3494, level: 2 };
    const BY_THE_DRAIN = { x: 3226, y: 3496, level: 0 };
    const DRAIN_AT = { x: 3225, y: 3495 };
    const IN_THE_SEWER = { x: 3226, y: 9897, level: 0 };
    const SEWER_KEY_AT = { x: 3225, y: 9897 };
    const BY_TRAIBORN = { x: 3111, y: 3161, level: 1 };
    const NORTH_OF_THE_CIRCLE = { x: 3229, y: 3380, level: 0 };
    const DRAIN_KEY_VARP = 222;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const quest = () => server().getQuest(QUEST);
    const stage = () => quest().progress;
    const held = (key: string) => server().inventory.amount(id(key));
    const give = (key: string, amount = 1) => {
        for (let each = 0; each < amount; each++) {
            server().giveItem(key);
        }
    };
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
    /**
     * What an NPC and the player's own ears get while something plays: each sound, and each animation and spot anim of
     * the NPC and of the locs, with the world tick it came on.
     */
    const record = (npcKey: string) => {
        const seen: Array<[string, number]> = [];
        const note = (what: string) => seen.push([what, turnClock.tick]);
        const playSound = Player.prototype.playSound;
        const spies = [
            jest.spyOn(Player.prototype, 'playSound').mockImplementation(function (this: Player, sound, plays = 1, delay = 0) {
                note(String(sound).replace('rs:sound/', ''));
                playSound.call(this, sound, plays, delay);
            }),
        ];
        const npcAnimation = Npc.prototype.playAnimation;
        const npcGraphics = Npc.prototype.playGraphics;
        const locAnimation = WorldInstance.prototype.animateGameObject;
        const more = [
            jest.spyOn(Npc.prototype, 'playAnimation').mockImplementation(function (this: Npc, animation) {
                if (this.key === npcKey) {
                    note(`anim ${typeof animation === 'number' ? animation : animation?.id}`);
                }
                npcAnimation.call(this, animation);
            }),
            jest.spyOn(Npc.prototype, 'playGraphics').mockImplementation(function (this: Npc, graphics) {
                if (this.key === npcKey) {
                    note(`gfx ${graphics.id}`);
                }
                npcGraphics.call(this, graphics);
            }),
            jest.spyOn(WorldInstance.prototype, 'animateGameObject').mockImplementation(function (this: WorldInstance, object, animation) {
                note(`loc ${animation}`);
                locAnimation.call(this, object, animation);
            }),
        ];
        return {
            seen,
            /** The ticks of these, counted from the first of them. */
            ticksOf: (...what: string[]): number[] => {
                const ticks = what.map(each => seen.find(([name]) => name === each)?.[1] ?? Number.NaN);
                return ticks.map(tick => tick - ticks[0]);
            },
            stop: () => [...spies, ...more].forEach(spy => spy.mockRestore()),
        };
    };
    const goTo = async (at: { x: number; y: number; level: number }) => {
        server().teleport(new Position(at.x, at.y, at.level));
        await time.advance(3);
    };
    /** An NPC in view and in the mouse's reach: they wander, so the player waits for one to come into it. */
    const npcInReach = async (name: string, option: string) => {
        for (let tries = 0; ; tries++) {
            const npc = (await player.look(10)).entities.find(seen => seen.type === 'npc' && seen.name === name);
            const menu = npc ? await player.menuFor(npc.ref).catch(() => null) : null;
            const row = menu?.menu.find(each => each.option.startsWith(option));
            if (npc && row) {
                return { npc, row };
            }
            if (tries === 20) {
                throw new Error(`${name} never came within the player's reach for ${option}.`);
            }
            // In view but off the screen's edge, or behind something: the camera swings round, as a player turns it
            if (npc && !menu) {
                await player.camera('left', 20);
            }
            await time.advance(2);
        }
    };
    const talkTo = async (name: string, choices: string[] = []): Promise<string> => {
        const { npc } = await npcInReach(name, 'Talk-to');
        await player.click(npc.ref, 'Talk-to');
        const said = await talkThrough(player, time, choices, 300);
        await time.advance(1);
        return said;
    };
    const objectAt = async (name: string, where: { x: number; y: number }) => {
        const found = (await player.look(8)).entities.find(
            seen => seen.type === 'object' && seen.name === name && seen.at.x === where.x && seen.at.y === where.y,
        );
        if (!found) {
            throw new Error(`No ${name} at ${where.x},${where.y} in view.`);
        }
        return found;
    };
    /** Selects an inventory item's option (Use, Wield), as a player does. */
    const inventoryOption = async (key: string, option: string) => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${server().inventory.findIndex(id(key))}`, option);
        await time.advance(1);
    };
    /** Varbit 2568 as the client holds it: Prysin's key in the drain (0), in the sewer (1), taken (2). */
    const drainKeyInClient = async (): Promise<number> => ((await player.varp(DRAIN_KEY_VARP)).value >> 21) & 3;
    /**
     * Clicks through whatever the chatbox shows (a cutscene's lines too) until `done` holds, noting every line; a
     * chatbox that has just changed is clicked only once the client has drawn it again.
     */
    const readThrough = async (done: () => boolean, read: string[], maxTicks = 150): Promise<void> => {
        const chat = new Conversation(player, time);
        let previous = '';
        for (let tick = 0; tick < maxTicks && !done(); tick++) {
            const shown = await chat.text();
            read.push(...shown.filter(text => !read.includes(text)));
            const current = JSON.stringify(shown);
            if (current === previous && shown.includes('Click here to continue')) {
                await chat.click('Click here to continue');
                previous = '';
                continue;
            }
            previous = current;
            await time.advance(1);
        }
    };
    /** The incantation's five menus answered with these words. */
    const sayWords = async (words: string[], read: string[]): Promise<void> => {
        const chat = new Conversation(player, time);
        for (const word of words) {
            let previous = '';
            let said = false;
            for (let tick = 0; tick < 20 && !said; tick++) {
                const shown = await chat.text();
                read.push(...shown.filter(text => !read.includes(text)));
                const current = JSON.stringify(shown);
                const settled = current === previous;
                previous = current;
                if (settled && shown.includes('Select a word') && shown.includes(word)) {
                    await chat.click(word);
                    said = true;
                } else if (settled && shown.includes('Click here to continue')) {
                    await chat.click('Click here to continue');
                    previous = '';
                } else {
                    await time.advance(1);
                }
            }
            if (!said) {
                throw new Error(`the incantation never offered "${word}"; the chatbox shows ${JSON.stringify(await chat.text())}`);
            }
        }
    };
    const journal = async (): Promise<{ text: string; clipped: string[] }> => {
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        const read = await readJournal(player, time, 'Demon Slayer');
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        return read;
    };
    const inFight = (key: string) =>
        scene.world.npcList.find(npc => npc?.key === key && npc.instanceId === server().instance.instanceId) ?? undefined;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: BY_ARIS,
            skills: { attack: 70, strength: 70, defence: 70, hitpoints: 90 },
            settings: { autoRetaliateEnabled: false },
            inventory: [{ itemId: id('rs:coins'), amount: 10 }, id('rs:bucket_of_water')],
        });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('starts with Gypsy Aris: a coin, her vision of Wally, and the incantation', async () => {
        expect((await journal()).text).toContain("Varrock's main square");
        const ball = record('rs:gypsy_aris');
        const hums = jest.spyOn(scene.world, 'playLocationSound');
        const fortune = await talkTo('Gypsy Aris', [
            'Ok, here you go.',
            "Okay, where is he? I'll kill him for you!",
            'So how did Wally kill Delrith?',
        ]);
        ball.stop();
        // As recorded (1723, 1843) and filmed (DAi7yl-AZug): taken up, glowing and humming every tick she looks into it, put back
        const did = ball.seen.map(([what]) => what);
        expect(did.slice(0, 3)).toEqual(['anim 4614', 'gfx 779', 'ds_crystal_ball_start']);
        expect(did.slice(-3)).toEqual(['anim 4615', 'gfx 781', 'ds_crystal_ball_end']);
        const glowed = ball.seen.slice(3, -3);
        expect(glowed.length).toBeGreaterThanOrEqual(3);
        expect(glowed).toEqual(glowed.map((_, index) => ['gfx 780', glowed[0][1] + index]));
        expect(hums.mock.calls.filter(([, , sound]) => sound === 'rs:sound/ds_crystal_ball_anim')).toHaveLength(glowed.length);
        hums.mockRestore();
        expect(fortune).toContain('Cross my palm with silver');
        expect(fortune).toContain("It's Delrith! Delrith is coming!");
        expect(fortune).toContain('Ah, the overconfidence of the young!');
        expect(held('rs:coins')).toBe(9);
        expect(stage()).toBe(0);
        // The vision, read through to its end: the quest starts once it has played
        const vision: string[] = [];
        await readThrough(() => stage() === 1, vision);
        const words = incantationOf(server());
        expect(vision.join(' ')).toContain('Wally managed to arrive at the stone circle');
        expect(vision.join(' ')).toContain(`${words.join('... ')}!`);
        expect(stage()).toBe(1);
        const after = await talkThrough(
            player,
            time,
            ['What is the magical incantation?', "Okay, thanks. I'll do my best to stop the demon."],
            200,
        );
        expect(after).toContain('Delrith will come forth from the stone circle again.');
        expect(after).toContain(words.slice(0, 2).join('... '));
        expect(after).toContain('Good luck, and may Guthix be with you!');
        expect(await talkTo('Gypsy Aris', ["Well I'd better press on with it."])).toContain('Greetings. How goes thy quest?');
    }, 300_000);

    it('has Sir Prysin tell of the three keys and where they are', async () => {
        await goTo(BY_PRYSIN);
        const said = await talkTo('Sir Prysin', [
            'Gypsy Aris said I should come and talk to you.',
            'I need to find Silverlight.',
            "Well, the gypsy's crystal ball seems to think otherwise.",
            'So give me the keys!',
            'Can you give me your key?',
            'So what does the drain lead to?',
            "Well I'd better go key hunting.",
        ]);
        expect(said).toContain('special box which needs three different keys');
        expect(said).toContain('I managed to drop the key in the drain just outside the palace kitchen.');
        expect(said).toContain('Ok, goodbye.');
        expect(stage()).toBe(2);
        expect((await journal()).text).toContain('3 keys');
    }, 180_000);

    it('argues Captain Rovin out of his key', async () => {
        await goTo(BY_ROVIN);
        const said = await talkTo('Captain Rovin', [
            'Yes I know, but this is important.',
            "There's a demon who wants to invade this city.",
            'Yes, very.',
            "It's not them who are going to fight the demon, it's me.",
            'Otherwise the demon will destroy the city!',
            'Sir Prysin said you would give me the key.',
            'Why did he give you one of the keys then?',
        ]);
        expect(said).toContain("You can't fool me!");
        expect(said).toContain('Ha ha ha! The idiot!');
        expect(said).toContain('Captain Rovin hands you a key.');
        expect(held('rs:silverlight_key:2400')).toBe(1);
    }, 180_000);

    it('washes the key down the drain and picks it out of the sewer', async () => {
        await goTo(BY_THE_DRAIN);
        await player.click((await objectAt('Drain', DRAIN_AT)).ref, 'Search');
        expect(await talkThrough(player, time, [], 30)).toContain('That must be the key Sir Prysin dropped.');
        expect(await drainKeyInClient()).toBe(0);
        await inventoryOption('rs:bucket_of_water', 'Use');
        const drain = await objectAt('Drain', DRAIN_AT);
        const row = (await player.menuFor(drain.ref)).menu.find(each => each.option.startsWith('Use'))!;
        const pouring = record('');
        await player.click(drain.ref, row.option);
        const poured = await messagesOver(4);
        pouring.stop();
        expect(pouring.ticksOf('ds_drain', 'ds_key_fall')).toEqual([0, 0]);
        expect(poured).toContain('You pour the liquid down the drain.');
        expect(await talkThrough(player, time, [], 30)).toContain("I'd better go down and get it!");
        expect([held('rs:bucket_of_water'), held('rs:bucket')]).toEqual([0, 1]);
        expect(await drainKeyInClient()).toBe(1);

        await goTo(IN_THE_SEWER);
        const heard = listen(time);
        await player.click((await objectAt('Rusty key', SEWER_KEY_AT)).ref, 'Take');
        expect(await talkThrough(player, time, [], 30)).toContain('You pick up an old rusty key.');
        // pick2 (OSRS 1704 t547)
        expect(heard.map(({ id }) => id)).toEqual([2582]);
        expect(held('rs:silverlight_key:2401')).toBe(1);
        expect(await drainKeyInClient()).toBe(2);
    }, 180_000);

    it('keeps the stage and the keys over a relog, with the journal for them', async () => {
        await scene.relog(time);
        await time.advance(2);
        expect(stage()).toBe(2);
        expect(await drainKeyInClient()).toBe(2);
        const { text, clipped } = await journal();
        expect(text).toContain('I have the 1st Key with me.');
        expect(text).toContain('I have the 2nd Key with me.');
        expect(text).toContain('is with the Wizard Traiborn');
        expect(clipped).toEqual([]);
    }, 120_000);

    it('has Traiborn take 25 bones in two goes and open his closet with a ritual', async () => {
        await goTo(BY_TRAIBORN);
        let said = await talkTo('Traiborn', [
            'I need to get a key given to you by Sir Prysin.',
            'Well, have you got any keys knocking around?',
            "I'll get the bones for you.",
        ]);
        expect(said).toContain("I'll need 25 sets of bones.");
        expect(stage()).toBe(3);
        give('rs:bones', 10);
        await time.advance(1);
        said = await talkTo('Traiborn');
        expect(said).toContain('You give Traiborn 10 sets of bones.');
        expect(said).toContain('I still need 15 more.');
        expect([stage(), held('rs:bones')]).toEqual([13, 0]);
        expect((await journal()).text).toContain('more');

        give('rs:bones', 18);
        await time.advance(1);
        const spell = record('rs:traiborn');
        said = await talkTo('Traiborn');
        // The chatbox is empty while the wardrobe rises, opens and sinks
        said += await talkThrough(player, time, [], 30);
        spell.stop();
        expect(spell.ticksOf('ds_bone_spell', 'anim 4602', 'gfx 777')).toEqual([0, 0, 0]);
        expect(spell.ticksOf('ds_cupboard_appear', 'anim 536', 'chest_open', 'loc 4600', 'ds_cupboard_dissappear')).toEqual([
            0, 2, 2, 4, 4,
        ]);
        expect(said).toContain('You give Traiborn 15 sets of bones.');
        expect(said).toContain("Hurrah! That's all 25 sets of bones.");
        expect(said).toContain('Wings of dark and colour too,');
        expect(said).toContain('Traiborn hands you a key.');
        expect(said).toContain("Not a problem for a friend of Sir What's-his-face.");
        expect([stage(), held('rs:bones'), held('rs:silverlight_key')]).toEqual([28, 3, 1]);
    }, 240_000);

    it('has Sir Prysin take the three keys and hand over Silverlight', async () => {
        await goTo(BY_PRYSIN);
        expect((await journal()).text).toContain('all 3 keys');
        // Where the recording has them: he at his post, the player beside him (1843, t10046)
        const prysin = scene.world.npcList.find((npc): npc is Npc => npc?.key === 'rs:sir_prysin')!;
        prysin.haltRandomMovement();
        prysin.teleport(new Position(3204, 3472, 0));
        await goTo({ x: 3205, y: 3472, level: 0 });
        const { npc: shown } = await npcInReach('Sir Prysin', 'Talk-to');
        const sword = record('rs:sir_prysin');
        const stood: string[] = [];
        const lookedAtHim: string[] = [];
        const advance = time.advance.bind(time);
        const turns = jest.spyOn(time, 'advance').mockImplementation(async ticks => {
            const advanced = await advance(ticks);
            // As the client has been shown it: between ticks the server is already on to the next
            const seen = (await player.look(5)).entities.find(entity => entity.type === 'npc' && entity.name === 'Sir Prysin');
            stood.push(`${seen?.at.x},${seen?.at.y} ${server().position.x},${server().position.y}`);
            if (server().metadata.faceActor) {
                lookedAtHim.push(stood[stood.length - 1]);
            }
            return advanced;
        });
        const jump = jest.spyOn(server(), 'teleport');
        const shines = jest.spyOn(server(), 'playGraphics');
        await player.click(shown.ref, 'Talk-to');
        expect(await talkThrough(player, time, [], 80)).toContain('Excellent! Now I can give you Silverlight.');
        // He opens the case and holds the sword out: the box comes after
        const handed = await talkThrough(player, time, [], 60);
        sword.stop();
        turns.mockRestore();
        // Two ticks' walk, then he is before the case and the player, two tiles in a tick, behind him (t10049-10051)
        const setOff = stood.findIndex(each => each.startsWith('3204,3471'));
        expect(stood.slice(setOff - 1, setOff + 3)).toEqual([
            '3204,3472 3205,3472',
            '3204,3471 3205,3472',
            '3204,3470 3205,3472',
            '3204,3469 3204,3470',
        ]);
        // His look is let go as the talk begins, and what the case is opened with holds none (t10047-10075)
        expect(lookedAtHim.filter(each => each.endsWith(' 3204,3470'))).toEqual([]);
        expect(jump).not.toHaveBeenCalled();
        jump.mockRestore();
        // Recording 1843, t10053-10066
        expect(sword.ticksOf('cupboard_open', 'anim 4597', 'casket_open', 'loc 4596', 'equip_silverlight')).toEqual([0, 0, 5, 5, 13]);
        expect(shines.mock.calls).toEqual([[{ id: 778, height: 0, delay: 0 }]]);
        shines.mockRestore();
        expect(handed).toContain('Sir Prysin hands you a very shiny sword.');
        expect(handed).toContain('Now go kill that demon!');
        expect(stage()).toBe(29);
        expect([
            held('rs:silverlight'),
            held('rs:silverlight_key'),
            held('rs:silverlight_key:2400'),
            held('rs:silverlight_key:2401'),
        ]).toEqual([1, 0, 0, 0]);
        expect((await journal()).text).toContain('Now I should go to the stone circle south of the city');
        await inventoryOption('rs:silverlight', 'Wield');
        expect(server().isItemEquipped('rs:silverlight')).toBe(true);
    }, 180_000);

    it('summons Delrith at the stone circle, and banishes him with the incantation: the quest is done', async () => {
        await goTo(NORTH_OF_THE_CIRCLE);
        await player.walkTo(3229, 3372);
        // The summoning, read through to the fight
        const summoning: string[] = [];
        await readThrough(() => inFight('rs:delrith') !== undefined, summoning, 150);
        expect(summoning.join(' ')).toContain('Arise, O mighty Delrith!');
        expect(summoning.join(' ')).toContain('Not Silverlight! Delrith is not ready yet!');

        // The fight begins in the tick of the last click; the box is off the screen a tick later
        await time.advance(1);
        // Out of the circle and in again: the fight as it was left, and no second summoning
        expect(await player.look(0)).toMatchObject({ interfaces: { chatbox: null } });
        await goTo(NORTH_OF_THE_CIRCLE);
        expect(server().instance.instanceId).toBe(scene.world.globalInstance.instanceId);
        await player.walkTo(3229, 3372);
        for (let tick = 0; tick < 12 && !inFight('rs:delrith'); tick++) {
            await time.advance(1);
        }
        expect(inFight('rs:delrith')).toBeDefined();
        expect((await player.look(0)).interfaces.chatbox).toBeNull();

        for (const npc of scene.world.npcList) {
            if (npc && npc.key === 'rs:dark_wizard:4658' && npc.instanceId === server().instance.instanceId) {
                npc.despawn();
            }
        }
        dealDamage(inFight('rs:delrith')!, { damage: 50, source: server() });
        await time.advance(3);
        expect(inFight('rs:weakened_delrith')).toBeDefined();
        const said: string[] = [];
        await sayWords(incantationOf(server()), said);
        await readThrough(() => quest().complete, said, 60);
        await time.advance(2);
        expect(said.join(' ')).toContain('Delrith is sucked into the vortex...');
        // The words in the player's own chat, and the quest's end straight after the last (film of 25 December 2006)
        const lines = (await player.look(1)).chat.map(line => line.text);
        const last = lines.indexOf(`${incantationOf(server())[4]}!`);
        expect(last).toBeGreaterThan(-1);
        expect(lines).toContain('Congratulations! Quest complete!');
        expect(lines.some(line => line.startsWith('You scurry away'))).toBe(false);
        expect(quest()).toMatchObject({ progress: 'complete', complete: true });
        expect(server().getQuestPoints()).toBe(3);
        expect(server().instance.instanceId).toBe(scene.world.globalInstance.instanceId);
        expect(server().isItemEquipped('rs:silverlight')).toBe(true);
        const { text } = await journal();
        expect(text).toContain('Using its power I managed to destroy the demon Delrith');
        expect(text).toContain('QUEST COMPLETE!');
    }, 600_000);

    it('has Aris and Prysin know it afterwards', async () => {
        await goTo(BY_ARIS);
        expect(await talkTo('Gypsy Aris', ['Thanks.'])).toContain("You're a hero now. That was a good bit of demonslaying.");
        await goTo(BY_PRYSIN);
        expect(await talkTo('Sir Prysin')).toContain("I've heard you stopped the demon, well done!");
    }, 180_000);
});

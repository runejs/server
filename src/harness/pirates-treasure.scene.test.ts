import { findItem, findNpc } from '@engine/config/config-handler';
import { Skill } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';
import { type Heard, listen } from './util/listen';
import { trainedTo } from './util/trained-to';

/**
 * Pirate's Treasure played through the client: Redbeard Frank asks for Karamja rum; on Karamja Zambo's shop sells it
 * and the customs officer takes it off a player who tries to board with it; Luthas gives the plantation job, bananas
 * are picked, the rum hidden in the export crate and the bananas packed over it, and Luthas pays 30 coins; the
 * customs officer lets the player sail home; Wydin hires them, keeps them out of his back room until the white apron
 * is on, and the rum turns up in the crate there; a relog; Frank trades the rum for Hector's key; the chest upstairs
 * in the Blue Moon Inn holds the pirate message; in Falador park the first dig brings the gardener, the treasure
 * waits until he is beaten, and the quest is done.
 */
describe("Pirate's Treasure", () => {
    const SEED = 117;
    const QUEST = 'rs:pirates_treasure';
    const INVENTORY_TAB = 3;
    const BY_FRANK = { x: 3051, y: 3248, level: 0 };
    const BY_ZAMBO = { x: 2927, y: 3144, level: 0 };
    const BY_LUTHAS = { x: 2940, y: 3152, level: 0 };
    const BY_THE_TREES = { x: 2920, y: 3160, level: 0 };
    const TREE_AT = { x: 2921, y: 3158 };
    const CRATE_AT = { x: 2943, y: 3151 };
    const BY_THE_CUSTOMS_OFFICER = { x: 2954, y: 3149, level: 0 };
    const PORT_SARIM_DECK = { x: 3032, y: 3217, level: 1 };
    const IN_WYDINS_STORE = { x: 3014, y: 3206, level: 0 };
    const IN_GERRANTS_SHOP = { x: 3015, y: 3226, level: 0 };
    const BACK_ROOM_DOOR_AT = { x: 3012, y: 3204 };
    const BACK_ROOM_CRATE_AT = { x: 3009, y: 3207 };
    /** In Hector's old room, the chest in its north-west corner. */
    const BY_HECTORS_CHEST = { x: 3219, y: 3395, level: 1 };
    const CHEST_AT = { x: 3218, y: 3396 };
    /** The quest scroll; its item is child 3. */
    const QUEST_SCROLL = 277;
    /** The spellbook, its Varrock Teleport, and the magic tab. */
    const SPELLBOOK = 192;
    const VARROCK_TELEPORT = 12;
    const MAGIC_TAB = 6;
    const BY_THE_STATUE = { x: 2999, y: 3383, level: 0 };
    const STARTING_COINS = 100;
    const RUNE_SCIMITAR = 1333;
    const PIRATE_MESSAGE_SCROLL = 222;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let heard: Heard[];

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const npcId = (key: string) => findNpc(key)!.gameId;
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
    const messagesUntil = async (last: string, ticks = 30): Promise<string[]> => {
        const said: string[] = [];
        for (let tick = 0; tick < ticks && !said.includes(last); tick++) {
            said.push(...messages((await time.advance(1)).observations));
        }
        return said;
    };
    const goTo = async (at: { x: number; y: number; level: number }) => {
        server().teleport(new Position(at.x, at.y, at.level));
        await time.advance(3);
    };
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
    const objectAt = async (name: string, where: { x: number; y: number }, option: string) => {
        for (let tries = 0; ; tries++) {
            const found = (await player.look(10)).entities.find(
                seen =>
                    seen.type === 'object' &&
                    seen.name === name &&
                    seen.at.x === where.x &&
                    seen.at.y === where.y &&
                    seen.options.includes(option),
            );
            const menu = found ? await player.menuFor(found.ref).catch(() => null) : null;
            if (found && menu) {
                return found;
            }
            if (tries === 10) {
                throw new Error(`No ${name} to ${option} at ${where.x},${where.y}.`);
            }
            await player.camera('left', 20);
            await time.advance(2);
        }
    };
    const inventorySlot = (key: string) => `item:${server().inventory.findIndex(id(key))}`;
    /** Selects an inventory item's Use, as a player does, for the next click to use it on something. */
    const use = async (key: string) => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(inventorySlot(key), 'Use');
        await time.advance(1);
    };
    const useOnObject = async (key: string, name: string, where: { x: number; y: number }): Promise<void> => {
        await objectAt(name, where, name === 'Crate' ? 'Search' : 'Open');
        await use(key);
        const object = await objectAt(name, where, name === 'Crate' ? 'Search' : 'Open');
        const row = (await player.menuFor(object.ref)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(object.ref, row.option);
    };
    const itemOption = async (key: string, option: string) => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(inventorySlot(key), option);
    };
    const journal = async (): Promise<{ text: string; clipped: string[] }> => {
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        const read = await readJournal(player, time, "Pirate's Treasure");
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        return read;
    };
    const screenText = async (): Promise<string[]> =>
        ((await player.interfaces()).widgets.screen ?? []).filter(widget => widget.visible && widget.text).map(widget => widget.text!);

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: BY_FRANK,
            skills: { attack: 60, strength: 60, defence: 60, hitpoints: 60 },
            equipment: { main_hand: RUNE_SCIMITAR },
            inventory: [{ itemId: id('rs:coins'), amount: STARTING_COINS }, id('rs:spade')],
        });
        ({ player, time } = await scene.begin());
        heard = listen(time);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('starts with Redbeard Frank, who wants rum from Karamja', async () => {
        expect((await journal()).text).toContain('I can start this quest by speaking to Redbeard Frank who is at Port Sarim.');
        const declined = await talkTo('Redbeard Frank', ["I'm in search of treasure.", 'Not right now']);
        expect(declined).toContain("Fair enough. I'll still be here and thirsty");
        expect(stage()).toBe(0);
        const said = await talkTo('Redbeard Frank', ["I'm in search of treasure.", 'Ok, I will bring you some rum']);
        expect(said).toContain('Arr, Matey!');
        expect(said).toContain('Well for example if you can get me a bottle of rum... Not just any rum mind...');
        expect(said).toContain("I'd like some rum made on Karamja Island. There's no rum like Karamja Rum!");
        expect(said).toContain("Yer a saint, although it'll take a miracle to get it off Karamja.");
        expect(said).toContain("Arr, that's the spirit!");
        expect(stage()).toBe(1);
        const asked = await talkTo('Redbeard Frank');
        expect(asked).toContain("Have ye brought some rum for yer ol' mate Frank?");
        expect(asked).toContain('No, not yet.');
        expect(asked).toContain('Not surprising, tis no easy task to get it off Karamja.');
        expect((await journal()).text).toContain('I need to go to Karamja and buy some rum. I hope it is not too expensive.');
    }, 180_000);

    it('has the rum sold on Karamja, and the customs officer take it off a player boarding with it', async () => {
        await goTo(BY_ZAMBO);
        const { npc } = await npcInReach('Zambo', 'Trade');
        await player.click(npc.ref, 'Trade');
        for (let tick = 0; tick < 6 && !(await player.look(0)).interfaces.screen; tick++) {
            await time.advance(1);
        }
        expect(await screenText()).toContain('Karamja Wines, Spirits, and Beers.');
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        // Bought from Zambo's stock as a player would; given here to keep the coins out of the count
        give('rs:karamjan_rum');
        await goTo(BY_THE_CUSTOMS_OFFICER);
        const said = await talkTo('Customs officer', ['Can I journey on this ship?', 'Search away, I have nothing to hide.']);
        expect(said).toContain('Aha, trying to smuggle rum are we?');
        expect(held('rs:karamjan_rum')).toBe(0);
        give('rs:karamjan_rum');
        await time.advance(1);
        expect((await journal()).text).toContain('This might be tricky, as the Customs Officers are searching people for it.');
    }, 180_000);

    it("takes Luthas's job, and picks bananas from a tree that shows them going", async () => {
        await goTo(BY_LUTHAS);
        const said = await talkTo('Luthas', ['Could you offer me employment on your plantation?']);
        expect(said).toContain("Hello I'm Luthas, I run the banana plantation here.");
        expect(said).toContain("You wouldn't believe the demand for bananas from Wydin's shop over in Port Sarim.");
        expect(said).toContain("If you could fill it up with bananas, I'll pay you 30 gold.");
        expect(quest().metadata.employed).toBe(1);
        expect((await journal()).text).toContain("I'm sure I will be able to hide my rum in the next crate destined for Wydin's store.");

        await goTo(BY_THE_TREES);
        const forms: number[] = [];
        for (let pick = 0; pick < 3; pick++) {
            const tree = await objectAt('Banana Tree', TREE_AT, 'Pick');
            forms.push(tree.id!);
            await player.click(tree.ref, 'Pick');
            expect(await messagesUntil('You pick a banana.', 15)).toContain('You pick a banana.');
            await time.advance(1);
        }
        expect(forms).toEqual([2073, 2074, 2075]);
        expect(held('rs:banana')).toBe(3);
    }, 180_000);

    it('hides the rum in the crate and packs ten bananas over it', async () => {
        // The rest picked as the first three were
        give('rs:banana', 7);
        await goTo(BY_LUTHAS);
        await useOnObject('rs:karamjan_rum', 'Crate', CRATE_AT);
        expect(await talkThrough(player, time, [], 30)).toContain('You stash the rum in the crate.');
        expect(held('rs:karamjan_rum')).toBe(0);
        await player.click((await objectAt('Crate', CRATE_AT, 'Fill')).ref, 'Fill');
        expect(await talkThrough(player, time, [], 30)).toContain('You fill the crate with bananas.');
        expect(held('rs:banana')).toBe(0);
        await player.click((await objectAt('Crate', CRATE_AT, 'Search')).ref, 'Search');
        const seen = await messagesUntil('There is also some rum stashed in here too.', 15);
        expect(seen).toEqual(expect.arrayContaining(['The crate is full of bananas.', 'There is also some rum stashed in here too.']));
        expect((await journal()).text).toContain('I have hidden my rum in the crate and filled it with bananas.');
    }, 180_000);

    it('is paid 30 coins by Luthas, and the crate goes off with the rum', async () => {
        const said = await talkTo('Luthas');
        expect(said).toContain("I've filled a crate with bananas.");
        expect(said).toContain("Well done, here's your payment.");
        // His menu comes p_delay(3) after the payment
        expect(await talkThrough(player, time, [`Thank you, I'll be on my way`], 20)).toContain("Thank you, I'll be on my way.");
        expect(held('rs:coins')).toBe(STARTING_COINS + 30);
        expect(quest().metadata).toMatchObject({ employed: 0, crateBananas: 0, crateRum: 2 });
        expect((await journal()).text).toContain("the crate has been shipped to Wydin's store in Port Sarim.");
    }, 180_000);

    it('passes the customs officer with nothing to hide, and sails to Port Sarim', async () => {
        await goTo(BY_THE_CUSTOMS_OFFICER);
        const said = await talkTo('Customs officer', ['Can I journey on this ship?', 'Search away, I have nothing to hide.', 'Ok.']);
        expect(said).toContain("Well you've got some odd stuff, but it's all legal.");
        for (let tick = 0; tick < 20 && !server().position.equals(new Position(PORT_SARIM_DECK.x, PORT_SARIM_DECK.y, 1)); tick++) {
            await time.advance(1);
        }
        expect([server().position.x, server().position.y, server().position.level]).toEqual([
            PORT_SARIM_DECK.x,
            PORT_SARIM_DECK.y,
            PORT_SARIM_DECK.level,
        ]);
        expect(await talkThrough(player, time, [], 20)).toContain('The ship arrives at Port Sarim.');
        expect(held('rs:coins')).toBe(STARTING_COINS);
    }, 180_000);

    it("takes the apron off its hook in Gerrant's shop, once", async () => {
        await goTo(IN_GERRANTS_SHOP);
        const hanging = id('rs:white_apron:7957');
        const takes = async (said: string): Promise<void> => {
            const apron = (await player.look(6)).groundItems.find(item => item.id === hanging)!;
            await player.click(apron.ref, 'Take');
            expect(await messagesUntil(said, 12)).toContain(said);
        };
        await takes('You take an apron. It feels freshly starched and smells of laundry.');
        expect([held('rs:white_apron'), held('rs:white_apron:7957')]).toEqual([1, 0]);
        // It hangs there again for the next
        await time.advance(12);
        await takes('You already have one of those.');
        expect(held('rs:white_apron')).toBe(1);
    }, 180_000);

    it('is hired by Wydin, and let into his back room only in the white apron', async () => {
        await goTo(IN_WYDINS_STORE);
        // At the door: a word of regret, or the job there and then, on film (vR0OxHCkSeg, 18 November 2007, 2:55 to 2:57)
        const atTheDoor = async (choice: string): Promise<string> => {
            await player.click((await objectAt('Door', BACK_ROOM_DOOR_AT, 'Open')).ref, 'Open');
            return talkThrough(player, time, [choice], 60);
        };
        expect(await atTheDoor("Sorry, I didn't realise.")).toContain('Only employees of the grocery store can go in.');
        expect(quest().metadata.employed).toBe(0);
        const hired = await atTheDoor('Well, can I get a job here?');
        expect(hired).toContain('Have you got your own white apron?');
        expect(hired).toContain("Wow - you are well prepared! You're hired.");
        expect(quest().metadata.employed).toBe(2);

        // Or by a talk with him
        quest().metadata.employed = 0;
        const said = await talkTo('Wydin', ['Can I get a job here?']);
        expect(said).toContain('Have you got your own white apron?');
        expect(said).toContain("Wow - you are well prepared! You're hired. Go through to the back and tidy up for me, please.");
        expect(quest().metadata.employed).toBe(2);
        await player.click((await objectAt('Door', BACK_ROOM_DOOR_AT, 'Open')).ref, 'Open');
        expect(await talkThrough(player, time, [], 40)).toContain('Can you put your white apron on before going in there, please?');
        expect(server().position.x).toBeGreaterThanOrEqual(BACK_ROOM_DOOR_AT.x);
        await itemOption('rs:white_apron', 'Wear');
        await time.advance(2);
        expect(server().isItemEquipped(id('rs:white_apron'))).toBe(true);
        await player.click((await objectAt('Door', BACK_ROOM_DOOR_AT, 'Open')).ref, 'Open');
        for (let tick = 0; tick < 15 && server().position.x >= BACK_ROOM_DOOR_AT.x; tick++) {
            await time.advance(1);
        }
        expect(server().position.x).toBe(BACK_ROOM_DOOR_AT.x - 1);
        expect((await journal()).text).toContain("I have taken a job at Wydin's store. I now have access to the back room");
    }, 180_000);

    it('finds the rum in the crate in the back room', async () => {
        await player.click((await objectAt('Crate', BACK_ROOM_CRATE_AT, 'Search')).ref, 'Search');
        expect(await messagesUntil('You find your bottle of rum in amongst the bananas.', 15)).toEqual(
            expect.arrayContaining(['There are a lot of bananas in the crate.', 'You find your bottle of rum in amongst the bananas.']),
        );
        // The menu under its own heading, as 2004scape's p_choice2_header gives it
        expect(await talkThrough(player, time, ['No.'], 20)).toContain('Do you want to take a banana?');
        expect(held('rs:karamjan_rum')).toBe(1);
        expect(held('rs:banana')).toBe(0);
        expect(quest().metadata.crateRum).toBe(0);
        // And out again, which Wydin asks nothing about
        await player.click((await objectAt('Door', BACK_ROOM_DOOR_AT, 'Open')).ref, 'Open');
        for (let tick = 0; tick < 15 && server().position.x < BACK_ROOM_DOOR_AT.x; tick++) {
            await time.advance(1);
        }
        expect(server().position.x).toBe(BACK_ROOM_DOOR_AT.x);
    }, 120_000);

    it('keeps it all over a relog', async () => {
        await scene.relog(time);
        await time.advance(2);
        expect(stage()).toBe(1);
        expect(held('rs:karamjan_rum')).toBe(1);
        const read = await journal();
        expect(read.text).toContain('I have the Karamja Rum. I should take it to Redbeard Frank.');
        expect(read.clipped).toEqual([]);
    }, 120_000);

    it("trades the rum to Frank for One-Eyed Hector's key", async () => {
        await goTo(BY_FRANK);
        // With a banana in it he will not have it: a whole one, or slices
        server().removeFirstItem('rs:karamjan_rum');
        for (const [rum, complaint] of [
            ['rs:karamjan_rum:3165', "Arr - this here rum's got a banana stuck in it!"],
            ['rs:karamjan_rum:3164', "Arr - I don't likes banana in me rum!"],
        ]) {
            give(rum);
            expect(await talkTo('Redbeard Frank')).toContain(complaint);
            expect([held(rum), stage()]).toEqual([1, 1]);
            server().removeFirstItem(rum);
        }
        give('rs:karamjan_rum');
        const said = await talkTo('Redbeard Frank', ["So why didn't you ever get it?"]);
        expect(said).toContain("Yes, I've got some.");
        expect(said).toContain('I used to serve under a pirate captain called One-Eyed Hector.');
        // The item box's two lines, each once
        expect(said).toContain('Frank happily takes the rum... ... and hands you a');
        expect(said).toContain('key.');
        expect(said).toContain("I'm not allowed in the Blue Moon Inn. Apparently I'm a drunken trouble maker.");
        expect(stage()).toBe(2);
        expect([held('rs:karamjan_rum'), held('rs:chest_key')]).toEqual([0, 1]);
        expect((await journal()).text).toContain('I have a key that can be used to unlock the chest');
    }, 180_000);

    it("opens Hector's chest upstairs in the Blue Moon Inn with the key, and reads the message in it", async () => {
        await goTo(BY_HECTORS_CHEST);
        await player.click((await objectAt('Chest', CHEST_AT, 'Open')).ref, 'Open');
        expect(await messagesUntil('The chest is locked.', 10)).toContain('The chest is locked.');
        heard.splice(0);
        await useOnObject('rs:chest_key', 'Chest', CHEST_AT);
        const said = await messagesUntil('You take the message from the chest.', 20);
        expect(said).toEqual(
            expect.arrayContaining([
                'You unlock the chest.',
                "All that's in the chest is a message...",
                'You take the message from the chest.',
            ]),
        );
        expect([held('rs:chest_key'), held('rs:pirate_message')]).toEqual([0, 1]);
        // chest_open: Gk55SKrpRGE (25 February 2013) 11:45.95
        expect(heard.map(({ id }) => id)).toContain(52);
        await itemOption('rs:pirate_message', 'Read');
        for (let tick = 0; tick < 6 && (await player.look(0)).interfaces.screen !== PIRATE_MESSAGE_SCROLL; tick++) {
            await time.advance(1);
        }
        expect(await screenText()).toEqual(
            expect.arrayContaining([
                'Visit the city of the White Knights. In the park,',
                'Saradomin points to the X which marks the spot.',
            ]),
        );
        expect(stage()).toBe(3);
        expect((await journal()).text).toContain(
            "The note reads 'Visit the city of the White Knights. In the park, Saradomin points to the X which marks the spot.'",
        );
    }, 180_000);

    it('digs by the statue in Falador park, and the gardener comes at the player', async () => {
        await goTo(BY_THE_STATUE);
        const arrowOver = jest.spyOn(server().outgoingPackets, 'showNpcHintIcon');
        const arrowGone = jest.spyOn(server().outgoingPackets, 'hideHintIcon');
        await itemOption('rs:spade', 'Dig');
        let gardener: { ref: string } | undefined;
        const seen: Observation[] = [];
        const at = { shout: -1, blow: -1 };
        for (let tick = 0; tick < 10 && !(gardener && seen.some(observation => observation.type === 'self.hit')); tick++) {
            const now = (await time.advance(1)).observations;
            seen.push(...now);
            at.shout = at.shout < 0 && now.some(observation => observation.type === 'npc.chat') ? tick : at.shout;
            at.blow = at.blow < 0 && now.some(observation => observation.type === 'self.hit') ? tick : at.blow;
            gardener = (await player.look(8)).entities.find(each => each.type === 'npc' && each.id === npcId('rs:gardener'));
        }
        expect(gardener).toBeDefined();
        expect(seen.filter(observation => observation.type === 'npc.chat').map(observation => observation.text)).toContain(
            'First moles, now this! Take this, vandal!',
        );
        // He swings at the player as he shouts, from the south: SInMQzx1K1I (15 May 2007) 6:29.4
        expect(at.blow).toBe(at.shout);
        expect(seen.some(observation => observation.type === 'self.hit')).toBe(true);
        const spawned = scene.world.npcList.find(npc => npc?.key === 'rs:gardener' && npc.instance === server().personalInstance);
        expect(spawned).toBeDefined();
        expect(spawned!.position.y).toBe(BY_THE_STATUE.y - 1);
        // The arrow over him, on two videos of 2007, until he dies
        expect(arrowOver.mock.calls).toEqual([[spawned]]);
        expect(seen.filter(observation => observation.type === 'message.SetHintIcon')).toHaveLength(1);
        expect(arrowGone).not.toHaveBeenCalled();
        await itemOption('rs:spade', 'Dig');
        expect(await messagesUntil("I can't dig up anything with him attacking me!", 6)).toContain(
            "I can't dig up anything with him attacking me!",
        );
        expect(stage()).toBe(3);
        // This player's own gardener: the 2006 park has ordinary gardeners of the same id walking about too
        await player.click(`npc:${spawned!.worldIndex}`, 'Attack');
        const gone: string[] = [];
        for (let tick = 0; tick < 60 && spawned!.exists; tick++) {
            await time.advance(1);
            if (arrowGone.mock.calls.length !== 0) {
                gone.push(isDying(spawned!) || !spawned!.exists ? 'as he dies' : 'before');
            }
        }
        expect(spawned!.exists).toBe(false);
        expect(arrowGone).toHaveBeenCalledTimes(1);
        expect(gone[0]).toBe('as he dies');
        jest.restoreAllMocks();
        await time.advance(2);
    }, 180_000);

    it('digs up a little chest of treasure once the gardener is beaten, and the quest is done', async () => {
        // The fight can carry the player off the spot (the gardener wanders or flees): back to it, as a player would
        await goTo(BY_THE_STATUE);
        heard.splice(0);
        await itemOption('rs:spade', 'Dig');
        // The 22 May 2006 rework: a chest of treasure, Hector's casket
        const said = await messagesUntil('and find a little chest of treasure.', 10);
        expect(said).toEqual(expect.arrayContaining(['You dig a hole in the ground...', 'and find a little chest of treasure.']));
        // In the tick of that line, not after it: SInMQzx1K1I (15 May 2007) 6:41.5
        expect((await player.interfaces()).interfaces.screen).toBe(QUEST_SCROLL);
        // digspade, and quest_complete_2 with the scroll: Gk55SKrpRGE (25 February 2013), 18:57.65 and 19:01.3
        expect(heard.map(({ id }) => id)).toEqual([1470, 153]);
        expect(quest()).toMatchObject({ progress: 'complete', complete: true });
        expect(await screenText()).toEqual(
            expect.arrayContaining(["You have completed the Pirate's Treasure Quest!", "One-Eyed Hector's Treasure", 'Chest']),
        );
        // The scroll draws the casket as the item
        const drawn = ((await player.interfaces()).widgets.screen ?? []).find(widget => widget.id === ((QUEST_SCROLL << 16) | 3));
        expect(drawn?.itemId).toBe(id('rs:casket:7956'));
        expect([held('rs:casket:7956'), held('rs:coins'), held('rs:gold_ring'), held('rs:emerald')]).toEqual([1, STARTING_COINS, 0, 0]);
        expect(server().getQuestPoints()).toBe(2);
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        const read = await journal();
        expect(read.text).toContain('QUEST COMPLETE!');
        expect(read.clipped).toEqual([]);
        await itemOption('rs:spade', 'Dig');
        expect(await messagesOver(3)).toContain('It seems a shame to dig up these nice flowers for no reason.');
    }, 180_000);

    it("opens Hector's casket for the treasure, and Frank wants no share", async () => {
        heard.splice(0);
        await itemOption('rs:casket:7956', 'Open');
        // In the chat, not in a box, on two videos of 2007
        expect(await messagesOver(2)).toContain("You open the casket, and find One-Eyed Hector's treasure.");
        // chest_open: that film, 19:05.2
        expect(heard.map(({ id }) => id)).toEqual([52]);
        expect(server().interfaceState.chatboxWidget).toBeFalsy();
        expect([held('rs:casket:7956'), held('rs:coins'), held('rs:gold_ring'), held('rs:emerald')]).toEqual([
            0,
            STARTING_COINS + 450,
            1,
            1,
        ]);
        give('rs:casket:7956');
        await goTo(BY_FRANK);
        await use('rs:casket:7956');
        const { npc, row } = await npcInReach('Redbeard Frank', 'Use');
        await player.click(npc.ref, row.option);
        const said = await talkThrough(player, time, [], 20);
        expect(said).toContain('I have the treasure, would you like a share?');
        expect(said).toContain("You enjoy it. It's what Hector would have wanted.");
    }, 180_000);

    it('breaks Karamjan rum on a teleport spell', async () => {
        give('rs:karamjan_rum');
        give('rs:law_rune');
        give('rs:air_rune', 3);
        give('rs:fire_rune');
        trainedTo(server(), Skill.MAGIC, 25);
        await player.openTab(MAGIC_TAB);
        await time.advance(1);
        await player.click(`widget:${(SPELLBOOK << 16) | VARROCK_TELEPORT}`);
        // As 2004scape's and Lost City's p_telejump_safe, on landing
        expect(await messagesUntil('Your Karamjan rum gets broken and spilled.', 8)).toContain(
            'Your Karamjan rum gets broken and spilled.',
        );
        expect(held('rs:karamjan_rum')).toBe(0);
    }, 120_000);

    it('pays the fare home from Karamja with rum and is not searched, the quest done', async () => {
        // OSRS and 2009scape give the quest's finishers Pay-fare on the Karamja ships; before it, the officer searches
        await goTo(BY_THE_CUSTOMS_OFFICER);
        give('rs:karamjan_rum');
        await time.advance(1);
        const coins = held('rs:coins');
        const { npc } = await npcInReach('Customs officer', 'Pay-Fare');
        await player.click(npc.ref, 'Pay-Fare');
        for (let tick = 0; tick < 20 && !server().position.equals(new Position(PORT_SARIM_DECK.x, PORT_SARIM_DECK.y, 1)); tick++) {
            await time.advance(1);
        }
        expect([server().position.x, server().position.y, server().position.level]).toEqual([
            PORT_SARIM_DECK.x,
            PORT_SARIM_DECK.y,
            PORT_SARIM_DECK.level,
        ]);
        expect(held('rs:karamjan_rum')).toBe(1);
        expect(held('rs:coins')).toBeLessThan(coins);
    }, 180_000);
});

import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import { findItem, findShop, widgets } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import { handler as buyFromShop } from '@plugins/items/shopping/buy-from-shop.plugin';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { walkOnFoot } from './util/walk-on-foot';

/**
 * Dragon Slayer played through the client: the Guildmaster sends the player to Oziach, who keeps his rune plate for
 * heroes and tells of Elvarg, the three map pieces (with the maze key) and the Duke's shield; the Oracle's rhyme, and
 * the magic door beneath Ice Mountain taking its four things for the chest's piece; Melzar's Maze opened with the key,
 * a giant rat's red key, the green door and the chest's piece; Wormbrain paid 10,000 coins for his; the map joined;
 * the Duke's anti-dragon shield; Klarense's ship bought and her hold patched with three planks; a relog; Ned hired and
 * given the map; the voyage and the crash on Crandor; Elvarg's gate, and Elvarg killed behind the shield, which holds
 * her fire to ten; the reward, Oziach's shop, and a rune platebody and a god platebody worn at last.
 */
describe('Dragon Slayer', () => {
    const SEED = 131;
    const QUEST = 'rs:dragon_slayer';
    const INVENTORY_TAB = 3;
    const IN_THE_GUILD = { x: 3191, y: 3360, level: 0 };
    const BY_OZIACH = { x: 3068, y: 3516, level: 0 };
    const BY_THE_ORACLE = { x: 3013, y: 3500, level: 0 };
    const OUTSIDE_THE_MAGIC_DOOR = { x: 3050, y: 9840, level: 0 };
    const MAGIC_DOOR_AT = { x: 3051, y: 9840 };
    const MINE_CHEST_AT = { x: 3057, y: 9841 };
    const OUTSIDE_THE_MAZE = { x: 2942, y: 3248, level: 0 };
    const MAZE_DOOR_AT = { x: 2941, y: 3248 };
    const BEFORE_THE_GREEN_DOOR = { x: 2936, y: 9654, level: 0 };
    const GREEN_DOOR_AT = { x: 2936, y: 9655 };
    const MAZE_CHEST_AT = { x: 2935, y: 9657 };
    /** In the jail's corridor, outside Wormbrain's cell: he is talked to through its bars (an approach op). */
    const OUTSIDE_WORMBRAINS_CELL = { x: 3011, y: 3186, level: 0 };
    const BY_THE_DUKE = { x: 3210, y: 3220, level: 1 };
    const BY_KLARENSE = { x: 3047, y: 3203, level: 0 };
    const GANGPLANK_AT = { x: 3047, y: 3205 };
    const HATCH_AT = { x: 3049, y: 3208 };
    const HOLE_AT = { x: 3047, y: 9639 };
    const BY_NED = { x: 3099, y: 3257, level: 0 };
    const CRANDOR_LANDING = { x: 2851, y: 3235, level: 0 };
    const OUTSIDE_ELVARGS_GATE = { x: 2846, y: 9636, level: 0 };
    const ELVARGS_GATE_AT = { x: 2847, y: 9636 };
    /** North along the shore from the wreck, round behind the mountain, and up it from the north. */
    const ROUND_CRANDORS_MOUNTAIN = [
        { x: 2849, y: 3251 },
        { x: 2846, y: 3265 },
        { x: 2847, y: 3280 },
        { x: 2846, y: 3291 },
        { x: 2834, y: 3292 },
        { x: 2831, y: 3279 },
    ];
    const BY_THE_ROCK_OPENING = { x: 2833, y: 3257 };
    const SECRET_WALL_AT = { x: 2836, y: 9600 };
    const BY_THE_VOLCANOS_ROPE = { x: 2856, y: 9567 };
    /** Down from the volcano's rim, and east over Karamja to the pier the boat to Port Sarim lies at. */
    const TO_THE_BOAT = [
        { x: 2871, y: 3167 },
        { x: 2887, y: 3156 },
        { x: 2907, y: 3154 },
        { x: 2927, y: 3152 },
        { x: 2953, y: 3147 },
    ];
    const RUNE_SCIMITAR = 1333;
    const RED_KEY = 1543;
    const BREATH = 84;
    /** Her own, not every dragon's */
    const DEATH = 4642;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const quest = () => server().getQuest(QUEST);
    const stage = () => quest().progress;
    const held = (key: string) => server().inventory.amount(id(key));
    const give = (key: string, amount = 1) => {
        if (findItem(key)!.stackable) {
            server().giveItem({ itemId: id(key), amount });
            return;
        }
        for (let each = 0; each < amount; each++) {
            server().giveItem(key);
        }
    };
    const at = () => [server().position.x, server().position.y, server().position.level];
    const messages = (observations: Observation[]): string[] =>
        observations
            .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
            .map(observation => String(observation.message));
    const until = async (come: () => boolean) => {
        for (let tick = 0; tick < 25 && !come(); tick++) {
            await time.advance(1);
        }
        expect({ come: come(), at: at() }).toEqual({ come: true, at: at() });
    };
    const objectSeen = async (name: string, option: string) => {
        const found = (await player.look(12)).entities.find(
            seen => seen.type === 'object' && seen.name === name && seen.options.includes(option),
        );
        if (!found) {
            throw new Error(`No ${name} to ${option}, seen from ${at()}.`);
        }
        return found;
    };
    const messagesUntil = async (last: string, ticks = 30): Promise<string[]> => {
        const said: string[] = [];
        for (let tick = 0; tick < ticks && !said.includes(last); tick++) {
            said.push(...messages((await time.advance(1)).observations));
        }
        return said;
    };
    const goTo = async (where: { x: number; y: number; level: number }) => {
        server().teleport(new Position(where.x, where.y, where.level));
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
    const talkTo = async (name: string, choices: string[] = [], option = 'Talk-to'): Promise<string> => {
        const { npc } = await npcInReach(name, option);
        await player.click(npc.ref, option);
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
    const clickObject = async (name: string, where: { x: number; y: number }, option: string) => {
        await player.click((await objectAt(name, where, option)).ref, option);
    };
    const inventorySlot = (key: string) => `item:${server().inventory.findIndex(id(key))}`;
    /** Selects an inventory item's Use, as a player does, for the next click to use it on something. */
    const use = async (key: string) => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(inventorySlot(key), 'Use');
        await time.advance(1);
    };
    const useOnObject = async (key: string, name: string, where: { x: number; y: number }, option: string): Promise<void> => {
        await objectAt(name, where, option);
        await use(key);
        const object = await objectAt(name, where, option);
        const row = (await player.menuFor(object.ref)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(object.ref, row.option);
    };
    const useOnItem = async (key: string, onKey: string): Promise<void> => {
        await use(key);
        const target = inventorySlot(onKey);
        const row = (await player.menuFor(target)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(target, row.option);
    };
    const itemOption = async (key: string, option: string) => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(inventorySlot(key), option);
    };
    const journal = async (): Promise<{ text: string; clipped: string[] }> => {
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        const read = await readJournal(player, time, 'Dragon Slayer');
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        return read;
    };
    const screenText = async (): Promise<string[]> =>
        ((await player.interfaces()).widgets.screen ?? []).filter(widget => widget.visible && widget.text).map(widget => widget.text!);
    const killWith = async (name: string, maxTicks: number): Promise<Observation[]> => {
        const { npc } = await npcInReach(name, 'Attack');
        await player.click(npc.ref, 'Attack');
        const seen: Observation[] = [];
        for (let tick = 0; tick < maxTicks; tick++) {
            seen.push(...(await time.advance(1)).observations);
            if (!(await player.look(12)).entities.some(entity => entity.type === 'npc' && entity.name === name)) {
                break;
            }
        }
        return seen;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: IN_THE_GUILD,
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99, ranged: 40 },
            equipment: { main_hand: RUNE_SCIMITAR },
            inventory: [],
        });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('starts with the Guildmaster, who sends the player to Oziach', async () => {
        expect((await journal()).text).toContain("I can start this quest by speaking to the Guildmaster in the Champions' Guild");
        const said = await talkTo('Guild master', ['Do you know where I could get a Rune Plate mail body?']);
        expect(said).toContain('Greetings!');
        expect(said).toContain('Oziach lives in a hut, by the cliffs to the west of Edgeville.');
        expect(stage()).toBe(1);
        expect((await journal()).text).toContain('I should speak to Oziach, who lives by the cliffs to the west of Edgeville.');
    }, 180_000);

    it('has Oziach keep his shop shut, tell of Elvarg, the map pieces and the shield, and hand over the maze key', async () => {
        await goTo(BY_OZIACH);
        expect(await talkTo('Oziach', [], 'Trade')).toContain("I ain't got nothing to sell ye, adventurer.");
        const said = await talkTo('Oziach', [
            'Can you sell me some Rune plate mail?',
            "The guildmaster of the Champions' Guild told me.",
            'So how am I meant to prove that?',
            'And will I need anything to defeat this dragon?',
            'So where can I find this dragon?',
            'Where is the first piece of the map?',
            'Where is the second piece of the map?',
            'Where is the third piece of the map?',
            'Where can I get an antidragon shield?',
            "Ok I'll try and get everything together.",
        ]);
        expect(said).toContain("So you'll need to prove to me that you're a hero before you can buy some.");
        expect(said).toContain('Oziach hands you a key.');
        expect(said).toContain('I believe the Duke of Lumbridge Castle may have one in his armoury.');
        expect(said).toContain('Fare ye well.');
        expect(stage()).toBe(2);
        expect(quest().metadata).toMatchObject({ oracle: 1, knowsAboutShield: true, knowsAboutGoblin: true });
        expect(held('rs:maze_key')).toBe(1);
        expect(await talkTo('Oziach', [], 'Trade')).toContain("I'm not sellin' ye anything till you've slayed that dragon!");
        const read = await journal();
        expect(read.text).toContain("One-third of the map is in Melzar's Maze, near Rimmington.");
        expect(read.text).toContain('I should see if there is a ship for sale in Port Sarim.');
        expect(read.clipped).toEqual([]);
    }, 240_000);

    it('will not let a rune platebody be worn before the dragon is dead', async () => {
        give('rs:rune_platebody');
        await time.advance(1);
        await itemOption('rs:rune_platebody', 'Wear');
        const said = await messagesUntil('You need to complete the Dragon Slayer quest first.', 5);
        expect(said).toContain('You have not earned the right to wear this yet.');
        expect(server().isItemEquipped(id('rs:rune_platebody'))).toBe(false);
    }, 60_000);

    it("has the Oracle say her rhyme, and the magic door take its four things for the chest's piece", async () => {
        await goTo(BY_THE_ORACLE);
        const said = await talkTo('Oracle', ['I seek a piece of the map to the island of Crandor.']);
        expect(said).toContain('First, a drink used by a mage.');
        expect(quest().metadata.oracle).toBe(2);
        expect((await journal()).text).toContain('Next, some worm string, changed to sheet.');

        await goTo(OUTSIDE_THE_MAGIC_DOOR);
        await clickObject('Door', MAGIC_DOOR_AT, 'Open');
        expect(await messagesUntil('The door is locked.', 6)).toContain('The door is locked.');
        for (const key of ['rs:wizards_mind_bomb', 'rs:silk', 'rs:lobster_pot', 'rs:unfired_bowl']) {
            give(key);
        }
        await time.advance(1);
        await clickObject('Door', MAGIC_DOOR_AT, 'Open');
        expect(await messagesUntil("lobster pot and wizard's mind bomb in your inventory.", 8)).toContain(
            'A strange glow appears around the silk, unfired bowl,',
        );
        await time.advance(3);
        expect(at()).toEqual([3051, 9840, 0]);
        expect(['rs:wizards_mind_bomb', 'rs:silk', 'rs:lobster_pot', 'rs:unfired_bowl'].map(held)).toEqual([0, 0, 0, 0]);

        await clickObject('Chest', MINE_CHEST_AT, 'Open');
        expect(await messagesUntil('You open the chest.', 10)).toContain('You open the chest.');
        await time.advance(2);
        await clickObject('Chest', MINE_CHEST_AT, 'Search');
        expect(await talkThrough(player, time, [], 30)).toContain('You find a map piece in the chest.');
        expect(held('rs:map_part:1537')).toBe(1);
    }, 240_000);

    it("opens Melzar's Maze with the key, has a giant rat drop the red key, and finds the piece past the green door", async () => {
        await goTo(OUTSIDE_THE_MAZE);
        await clickObject('Door', MAZE_DOOR_AT, 'Open');
        expect(await messagesUntil('The door is securely locked.', 8)).toContain('The door is securely locked.');
        await useOnObject('rs:maze_key', 'Door', MAZE_DOOR_AT, 'Open');
        for (let tick = 0; tick < 8 && server().position.x !== MAZE_DOOR_AT.x - 1; tick++) {
            await time.advance(1);
        }
        expect(at()).toEqual([MAZE_DOOR_AT.x - 1, MAZE_DOOR_AT.y, 0]);
        expect(held('rs:maze_key')).toBe(1);

        // One of the maze's giant rats, beside the player
        const rat = await scene.world.spawnNpc('rs:giant_rat:748', new Position(2939, 3249, 0), 'SOUTH', 0, null, { respawn: false });
        await time.advance(2);
        await player.click(`npc:${rat.worldIndex}`, 'Attack');
        for (let tick = 0; tick < 40 && rat.exists; tick++) {
            await time.advance(1);
        }
        expect(rat.exists).toBe(false);
        await time.advance(2);
        const key = (await player.look(6)).groundItems.find(item => item.id === RED_KEY);
        expect(key).toBeDefined();
        await player.click(key!.ref, 'Take');
        await time.advance(4);
        expect(held('rs:key:1543')).toBe(1);

        // The rest of the maze as the red key's door is, to the cellar's green door with the lesser demon's key
        await goTo(BEFORE_THE_GREEN_DOOR);
        give('rs:key:1548');
        await time.advance(1);
        await clickObject('Green door', GREEN_DOOR_AT, 'Open');
        expect(await messagesUntil('This door is securely locked.', 8)).toContain('This door is securely locked.');
        await useOnObject('rs:key:1548', 'Green door', GREEN_DOOR_AT, 'Open');
        expect(await messagesUntil('The key disintegrates as it unlocks the door...', 8)).toContain(
            'The key disintegrates as it unlocks the door...',
        );
        await time.advance(3);
        expect(at()).toEqual([GREEN_DOOR_AT.x, GREEN_DOOR_AT.y + 1, 0]);
        expect(held('rs:key:1548')).toBe(0);
        await clickObject('Chest', MAZE_CHEST_AT, 'Open');
        expect(await messagesUntil('You open the chest.', 10)).toContain('You open the chest.');
        await time.advance(2);
        await clickObject('Chest', MAZE_CHEST_AT, 'Search');
        expect(await talkThrough(player, time, [], 30)).toContain('You find a map piece in the chest.');
        expect(held('rs:map_part')).toBe(1);
    }, 300_000);

    it('buys Wormbrain’s piece for 10,000 coins, and joins the three into the map to Crandor', async () => {
        give('rs:coins', 10000);
        await goTo(OUTSIDE_WORMBRAINS_CELL);
        const said = await talkTo('Wormbrain', [
            "I believe you've got a piece of map that I need.",
            'I suppose I could pay you for the map piece...',
            'Alright then, 10,000 it is.',
        ]);
        expect(said).toContain('Me not stoopid, it worth at least 10,000 coins!');
        expect(said).toContain('You buy the map piece from Wormbrain.');
        // Through the bars: the player never left the corridor
        expect(server().position.x).toBeLessThanOrEqual(OUTSIDE_WORMBRAINS_CELL.x + 1);
        expect([held('rs:coins'), held('rs:map_part:1536')]).toEqual([0, 1]);
        const pieces = (await journal()).text;
        expect(pieces).toContain('I found the piece of the map that the goblin, Wormbrain, stole.');
        expect(pieces).toContain('I found the piece of the map that was hidden in beneath Ice Mountain.');

        await useOnItem('rs:map_part', 'rs:map_part:1536');
        expect(await talkThrough(player, time, [], 20)).toContain(
            'You join the three pieces together and assemble a map that shows the route through the reefs to Crandor.',
        );
        expect(['rs:map_part', 'rs:map_part:1536', 'rs:map_part:1537', 'rs:crandor_map'].map(held)).toEqual([0, 0, 0, 1]);
    }, 180_000);

    it("is given the Duke's anti-dragon shield", async () => {
        await goTo(BY_THE_DUKE);
        const said = await talkTo('Duke Horacio', ["I seek a shield that will protect me from the dragon's breath."]);
        expect(said).toContain('Greetings. Welcome to my castle.');
        // The shield is a choice in his own menu, beside Rune Mysteries' two
        expect(said).toContain('Have you any quests for me?');
        expect(said).toContain('The Duke hands you a shield.');
        expect(held('rs:anti_dragon_shield')).toBe(1);
        expect((await journal()).text).toContain('The Duke of Lumbridge gave me an anti-dragonbreath shield.');
    }, 120_000);

    it("buys Klarense's ship and patches her hold with three planks", async () => {
        give('rs:coins', 2000);
        await goTo(BY_KLARENSE);
        await clickObject('Gangplank', GANGPLANK_AT, 'Cross');
        expect(await talkThrough(player, time, [], 20)).toContain("Hey, stay off my ship! That's private property!");
        const said = await talkTo('Klarense', ["I don't suppose I could buy it?", 'Yep, sounds good.']);
        expect(said).toContain('How does 2000 gold sound for a price?');
        expect(said).toContain("Okey dokey, she's all yours!");
        expect([stage(), held('rs:coins')]).toEqual([3, 0]);

        await clickObject('Gangplank', GANGPLANK_AT, 'Cross');
        expect(await messagesUntil('You board the ship.', 8)).toContain('You board the ship.');
        await time.advance(2);
        expect(at()).toEqual([3047, 3207, 1]);
        await clickObject('Ladder', HATCH_AT, 'Climb-down');
        for (let tick = 0; tick < 8 && server().position.y < 6400; tick++) {
            await time.advance(1);
        }
        expect(at()).toEqual([3047, 9640, 1]);

        give('rs:plank', 3);
        give('rs:steel_nails', 90);
        give('rs:hammer');
        await time.advance(1);
        for (let plank = 0; plank < 3; plank++) {
            await useOnObject('rs:plank', 'Hole', HOLE_AT, 'Repair');
            const box = await talkThrough(player, time, [], 30);
            expect(box).toContain(
                plank < 2
                    ? 'You still need more planks to close the hole completely.'
                    : 'You have successfully patched the holes in the ship.',
            );
        }
        expect([stage(), quest().metadata.planks, held('rs:plank'), held('rs:steel_nails')]).toEqual([7, 3, 0, 0]);
        expect(at()).toEqual([3047, 9640, 2]);
    }, 300_000);

    it('keeps the repaired ship and the map over a relog', async () => {
        await scene.relog(time);
        await time.advance(2);
        expect([stage(), quest().metadata.planks, held('rs:crandor_map')]).toEqual([7, 3, 1]);
        const read = await journal();
        expect(read.text).toContain('I have repaired my ship using wooden planks and steel nails.');
        expect(read.text).toContain('I still need to find a captain for my ship.');
        expect(read.clipped).toEqual([]);
    }, 120_000);

    it('hires Ned, who takes the map', async () => {
        await goTo(BY_NED);
        // His greeting carries the Crandor question; one of his own choices goes on with his own talk, greeting once
        const rope = await talkTo('Ned', ['Yes, I would like some rope.', "That's a little more than I want to pay."]);
        expect(rope).toContain("You're a sailor? Could you take me to the island of Crandor?");
        expect(rope).toContain('Well, I can sell you some rope for 15 coins.');
        expect(rope.split('me friends call me Ned').length - 1).toBe(1);
        const hired = await talkTo('Ned', ["You're a sailor? Could you take me to the island of Crandor?"]);
        expect(hired).toContain('I miss those days. If you could get me a ship I would take you anywhere.');
        expect(hired).toContain('Just show me the map and we can get ready to go!');
        expect(quest().metadata.nedHired).toBe(true);
        const given = await talkTo('Ned', ['So are you going to take me to Crandor Island now then?']);
        expect(given).toContain('You give the map to Ned.');
        expect(given).toContain("I'll meet you at the ship then.");
        expect([stage(), held('rs:crandor_map')]).toEqual([8, 0]);
        expect((await journal()).text).toContain('Now I should go to my ship in Port Sarim and set sail for Crandor!');
    }, 180_000);

    it('sails with Ned from the hold, and crashes on Crandor', async () => {
        await goTo({ x: 3047, y: 3207, level: 1 });
        await clickObject('Ladder', HATCH_AT, 'Climb-down');
        for (let tick = 0; tick < 8 && server().position.y < 6400; tick++) {
            await time.advance(1);
        }
        expect(at()).toEqual([3047, 9640, 3]);
        const { npc } = await npcInReach('Ned', 'Talk-to');
        await player.click(npc.ref, 'Talk-to');
        const ready = await talkThrough(player, time, ['Yep, lets go!'], 40);
        expect(ready).toContain('Ah! There you are! Ready to go?');
        expect(await screenText()).toContain('You sail to Crandor Isle.');
        expect(stage()).toBe(9);
        const crash = await talkThrough(player, time, [], 60);
        expect(crash).toContain('You hear a loud crack as the ship comes to a juddering halt.');
        expect(crash).toContain('Gee... you think?');
        expect(at()).toEqual([CRANDOR_LANDING.x, CRANDOR_LANDING.y, CRANDOR_LANDING.level]);
        expect((await journal()).text).toContain('I now had all three pieces of the map to Crandor.');
    }, 180_000);

    it('goes through her gate and kills Elvarg behind the shield, which holds her fire to ten', async () => {
        await itemOption('rs:anti_dragon_shield', 'Wear');
        await time.advance(2);
        expect(server().isItemEquipped(id('rs:anti_dragon_shield'))).toBe(true);
        // From the wreck over the island, down the hole in its rock, and to her gate
        for (const landmark of ROUND_CRANDORS_MOUNTAIN) {
            await walkOnFoot(player, time, landmark, 1);
        }
        await walkOnFoot(player, time, BY_THE_ROCK_OPENING, 1);
        await clickInView(player, time, (await objectSeen('Rock opening', 'Climb-down')).ref, 'Climb-down');
        await until(() => server().position.y > 6400);
        await walkOnFoot(player, time, OUTSIDE_ELVARGS_GATE);
        await clickObject('Gate', ELVARGS_GATE_AT, 'Open');
        await time.advance(4);
        expect(at()).toEqual([ELVARGS_GATE_AT.x, ELVARGS_GATE_AT.y, 0]);

        const strength = server().skills.strength.exp;
        const defence = server().skills.defence.exp;
        const seen = await killWith('Elvarg', 300);
        const said = messages(seen);
        const breaths = seen.filter(observation => observation.type === 'npc.animation' && observation.animation === BREATH);
        expect(breaths.length).toBeGreaterThan(0);
        expect(said).toContain('Your shield absorbs most of the dragon fire!');
        const breathHits = seen.filter(
            // A tick after she breathes: later than a bite's, which shows as she bites
            observation => observation.type === 'self.hit' && breaths.some(breath => breath.tick + 1 === observation.tick),
        );
        expect(breathHits.every(hit => Number(hit.damage) <= 10)).toBe(true);

        // She falls a tick after the last blow, and the scroll is there three after it, as on films of September and December 2006; the
        // player stands outside in the same moment
        const fell = seen.find(observation => observation.type === 'npc.animation' && observation.animation === DEATH)!.tick;
        const lastBlow = Math.max(...seen.filter(({ type, tick }) => type === 'npc.hit' && tick <= fell).map(({ tick }) => tick));
        const scroll = [...seen, ...(await time.until({ observation: 'message.ShowScreenWidget', maxTicks: 6 })).observations].find(
            observation => observation.type === 'message.ShowScreenWidget',
        )!.tick;
        expect([fell - lastBlow, scroll - lastBlow]).toEqual([1, 3]);
        expect(quest()).toMatchObject({ progress: 'complete', complete: true });
        expect(await screenText()).toEqual(
            expect.arrayContaining([
                'You have completed the Dragon Slayer Quest!',
                '2 Quest Points',
                'Ability to wear Rune',
                'Platebody',
                '18,650 Strength XP',
                '18,650 Defence XP',
            ]),
        );
        // Her fight trains attack (the scimitar's first style); the reward is all the strength and defence gained
        expect([server().skills.strength.exp - strength, server().skills.defence.exp - defence]).toEqual([18650, 18650]);
        expect(server().getQuestPoints()).toBe(2);
        expect(at()).toEqual([OUTSIDE_ELVARGS_GATE.x, OUTSIDE_ELVARGS_GATE.y, 0]);
        const read = await journal();
        expect(read.text).toContain('Oziach agreed to sell me Rune Plate, the armour of heroes!');
        expect(read.text).toContain('QUEST COMPLETE!');
    }, 300_000);

    it('goes home from Crandor on foot: through the secret wall into the volcano, up its rope, and down to the boat', async () => {
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        await walkOnFoot(player, time, { x: SECRET_WALL_AT.x, y: SECRET_WALL_AT.y });
        await clickInView(player, time, (await objectSeen('Wall', 'Open')).ref, 'Open');
        expect(await messagesUntil('You remember where the secret door is for future reference.', 10)).toContain(
            'You found a secret door!',
        );
        await until(() => server().position.y < SECRET_WALL_AT.y);
        await time.advance(3);
        await walkOnFoot(player, time, BY_THE_VOLCANOS_ROPE, 2);
        await clickInView(player, time, (await objectSeen('Climbing rope', 'Climb')).ref, 'Climb');
        await until(() => server().position.y < 6400);
        await time.advance(2);
        for (const landmark of TO_THE_BOAT) {
            await walkOnFoot(player, time, landmark, 2);
        }
        await npcInReach('Customs officer', 'Talk-to');
    }, 300_000);

    it('has Oziach open his shop, and a rune platebody and a god platebody worn at last', async () => {
        server().interfaceState.closeAllSlots();
        await goTo(BY_OZIACH);
        const said = await talkTo('Oziach', ['Can I buy a rune plate mail body now please?']);
        expect(said).toContain('I have slain the dragon!');
        for (let tick = 0; tick < 6 && !(await player.look(0)).interfaces.screen; tick++) {
            await time.advance(1);
        }
        expect((await player.look(0)).interfaces.screen).not.toBeNull();
        // The green body: 7,800 coins' worth at 1.3. The harness client cannot click a shop's stock: bought as its button does
        const shop = findShop('rs:shop/runeplateshop')!;
        const slot = shop.container.findIndex(id('rs:green_d_hide_body'));
        const coins = held('rs:coins');
        give('rs:coins', 10_140);
        await buyFromShop({
            player: server(),
            itemId: id('rs:green_d_hide_body'),
            itemSlot: slot,
            widgetId: widgets.shop.widgetId,
            containerId: widgets.shop.containerId,
            option: 'buy-1',
        } as ItemInteractionAction);
        await time.advance(1);
        expect([held('rs:green_d_hide_body'), held('rs:coins')]).toEqual([1, coins]);
        server().interfaceState.closeAllSlots();
        await time.advance(1);

        await itemOption('rs:rune_platebody', 'Wear');
        await time.advance(2);
        expect(server().isItemEquipped(id('rs:rune_platebody'))).toBe(true);
        give('rs:guthix_platebody');
        await time.advance(1);
        await itemOption('rs:guthix_platebody', 'Wear');
        await time.advance(2);
        expect(server().isItemEquipped(id('rs:guthix_platebody'))).toBe(true);
        await itemOption('rs:green_d_hide_body', 'Wear');
        await time.advance(2);
        expect(server().isItemEquipped(id('rs:green_d_hide_body'))).toBe(true);
    }, 180_000);
});

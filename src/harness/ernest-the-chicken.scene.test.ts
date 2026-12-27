import { findItem } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { acrossDoor, doorSides } from '@plugins/quests/ernest-the-chicken/maze';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';
import { type Heard, listen } from './util/listen';
import { type Opened, walkOnFoot } from './util/walk-on-foot';

/**
 * Ernest the Chicken played through the client, the 2006 rework: Veronica, the manor's front doors (which slam shut
 * and will not open from inside), Professor Oddenstein, the poisoned piranhas and the pressure gauge, the compost
 * heap's key and the closet's rubber tube, the secret passage and the lever maze walked lever by lever and door by
 * door to the oil can (a relog in the middle of it), the way out by the passage's lever, and the machine turning
 * Ernest back. The world spawns none of the quest's items: the scene gives the fish food, poison and spade, and lays
 * the rubber tube and oil can where 2004scape has them, for the player to pick up.
 */
describe('Ernest the Chicken', () => {
    const SEED = 101;
    const QUEST = 'rs:ernest_the_chicken';
    const INVENTORY_TAB = 3;
    const LEVERS_VARP = 33;
    const DOORS_VARP = 668;
    /** Varp 33's bits 1-6, the levers (bit 0 is not the quest's). */
    const LEVER_BITS = 0b1111110;
    const BY_VERONICA = { x: 3110, y: 3333, level: 0 };
    const OUTSIDE_THE_FRONT_DOORS = { x: 3108, y: 3350, level: 0 };
    /** From the library by the north hall and the kitchen to the room with the back door. */
    const THROUGH_THE_MANOR = [
        { x: 3103, y: 3362 },
        { x: 3103, y: 3366 },
        { x: 3104, y: 3369 },
        { x: 3111, y: 3370 },
        { x: 3117, y: 3362 },
        { x: 3121, y: 3357 },
    ];
    /** By the garden's east side and the front of the manor. */
    const ROUND_TO_VERONICA = [
        { x: 3128, y: 3363 },
        { x: 3128, y: 3355 },
        { x: 3119, y: 3350 },
        { x: 3109, y: 3345 },
        { x: 3110, y: 3334 },
    ];
    const BACK_DOOR_AT = { x: 3123, y: 3361 };
    const OUTSIDE_THE_BACK_DOOR = { x: 3123, y: 3361 };
    const IN_ODDENSTEINS_ROOM = { x: 3110, y: 3364, level: 2 };
    const BY_THE_FOUNTAIN = { x: 3089, y: 3335, level: 0 };
    const BY_THE_COMPOST = { x: 3086, y: 3360, level: 0 };
    const OUTSIDE_THE_CLOSET = { x: 3105, y: 3367, level: 0 };
    const IN_THE_LIBRARY = { x: 3099, y: 3360, level: 0 };
    const RUBBER_TUBE_AT = { x: 3111, y: 3367, level: 0 };
    const OIL_CAN_AT = { x: 3092, y: 9755, level: 0 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let heard: Heard[];
    /** The sounds of the last while, each with the ticks since the first, by Jagex's numbers. */
    const lastHeard = (...ids: number[]): [id: number, after: number][] => {
        const sounds = heard.splice(0).filter(({ id }) => ids.includes(id));
        return sounds.map(({ id, tick }) => [id, tick - sounds[0].tick]);
    };

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const stage = () => server().getQuest(QUEST).progress;
    const held = (key: string) => server().inventory.amount(id(key));
    const at = () => server().position;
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
    /** Messages until one of them is `last`, or the ticks run out. */
    const messagesUntil = async (last: string, ticks = 30): Promise<string[]> => {
        const said: string[] = [];
        for (let tick = 0; tick < ticks && !said.includes(last); tick++) {
            said.push(...messages((await time.advance(1)).observations));
        }
        return said;
    };
    const goTo = async (to: { x: number; y: number; level: number }) => {
        server().teleport(new Position(to.x, to.y, to.level));
        await time.advance(3);
    };
    const object = async (name: string, where: { x: number; y: number }, radius = 12) => {
        const found = (await player.look(radius)).entities.find(
            seen => seen.type === 'object' && seen.name === name && seen.at.x === where.x && seen.at.y === where.y,
        );
        if (!found) {
            throw new Error(`No ${name} in view at ${where.x},${where.y}.`);
        }
        return found;
    };
    /** An NPC in view and in the mouse's reach; Oddenstein wanders, so the player waits for him to stray into it. */
    const npcInReach = async (name: string, option: string) => {
        for (let tries = 0; ; tries++) {
            const npc = (await player.look(10)).entities.find(seen => seen.type === 'npc' && seen.name === name);
            const menu = npc ? await player.menuFor(npc.ref).catch(() => null) : null;
            if (npc && menu?.menu.some(row => row.option.startsWith(option))) {
                return npc;
            }
            if (tries === 20) {
                throw new Error(`${name} never came within the player's reach.`);
            }
            await time.advance(2);
        }
    };
    /** The NPCs the client showed during cutscenes. */
    const staged = new Set<string>();
    /** Reads on through a talk and any cutscene it starts, until the player is free. */
    const readOn = async (choices: string[] = []): Promise<string> => {
        const said = [await talkThrough(player, time, choices, 200)];
        for (let round = 0; round < 200 && server().lock.has('cutscene'); round++) {
            said.push(await talkThrough(player, time, [], 4));
            for (const seen of (await player.look(6)).entities.filter(each => each.type === 'npc')) {
                staged.add(seen.name ?? '');
            }
        }
        await time.advance(2);
        return said.join(' ');
    };
    const talkTo = async (name: string, choices: string[] = []): Promise<string> => {
        await player.click((await npcInReach(name, 'Talk-to')).ref, 'Talk-to');
        return readOn(choices);
    };
    const use = async (key: string) => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${server().inventory.findIndex(id(key))}`, 'Use');
        await time.advance(1);
    };
    const useOn = async (key: string, target: string): Promise<void> => {
        await use(key);
        const row = (await player.menuFor(target)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(target, row.option);
    };
    const KEYS: { [name: string]: string } = { 'Rubber tube': 'rs:rubber_tube', 'Oil can': 'rs:oil_can' };
    const take = async (name: string, where: { x: number; y: number }) => {
        await approach(where);
        const item = (await player.look(12)).groundItems.find(seen => seen.name === name && seen.at.x === where.x && seen.at.y === where.y);
        if (!item) {
            throw new Error(`No ${name} on the ground at ${where.x},${where.y}.`);
        }
        const before = held(KEYS[name]);
        await clickInView(item.ref, 'Take');
        for (let tick = 0; tick < 30 && held(KEYS[name]) === before; tick++) {
            await time.advance(1);
        }
    };
    const journal = async (): Promise<{ text: string; clipped: string[] }> => {
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        const read = await readJournal(player, time, 'Ernest the Chicken');
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        return read;
    };
    const levers = async () => (await player.varp(LEVERS_VARP)).value & LEVER_BITS;
    const doors = async () => (await player.varp(DOORS_VARP)).value;

    /**
     * Clicks an option on what the mouse can get at: the maze's barrels and crates stand in front of some doors and
     * levers, so the camera turns until the option is offered, as a player turns it.
     */
    const clickInView = async (ref: string, option: string) => {
        for (let turn = 0; turn < 8; turn++) {
            const menu = await player.menuFor(ref).catch(() => null);
            if (menu?.menu.some(row => row.option === option)) {
                await player.click(ref, option);
                return;
            }
            await player.camera('left', 20);
            await time.advance(1);
        }
        throw new Error(`${option} is never offered for ${ref}.`);
    };
    /** Walks to a far tile through the client, as a player clicks ahead, so what stands there is on screen. */
    const approach = async (where: { x: number; y: number }) => {
        if (Math.max(Math.abs(at().x - where.x), Math.abs(at().y - where.y)) <= 3) {
            return;
        }
        await player.walkTo(where.x, where.y);
        let last = at();
        for (let tick = 0, still = 0; tick < 30 && still < 2; tick++) {
            await time.advance(1);
            still = at().equals(last) ? still + 1 : 0;
            last = at();
        }
    };
    /** Pulls a maze lever through the client, walking to it first. */
    const pull = async (lever: string, where: { x: number; y: number }): Promise<string[]> => {
        await approach(where);
        await clickInView((await object(`Lever ${lever}`, where)).ref, 'Pull');
        return messagesUntil('You hear a clunk.');
    };
    /** What the client was told over the next ticks, by the tick from the first line that has `line` in it. */
    const beatsFrom = async (line: string, ticks: number): Promise<string[]> => {
        const seen: Observation[] = [];
        for (let tick = 0; tick < ticks; tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        const start = seen.find(each => messages([each]).includes(line))!.tick;
        return seen.flatMap(each => {
            const at = `+${each.tick - start}`;
            switch (each.type) {
                case 'message.PlaySound':
                    return [`${at} sound ${each.soundId} ${each.delay ?? 0}`];
                case 'self.animation':
                    return [`${at} animation ${each.id}`];
                case 'self.moved':
                    return each.tick > start ? [`${at} to ${(each.to as { x: number }).x},${(each.to as { y: number }).y}`] : [];
                default:
                    return [];
            }
        });
    };
    const LEVERS_AT: { [lever: string]: { x: number; y: number } } = {
        A: { x: 3108, y: 9745 },
        B: { x: 3118, y: 9752 },
        C: { x: 3112, y: 9760 },
        D: { x: 3108, y: 9767 },
        E: { x: 3097, y: 9767 },
        F: { x: 3096, y: 9765 },
    };
    /** Goes through a maze door by 2004scape's name for it, walking up to it first, and waits to be on the far side. */
    const through = async (name: string): Promise<void> => {
        const where = DOOR_TILES[name];
        await approach(doorSides({ ...where, level: 0 }, at())[0]);
        const destination = acrossDoor({ ...where, level: 0 }, at());
        await clickInView((await object('Door', where)).ref, 'Open');
        for (let tick = 0; tick < 30 && !at().equals(destination); tick++) {
            await time.advance(1);
        }
        expect([name, at().x, at().y]).toEqual([name, destination.x, destination.y]);
    };
    const DOOR_TILES: { [name: string]: { x: number; y: number; orientation: number } } = {
        '1to2': { x: 3105, y: 9765, orientation: 0 },
        '2to3': { x: 3100, y: 9765, orientation: 0 },
        '4to5': { x: 3105, y: 9760, orientation: 0 },
        '5to6': { x: 3100, y: 9760, orientation: 0 },
        '8to9': { x: 3100, y: 9755, orientation: 0 },
        '2to5': { x: 3102, y: 9763, orientation: 3 },
        '3to6': { x: 3097, y: 9763, orientation: 3 },
        '4to7': { x: 3108, y: 9758, orientation: 3 },
        '5to8': { x: 3102, y: 9758, orientation: 3 },
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: BY_VERONICA, skills: { hitpoints: 60, defence: 50, attack: 50, strength: 50 } });
        ({ player, time } = await scene.begin());
        heard = listen(time);
        // The rubber tube and the oil can lie where 2004scape puts them (data/config/item-spawns/draynor)
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('starts with Veronica, worried about Ernest', async () => {
        expect((await journal()).text).toContain('I can start this quest by speaking to Veronica who is outside Draynor Manor');
        const said = await talkTo('Veronica', ["Aha, sounds like a quest. I'll help."]);
        expect(said).toContain("Can you please help me? I'm in a terrible spot of trouble.");
        expect(said).toContain('Seeing as we were a little lost Ernest decided to go in and ask for directions.');
        expect(said).toContain("Thank you, thank you. I'm very grateful.");
        expect(stage()).toBe(1);
        expect(await talkTo('Veronica')).toContain('No, not yet.');
    }, 120_000);

    it('goes in by the front doors, which slam shut and will not open again from inside', async () => {
        await goTo(OUTSIDE_THE_FRONT_DOORS);
        await player.click((await object('Large door', { x: 3108, y: 3353 })).ref, 'Open');
        // Tick by tick, as OSRS recording 3209 has it: in with bigdoor_open (46); the next tick the slam's message
        // with bigdoor_close (45)
        const ticks: { sounds: number[]; messages: string[]; inside: boolean }[] = [];
        for (let tick = 0; tick < 8 && !ticks.some(each => each.messages.length); tick++) {
            const { observations } = await time.advance(1);
            ticks.push({
                sounds: observations.filter(each => each.type === 'message.PlaySound').map(each => Number(each.soundId)),
                messages: observations.filter(each => each.type === 'message.ReceiveChatboxMessage').map(each => String(each.message)),
                inside: at().y === 3354,
            });
        }
        const opened = ticks.findIndex(each => each.sounds.includes(46));
        expect(opened).toBeGreaterThanOrEqual(0);
        expect(ticks[opened].inside).toBe(true);
        expect(ticks[opened + 1]).toEqual({ sounds: [45], messages: ['The doors slam shut behind you.'], inside: true });
        expect([at().x, at().y]).toEqual([3108, 3354]);
        // Shut again the tick after the slam: from inside they will not open
        await time.advance(1);
        await player.click((await object('Large door', { x: 3109, y: 3353 })).ref, 'Open');
        expect(await messagesOver(4)).toContain("The doors won't open.");
        expect(at().y).toBe(3354);
    }, 120_000);

    const chickenInRoom = async () => (await player.look(10)).entities.some(seen => seen.type === 'npc' && seen.name === 'Chicken');

    it('finds Ernest a chicken, and the professor short of three parts', async () => {
        await goTo(IN_ODDENSTEINS_ROOM);
        const said = await talkTo('Professor Oddenstein', ["I'm looking for a guy called Ernest.", 'Change him back this instant!']);
        expect(said).toContain("Be careful in here, there's lots of dangerous equipment.");
        expect(said).toContain("He's that chicken over there.");
        expect(await chickenInRoom()).toBe(true);
        expect(said).toContain('My machine is broken, and the house gremlins have run off with some vital bits.');
        expect(said).toContain("They've also taken my oil can, which I'm going to need to get this thing started again.");
        expect(stage()).toBe(2);
        expect(await talkTo('Professor Oddenstein')).toContain("I'm afraid I don't have any of them yet!");
        const read = await journal();
        expect(read.text).toContain('I need to bring Dr Oddenstein parts for his machine');
        expect(read.text).toContain('1 Pressure Gauge');
        expect(read.clipped).toEqual([]);
    }, 180_000);

    it('poisons the piranhas in the fountain and takes the pressure gauge', async () => {
        server().giveItem('rs:fish_food');
        server().giveItem('rs:poison');
        await goTo(BY_THE_FOUNTAIN);
        const fountain = (await object('Fountain', { x: 3087, y: 3334 })).ref;
        await player.click(fountain, 'Search');
        let said = await talkThrough(player, time, [], 40);
        expect(said).toContain("... and a lot of piranhas! I can't get the gauge out.");
        expect((await player.look()).chat.map(line => line.text)).toContain('Something in the water bites you.');
        expect(held('rs:pressure_gauge')).toBe(0);

        await useOn('rs:poison', `item:${server().inventory.findIndex(id('rs:fish_food'))}`);
        expect(await messagesOver(2)).toContain('You poison the fish food.');
        expect([held('rs:fish_food'), held('rs:poison'), held('rs:poisoned_fish_food')]).toEqual([0, 0, 1]);

        heard.splice(0);
        await useOn('rs:poisoned_fish_food', fountain);
        const poured = await messagesUntil('... then die and float to the surface.');
        expect(poured).toEqual([
            'You pour the poisoned fish food into the fountain.',
            'The piranhas start eating the food...',
            '... then die and float to the surface.',
        ]);
        // ernest_sprinkle, and fish_swim as they come for it: SLogUIAyXc0 (25 February 2013), 11:37.6 and 11:38.8
        expect(lastHeard(1566, 2601)).toEqual([
            [1566, 0],
            [2601, 2],
        ]);
        // Dead, they take no more plain food
        server().giveItem('rs:fish_food');
        await time.advance(1);
        await useOn('rs:fish_food', fountain);
        expect(await messagesOver(4)).toContain('Nothing interesting happens.');
        expect(server().removeFirstItem('rs:fish_food')).not.toBe(-1);
        server().giveItem('rs:bucket');
        await time.advance(1);
        await useOn('rs:bucket', fountain);
        expect(await talkThrough(player, time, [], 40)).toContain("I don't think I want to use that water any more.");
        expect(server().removeFirstItem('rs:bucket')).not.toBe(-1);
        await time.advance(1);
        await player.click(fountain, 'Search');
        said = await talkThrough(player, time, [], 40);
        expect(said).toContain('... and a lot of dead fish.');
        expect(held('rs:pressure_gauge')).toBe(1);
        await player.click(fountain, 'Search');
        expect(await talkThrough(player, time, [], 40)).toContain("It's full of dead fish!");
        expect(held('rs:pressure_gauge')).toBe(1);
    }, 180_000);

    it('digs the closet key out of the compost heap with a spade', async () => {
        await goTo(BY_THE_COMPOST);
        const heap = (await object('Compost heap', { x: 3084, y: 3360 })).ref;
        await player.click(heap, 'Search');
        expect(await talkThrough(player, time, [], 40)).toContain("I'm not looking through that with my hands!");
        server().giveItem('rs:spade');
        heard.splice(0);
        await player.click(heap, 'Search');
        expect(await messagesUntil('... and find a small key.')).toEqual(['You dig through the compost...', '... and find a small key.']);
        // digspade
        expect(lastHeard(1470)).toEqual([[1470, 0]]);
        expect(held('rs:key')).toBe(1);
    }, 120_000);

    it('unlocks the closet and picks up the rubber tube', async () => {
        await goTo(OUTSIDE_THE_CLOSET);
        await player.click((await object('Door', { x: 3107, y: 3367 })).ref, 'Open');
        expect(await messagesUntil('You go through the door.')).toEqual(['You unlock the door.', 'You go through the door.']);
        await time.advance(2);
        expect(at().x).toBeGreaterThanOrEqual(3108);
        await take('Rubber tube', RUBBER_TUBE_AT);
        expect(held('rs:rubber_tube')).toBe(1);
        // Locked from inside too, and the key lets the player out
        await clickInView((await object('Door', { x: 3107, y: 3367 })).ref, 'Open');
        expect(await messagesUntil('You go through the door.')).toEqual(['You unlock the door.', 'You go through the door.']);
        await time.advance(2);
        expect(at().x).toBeLessThanOrEqual(3107);
    }, 120_000);

    it('finds the secret door behind the library’s bookcases and climbs down to the maze', async () => {
        await goTo(IN_THE_LIBRARY);
        await player.click((await object('Bookcase', { x: 3097, y: 3359 })).ref, 'Search');
        expect(await messagesUntil("You've found a secret door!")).toContain("You've found a secret door!");
        await time.advance(2);
        expect([at().x, at().y]).toEqual([3096, 3359]);
        await player.click((await object('Ladder', { x: 3092, y: 3362 })).ref, 'Climb-down');
        for (let tick = 0; tick < 20 && at().y < 9000; tick++) {
            await time.advance(1);
        }
        expect([at().x, at().y, at().level]).toEqual([3117, 9753, 0]);
        expect([await levers(), await doors()]).toEqual([0, 0]);
        // Every door shut, with nothing to click: 4to7 out of the ladder's room among them
        expect((await object('Door', { x: 3108, y: 9758 })).options).toEqual([]);
    }, 120_000);

    it('works the levers and doors of the first half of the maze, as the OSRS wiki’s walkthrough goes', async () => {
        // The recorded lever animations are in this cache
        expect([(await player.animation(2140)).exists, (await player.animation(2139)).exists]).toEqual([true, true]);
        await approach(LEVERS_AT.B);
        await clickInView((await object('Lever B', LEVERS_AT.B)).ref, 'Pull');
        // All in one tick, the clunk five client cycles after the lever (OSRS recording 3209)
        const pulled = await beatsFrom('You pull lever B down.', 6);
        expect(pulled).toEqual(expect.arrayContaining(['+0 animation 2140', '+0 sound 2400 0', '+0 sound 1565 5']));
        await pull('A', LEVERS_AT.A);
        // A and B down open 4to7 alone: door 144, bit 7 (a config of exactly 128, which the client once read as -128)
        expect([await levers(), await doors()]).toEqual([0b110, 1 << 7]);
        heard.splice(0);
        await through('4to7');
        // iron_door_open, as every door of the maze on that film
        expect(lastHeard(71, 62)).toEqual([[71, 0]]);
        await pull('D', LEVERS_AT.D);
        await through('4to5');
        await through('5to8');
        await pull('B', LEVERS_AT.B);
        expect(await pull('A', LEVERS_AT.A)).toEqual(['You pull lever A up.', 'You hear a clunk.']);
        await through('5to8');
        await through('5to6');
        await through('3to6');
        await pull('E', LEVERS_AT.E);
        await pull('F', LEVERS_AT.F);
        // D, E and F down (bits 4-6): 1to2, 2to3, 5to6 and 5to8 open
        expect([await levers(), await doors()]).toEqual([0b1110000, 0b100001011]);
    }, 400_000);

    it('keeps the levers and the doors they open over a relog', async () => {
        const before = at();
        await scene.relog(time);
        await time.advance(2);
        expect([at().x, at().y]).toEqual([before.x, before.y]);
        expect([await levers(), await doors()]).toEqual([0b1110000, 0b100001011]);
        heard.splice(0);
        await player.click((await object('Lever F', LEVERS_AT.F)).ref, 'Inspect');
        expect(await messagesOver(4)).toContain('The lever is down.');
        expect(lastHeard(2400, 1565)).toEqual([[2400, 0]]);
    }, 120_000);

    it('reaches the oil can through the rest of the maze', async () => {
        await through('2to3');
        await through('1to2');
        await pull('C', LEVERS_AT.C);
        await through('1to2');
        await through('2to3');
        await pull('E', LEVERS_AT.E);
        await through('2to3');
        await through('2to5');
        await through('5to8');
        await through('8to9');
        await take('Oil can', { x: OIL_CAN_AT.x, y: OIL_CAN_AT.y });
        expect(held('rs:oil_can')).toBe(1);
    }, 400_000);

    it('lists every part as found in the journal', async () => {
        const read = await journal();
        expect(read.text).toContain('1 Oil Can');
        expect(read.clipped).toEqual([]);
    }, 120_000);

    it('climbs out, which puts the levers back, and leaves the passage by its lever', async () => {
        await through('8to9');
        await approach({ x: 3116, y: 9754 });
        await clickInView((await object('Ladder', { x: 3117, y: 9754 })).ref, 'Climb-up');
        for (let tick = 0; tick < 20 && at().y > 9000; tick++) {
            await time.advance(1);
        }
        expect([at().x, at().y]).toEqual([3092, 3361]);
        expect([await levers(), await doors()]).toEqual([0, 0]);
        await player.click((await object('Lever', { x: 3096, y: 3357 })).ref, 'Pull');
        // The pull, a step north two ticks on, and through the bookcases two after that (OSRS recording 3209)
        const wayOut = await beatsFrom('The lever opens the secret door!', 14);
        expect(wayOut).toEqual(
            expect.arrayContaining(['+0 animation 834', '+0 sound 2400 0', '+2 to 3096,3358', '+4 to 3098,3358', '+4 sound 42 0']),
        );
        expect([at().x, at().y]).toEqual([3098, 3358]);
    }, 120_000);

    it('goes out by the back door, the only way out of the manor, and tells Veronica that Ernest is a chicken', async () => {
        const doors: Opened[] = [];
        for (const landmark of THROUGH_THE_MANOR) {
            doors.push(...(await walkOnFoot(player, time, landmark, 1)));
        }
        doors.push(...(await walkOnFoot(player, time, OUTSIDE_THE_BACK_DOOR)));
        expect(doors).toContainEqual({ name: 'Door', at: BACK_DOOR_AT });
        for (const landmark of ROUND_TO_VERONICA) {
            await walkOnFoot(player, time, landmark, 1);
        }
        const said = await talkTo('Veronica');
        expect(said).toContain("Yes, he's a chicken.");
        expect(said).toContain('Eeeeeek!');
    }, 120_000);

    it('hands the parts to Oddenstein, whose machine turns Ernest back, and completes the quest', async () => {
        await goTo(IN_ODDENSTEINS_ROOM);
        const coins = held('rs:coins');
        const chatTicks: [string, number][] = [];
        const send = server().sendMessage;
        server().sendMessage = function (this: Player, ...args: Parameters<Player['sendMessage']>) {
            chatTicks.push([String(args[0]), scene.world.currentTick]);
            return send.apply(this, args);
        } as Player['sendMessage'];
        await player.click((await npcInReach('Professor Oddenstein', 'Talk-to')).ref, 'Talk-to');
        const played = jest.spyOn(server(), 'playSound');
        const asked = await talkThrough(player, time, [], 60);
        // In the open world: the player's own view, tabs and place
        expect(server().lock.has('cutscene')).toBe(false);
        expect([held('rs:pressure_gauge'), held('rs:rubber_tube'), held('rs:oil_can')]).toEqual([1, 1, 1]);
        let said = asked;
        for (let tries = 0; tries < 4 && !said.includes('Of course'); tries++) {
            said += ` ${await talkThrough(player, time, [], 30)}`;
        }
        await time.advance(3);
        server().sendMessage = send;
        // The machine's rumble, the stun and the change
        expect(played.mock.calls.map(([sound]) => sound).filter(sound => [1790, 187, 1564].includes(Number(sound)))).toEqual([
            1790, 187, 1564,
        ]);
        const since = (line: string) => chatTicks.find(([text]) => text === line)![1] - chatTicks[0][1];
        expect([since('Oddenstein starts up the machine.'), since('The machine hums and shakes.')]).toEqual([2, 4]);
        // The coins are told of alone, and the scroll comes after (tP_L0NX8G7E and eKa4xwh0sr8)
        expect(since('Congratulations! Quest complete!') - since('Ernest hands you 300 coins.')).toBe(2);
        expect((await player.look(10)).entities.some(seen => seen.type === 'npc' && seen.name === 'Ernest')).toBe(true);
        expect(said).toContain('I have everything!');
        expect(said).toContain("Give 'em here then.");
        expect(said).toContain('Thank you sir. It was dreadfully irritating being a chicken. How can I ever thank you?');
        expect(said).toContain('Of course, of course.');
        const chat = (await player.look()).chat.map(line => line.text);
        expect(chat).toEqual(
            expect.arrayContaining([
                'You give a rubber tube, a pressure gauge,',
                'and a can of oil to the professor.',
                'Oddenstein starts up the machine.',
                'The machine hums and shakes.',
                'Ernest hands you 300 coins.',
            ]),
        );
        // The room's chicken, multi-NPC 3290 on varp 32, is gone for good
        expect(await chickenInRoom()).toBe(false);
        expect(server().getQuest(QUEST)).toMatchObject({ progress: 'complete', complete: true });
        expect([held('rs:pressure_gauge'), held('rs:rubber_tube'), held('rs:oil_can')]).toEqual([0, 0, 0]);
        expect(held('rs:coins') - coins).toBe(300);
        expect(server().getQuestPoints()).toBe(4);
        const read = await journal();
        expect(read.text).toContain('We turned Ernest back to normal and he rewarded me');
        expect(read.text).toContain('QUEST COMPLETE!');
    }, 240_000);

    it('keeps the chicken away over a relog', async () => {
        await scene.relog(time);
        await time.advance(3);
        expect(await chickenInRoom()).toBe(false);
    }, 120_000);

    it('has no key in the heap for one who has done the quest', async () => {
        while (server().removeFirstItem('rs:key') !== -1);
        if (held('rs:spade') === 0) {
            server().giveItem('rs:spade');
        }
        const before = server().position.copy();
        await goTo(BY_THE_COMPOST);
        await player.click((await object('Compost heap', { x: 3084, y: 3360 })).ref, 'Search');
        expect(await messagesUntil('... but you find nothing of interest.')).toEqual([
            'You dig through the compost...',
            '... but you find nothing of interest.',
        ]);
        expect(held('rs:key')).toBe(0);
        await goTo(before);
    }, 120_000);

    it('has the professor’s and Veronica’s lines for after', async () => {
        expect(await talkTo('Professor Oddenstein', ['What does the portal machine do?'])).toContain("It's a teleport machine.");
        expect(await talkTo('Professor Oddenstein', ['Is this your house?'])).toContain(
            'It belongs to the count who lives in the basement.',
        );
        await goTo(BY_VERONICA);
        expect(await talkTo('Veronica')).toContain("Oh he went off to talk to some green warty guy. I'm sure he'll be back soon.");
    }, 120_000);
});

import { findItem } from '@engine/config/config-handler';
import { tabIndex } from '@engine/interface/interface-state';
import { MinimapState } from '@engine/net/outbound-packet-handler';
import { getVarbitMorphIndex } from '@engine/util/varbits';
import { Position } from '@engine/world/position';
import { filestore } from '@server/game/game-server';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { leadsTo } from './util/leads-to';

/** The fade's last cover, solid black. */
const FULL_BLACK = 317;
/** What the fade is played in (fade.ts). */
const FADE = 120;

/**
 * Black Knights' Fortress, as the 7 August 2006 rework has it, played through the client: Sir Amik turning away a
 * player of 11 quest points and giving the quest and the dossier at 12, the dossier read and exploding and given again,
 * the guard at the entrance with and without the uniform, the secret wall and the ladders up and down to the knights'
 * hall, the knights setting on the player at its door, the grill (the player bending to listen) and the witch's plan,
 * the report to Sir Amik, a relog, the meeting the guard warns of, the ladder up to the second secret wall, the hole
 * refusing other things, the wrong cabbage and the right one in the cutscene (its animations, spot animations,
 * sounds, the Ruined Potion jingle and the cauldron changing), the grill after it, the way out down into the meeting,
 * and Sir Amik's 2500 coins with the Broken cauldron on the scroll.
 */
describe("Black Knights' Fortress", () => {
    const SEED = 119;
    const QUEST = 'rs:black_knights_fortress';
    /** The cauldron under the hole shows as sabotaged by this varbit (bkf_cauldron_multi 17163). */
    const CAULDRON_VARBIT = 2494;
    const INVENTORY_TAB = 3;
    /** Sir Amik's room upstairs in Falador's castle. */
    const BY_AMIK = { x: 2958, y: 3337, level: 2 };
    /** South of the guards' entrance, outside the fortress. */
    /** How many tiles about the player are looked over for a way to somebody. */
    const ON_THIS_SIDE = 1500;
    const OUTSIDE_ENTRANCE = { x: 3016, y: 3511, level: 0 };
    /** West of the entrance's own tile: from here the door is stepped to first, and is heard two ticks before it opens. */
    const BESIDE_ENTRANCE = { x: 3015, y: 3514, level: 0 };
    /** In the guards' hall, west of the door to the knights' meeting. */
    const BEFORE_THE_LARGE_DOORS = { x: 3005, y: 3516, level: 0 };
    const BY_MEETING_DOOR = { x: 3018, y: 3515, level: 0 };
    /** Quests worth 11 quest points; Sheep Shearer's one more makes 12. */
    const ELEVEN_POINTS = {
        'rs:vampire_slayer': 'complete',
        'rs:prince_ali_rescue': 'complete',
        'rs:ernest_the_chicken': 'complete',
        'rs:dorics_quest': 'complete',
    } as const;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    /** Where the player stood to listen at the grill. */
    let listenedFrom: { x: number; y: number; level: number };

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const quest = () => server().getQuest(QUEST);
    const stage = () => quest().progress;
    const held = (key: string) => server().inventory.amount(id(key));
    const at = () => `${server().position.x},${server().position.y},${server().position.level}`;
    /** What the client holds for the cauldron's varbit. */
    const cauldron = async (): Promise<number> => {
        const varp = filestore.configStore.varbitStore.getVarbit(CAULDRON_VARBIT)!.index;
        return getVarbitMorphIndex(CAULDRON_VARBIT, { [varp]: (await player.varp(varp)).value });
    };
    /** Every observation, by tick, of the ticks `play` advanced. */
    const observing = async <T>(play: () => Promise<T>): Promise<{ result: T; seen: Observation[] }> => {
        const seen: Observation[] = [];
        const advance = time.advance.bind(time);
        time.advance = async (ticks?: number) => {
            const advanced = await advance(ticks);
            seen.push(...advanced.observations);
            return advanced;
        };
        try {
            return { result: await play(), seen };
        } finally {
            time.advance = advance;
        }
    };
    const ofType = (seen: Observation[], type: string, field = 'id') =>
        seen
            .filter(observation => observation.type === type)
            .map(observation => ({ tick: observation.tick, id: Number(observation[field]) }));
    const said = (observations: Observation[]) => ({
        messages: observations
            .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
            .map(observation => String(observation.message)),
        shouts: observations
            .filter(observation => observation.type === 'npc.chat')
            .map(observation => String((observation as { text?: unknown }).text)),
    });
    /** What the chatbox and the NPCs around said over some ticks. */
    const over = async (ticks: number) => {
        const heard = { messages: [] as string[], shouts: [] as string[] };
        for (let tick = 0; tick < ticks; tick++) {
            const { messages, shouts } = said((await time.advance(1)).observations);
            heard.messages.push(...messages);
            heard.shouts.push(...shouts);
        }
        return heard;
    };
    /**
     * What the chatbox and the NPCs around said while `play` ran, every tick it advanced heard (a conversation's
     * ticks too).
     */
    const hearing = async <T>(play: () => Promise<T>): Promise<{ result: T; messages: string[]; shouts: string[] }> => {
        const heard = { messages: [] as string[], shouts: [] as string[] };
        const advance = time.advance.bind(time);
        time.advance = async (ticks?: number) => {
            const advanced = await advance(ticks);
            const { messages, shouts } = said(advanced.observations);
            heard.messages.push(...messages);
            heard.shouts.push(...shouts);
            return advanced;
        };
        try {
            return { result: await play(), ...heard };
        } finally {
            time.advance = advance;
        }
    };
    const goTo = async (to: { x: number; y: number; level: number }) => {
        server().teleport(new Position(to.x, to.y, to.level));
        await time.advance(3);
    };
    /**
     * An NPC in view, in the mouse's reach and on this side of the walls, the nearest of its name: they wander, so the player waits for one
     * to come. Six guards share a name, and some of them are behind the door.
     */
    const npcInReach = async (name: string, option: string) => {
        for (let tries = 0; ; tries++) {
            const { x, y, level } = server().position;
            const away = ({ at }: { at: { x: number; y: number } }) => Math.hypot(at.x - x, at.y - y);
            const here = (await player.look(10)).entities
                .filter(seen => seen.type === 'npc' && seen.name === name)
                .filter(({ at }) => leadsTo(server().instance, [x, y], [at.x, at.y], level, ON_THIS_SIDE))
                .sort((a, b) => away(a) - away(b));
            let shown = false;
            for (const npc of here) {
                const menu = await player.menuFor(npc.ref).catch(() => null);
                const row = menu?.menu.find(each => each.option.startsWith(option));
                if (row) {
                    return { npc, row };
                }
                shown ||= !!menu;
            }
            if (tries === 20) {
                throw new Error(`${name} never came within the player's reach for ${option}.`);
            }
            if (here.length && !shown) {
                await player.camera('left', 20);
            }
            await time.advance(2);
        }
    };
    const talkTo = async (name: string, choices: string[] = []): Promise<string> => {
        const { npc } = await npcInReach(name, 'Talk-to');
        await player.click(npc.ref, 'Talk-to');
        const lines = await talkThrough(player, time, choices, 300);
        await time.advance(1);
        return lines;
    };
    /** The loc at a tile, as the client sees it. */
    const loc = async (name: string, tile: { x: number; y: number }) => {
        const found = (await player.look(15)).entities.find(
            seen => seen.type === 'object' && seen.name === name && seen.at.x === tile.x && seen.at.y === tile.y,
        );
        if (!found) {
            throw new Error(`No ${name} at ${tile.x},${tile.y} in view from ${at()}.`);
        }
        return found.ref;
    };
    /** Clicks an option on a loc and waits for the player to get there and use it. */
    const operate = async (name: string, tile: { x: number; y: number }, option: string, ticks = 8) => {
        await clickInView(player, time, await loc(name, tile), option);
        return over(ticks);
    };
    /** Clicks an option on a loc that opens a conversation, and plays it through. */
    const operateTalking = async (name: string, tile: { x: number; y: number }, option: string, choices: string[] = []) => {
        await clickInView(player, time, await loc(name, tile), option);
        const lines = await talkThrough(player, time, choices, 300);
        await time.advance(1);
        return lines;
    };
    const wear = async (key: string) => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${server().inventory.findIndex(id(key))}`, 'Wear');
        await time.advance(2);
    };
    /** An inventory item's option, clicked as a player clicks it. */
    const itemOption = async (key: string, option: string) => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${server().inventory.findIndex(id(key))}`, option);
    };
    /** An inventory item used on a loc, as a player picks Use and then the loc. */
    const useOn = async (key: string, name: string, tile: { x: number; y: number }) => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${server().inventory.findIndex(id(key))}`, 'Use');
        await time.advance(1);
        const ref = await loc(name, tile);
        const row = (await player.menuFor(ref)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(ref, row.option);
    };
    const journal = async (): Promise<{ text: string; clipped: string[] }> => {
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        const read = await readJournal(player, time, "Black Knights' Fortress");
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        return read;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: BY_AMIK,
            // The fortress's Black Knights set on the player; this one shrugs them off and does not stop to fight back
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 },
            settings: { autoRetaliateEnabled: false },
            quests: ELEVEN_POINTS,
            inventory: [
                id('rs:bronze_med_helm'),
                id('rs:iron_chainbody'),
                id('rs:cabbage'),
                id('rs:cabbage:1967'),
                { itemId: id('rs:coins'), amount: 100 },
            ],
        });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is turned down by Sir Amik with 11 quest points, the journal asking for 12', async () => {
        expect(server().getQuestPoints()).toBe(11);
        expect((await journal()).text).toContain('I need a total of at least');
        const { result: lines, messages } = await hearing(() => talkTo('Sir Amik Varze', ['I seek a quest!']));
        expect(lines).toContain('I am the leader of the White Knights of Falador.');
        expect(lines).toContain("I couldn't possibly let an unexperienced quester like yourself go.");
        expect(messages).toContain('You need at least 12 quest points before you may attempt this quest.');
        expect(stage()).toBe(0);
    }, 180_000);

    it('is given the quest and the dossier at 12 quest points, even by a coward', async () => {
        const sheep = server().getQuest('rs:sheep_shearer');
        sheep.progress = 'complete';
        sheep.complete = true;
        expect(server().getQuestPoints()).toBe(12);
        const read = await journal();
        expect(read.text).toContain('I have a total of at least 12 Quest Points');
        expect(read.clipped).toEqual([]);

        const lines = await talkTo('Sir Amik Varze', [
            'I seek a quest!',
            'I go and cower in a corner at the first sign of danger!',
            "Oh. I suppose I'll give it a go then.",
            "Ok, I'll do my best.",
        ]);
        expect(lines).toContain('I... suppose spy work DOES involve a little hiding in corners.');
        expect(lines).toContain('that is the domain of the Temple Knights.');
        expect(lines).toContain('That information is classified. I am forbidden to share it with outsiders.');
        expect(lines).toContain('Your mission, should you decide to accept it, is to infiltrate their fortress');
        expect(lines).toContain("Here's the dossier for the case, I've already given you the details.");
        expect(stage()).toBe(1);
        expect(held('rs:dossier')).toBe(1);
        const started = await journal();
        expect(started.text).toContain('which is located on');
        // Not before a guard has turned the player away
        expect(started.text).not.toContain('disguise');
        const again = await talkTo('Sir Amik Varze');
        expect(again).toContain("I haven't managed to find what the secret weapon is yet...");
        expect(again).toContain("Well, keep at it! Falador's future is at stake!");
        expect(again).toContain("Don't forget to read that dossier of information I gave you.");
    }, 180_000);

    it('reads the dossier, which explodes, and is given another', async () => {
        const { result: boxed, seen } = await observing(async () => {
            await itemOption('rs:dossier', 'Read');
            await time.advance(3);
            const box = await player.interfaces();
            await time.advance(10);
            return [...(box.widgets.dialogue ?? []), ...(box.widgets.chatbox ?? [])].map(widget => widget.text ?? '').join(' ');
        });
        expect(boxed).toContain('Infiltrate fortress... sabotage secret weapon... self destruct in 3...2...ARG!');
        const shown = seen.filter(o => o.type === 'self.animation' || o.type === 'self.graphic').filter(o => Number(o.id) !== -1);
        const reading = shown.find(o => o.type === 'self.animation' && o.id === 4549)!;
        const explosion = shown.find(o => o.type === 'self.graphic' && o.id === 770)!;
        const burnt = shown.find(o => o.type === 'self.animation' && o.id === 4551)!;
        expect([reading, explosion, burnt].every(Boolean)).toBe(true);
        // BWtNP4NQMhs (17 July 2007), 3:16.8 to 3:21.65; nothing to click in the box, which goes by itself
        expect([explosion.tick - reading.tick, burnt.tick - reading.tick]).toEqual([8, 8]);
        // BK_explosion with it: RVpmQL_ZljY (12 March 2013), 1:14.57 and 1:31.98
        expect(ofType(seen, 'message.PlaySound', 'soundId')).toContainEqual({ tick: explosion.tick, id: 1418 });
        expect(boxed).not.toContain('Click here to continue');
        expect(server().interfaceState.chatboxWidget).toBeFalsy();
        expect(held('rs:dossier')).toBe(0);
        const lines = await talkTo('Sir Amik Varze');
        expect(lines).toContain("Here's the dossier on the case.");
        expect(held('rs:dossier')).toBe(1);
    }, 180_000);

    it('is kept out by the guard without the uniform', async () => {
        await goTo(OUTSIDE_ENTRANCE);
        const talked = await talkTo('Fortress Guard', ['Oh pleeeaaase let me in!']);
        expect(talked).toContain('Get lost. This is private property.');
        expect(talked).toContain("Well, this is the guards' entrance. I might be new here but I can tell you're not a guard.");
        expect(talked).toContain("Go away. You're getting annoying.");
        const lines = await operateTalking('Sturdy door', { x: 3016, y: 3514 }, 'Open', [
            'Yes, but I work here!',
            'So what is this uniform?',
        ]);
        expect(lines).toContain("Hey! You can't come in here! This is a high security military installation!");
        expect(lines).toContain("It's an iron chainbody and a medium bronze helm.");
        expect(lines).toContain('What was that you muttered?');
        expect(server().position.y).toBeLessThan(3515);
        expect((await journal()).text).toContain('I need to disguise myself to gain entry to the');

        await goTo(BEFORE_THE_LARGE_DOORS);
        for (const y of [3515, 3516]) {
            expect((await operate('Large door', { x: 3007, y }, 'Open')).messages).toContain("You can't open this door.");
        }
        expect(server().position.x).toBeLessThanOrEqual(3007);
    }, 180_000);

    it('walks in dressed as a guard, and pushes the secret wall', async () => {
        await goTo(OUTSIDE_ENTRANCE);
        await wear('rs:bronze_med_helm');
        await wear('rs:iron_chainbody');
        // In and out again: nobody asks a guard who leaves
        await operate('Sturdy door', { x: 3016, y: 3514 }, 'Open');
        expect(at()).toBe('3016,3515,0');
        await operate('Sturdy door', { x: 3016, y: 3514 }, 'Open');
        expect(at()).toBe('3016,3514,0');
        expect(await talkTo('Fortress Guard')).toContain('Hey! Get back on duty!');
        await goTo(BESIDE_ENTRANCE);
        // The door and the wall as OSRS recorded them (1698): their open leaves for two ticks, and their own sounds
        const { seen } = await observing(async () => {
            await operate('Sturdy door', { x: 3016, y: 3514 }, 'Open');
            expect(at()).toBe('3016,3515,0');
            const { messages } = await operate('Wall', { x: 3016, y: 3517 }, 'Push');
            expect(messages).toContain('You push against the wall. You find a secret passage.');
        });
        const sounds = ofType(seen, 'message.PlaySound', 'soundId');
        const shown = ofType(seen, 'message.CreateObject');
        const tickOf = (all: { tick: number; id: number }[], wanted: number) => all.find(each => each.id === wanted)!.tick;
        expect(tickOf(shown, 2340) - tickOf(sounds, 46)).toBe(2);
        expect(shown.filter(each => each.id === 2337).pop()!.tick - tickOf(shown, 2340)).toBe(2);
        expect(tickOf(shown, 17142)).toBe(tickOf(sounds, 2410));
        expect(shown.filter(each => each.id === 2341).pop()!.tick - tickOf(shown, 17142)).toBe(2);
        expect(at()).toBe('3016,3517,0');
    }, 180_000);

    it('climbs through the fortress to the knights’ hall, whose knights set on the player at its door', async () => {
        await operate('Ladder', { x: 3015, y: 3519 }, 'Climb-up');
        expect(server().position.level).toBe(1);
        await operate('Ladder', { x: 3016, y: 3519 }, 'Climb-up');
        expect(server().position.level).toBe(2);
        await operate('Ladder', { x: 3017, y: 3516 }, 'Climb-down');
        expect(at()).toMatch(/,1$/);
        await operate('Door', { x: 3019, y: 3515 }, 'Open');
        await operate('Ladder', { x: 3023, y: 3513 }, 'Climb-up');
        expect(server().position.level).toBe(2);
        await operate('Ladder', { x: 3025, y: 3513 }, 'Climb-down');
        expect(at()).toBe('3025,3514,1');
        const { result, seen } = await observing(() => operate('Sturdy door', { x: 3025, y: 3511 }, 'Open'));
        expect(at()).toBe('3025,3511,1');
        expect(result.shouts).toContain('Die, intruder!');
        // bigdoor_open here too: OSRS recording 469, t5949
        expect(ofType(seen, 'message.PlaySound', 'soundId').map(shown => shown.id)).toContain(46);
    }, 240_000);

    it('bends to listen at the grill and overhears the witch’s plan', async () => {
        await operate('Ladder', { x: 3021, y: 3510 }, 'Climb-down');
        expect(server().position.level).toBe(0);
        const { result: lines, seen } = await observing(() => operateTalking('Grill', { x: 3026, y: 3507 }, 'Listen-at'));
        listenedFrom = { x: server().position.x, y: server().position.y, level: server().position.level };
        // And stands up again when the last line is heard
        expect(ofType(seen, 'self.animation').map(shown => shown.id)).toContain(4197);
        const bending = ofType(seen, 'self.animation').find(shown => shown.id === 4195)!;
        const bent = ofType(seen, 'self.animation').find(shown => shown.id === 4552)!;
        expect([bending, bent].every(Boolean)).toBe(true);
        expect(bent.tick - bending.tick).toBe(2);
        // Up again once he has heard it all (1Z7QAs_ydIY, 1 August 2007, 4:55)
        expect(ofType(seen, 'self.animation').some(shown => shown.id === 4197 && shown.tick > bent.tick)).toBe(true);
        expect(lines).toContain("So... how's the secret weapon coming along?");
        expect(lines).toContain("It's taken me FIVE YEARS, but it's almost ready.");
        expect(lines).toContain('grown by my cousin Helda who lives in Draynor Manor.');
        expect(lines).toContain('THAT would ENTIRELY wreck the potion!');
        expect(lines).toContain('Yeth, Mithtreth.');
        expect(stage()).toBe(2);
        expect((await operate('Grill', { x: 3026, y: 3507 }, 'Listen-at', 3)).messages).toContain("I can't hear much right now.");
    }, 180_000);

    it('tells Sir Amik what the secret weapon is', async () => {
        const back = at();
        await goTo(BY_AMIK);
        const lines = await talkTo('Sir Amik Varze');
        const [x, y, level] = back.split(',').map(Number);
        await goTo({ x, y, level });
        expect(lines).toContain('A potion of invincibility? That is grave news indeed.');
        expect(lines).toContain("I can't buy stuff with personal gratitude though...");
        expect(lines).toContain("Ok! I'll get on to sabotaging that potion.");
    }, 180_000);

    it('keeps the stage over a relog, with the journal for it', async () => {
        await scene.relog(time);
        await time.advance(2);
        expect(stage()).toBe(2);
        const read = await journal();
        expect(read.text).toContain('I sneaked inside disguised as a Guard.');
        expect(read.text).toContain('destroyed with a normal');
        expect(read.clipped).toEqual([]);
    }, 120_000);

    it('is warned off the knights’ meeting, goes in anyway, and climbs to the second secret wall', async () => {
        await goTo(BY_MEETING_DOOR);
        await clickInView(player, time, await loc('Door', { x: 3020, y: 3515 }), 'Open');
        const putThere = jest.spyOn(server(), 'teleport');
        const { result: lines, shouts } = await hearing(() => talkThrough(player, time, ["I don't care. I'm going in anyway."], 120));
        expect(at()).toBe('3020,3515,0');
        // They walk in, though the last box was answered between two ticks
        expect(putThere).not.toHaveBeenCalled();
        putThere.mockRestore();

        await operate('Ladder', { x: 3022, y: 3518 }, 'Climb-up');
        expect(server().position.level).toBe(1);
        // Along the passage from the ladder to the wall's far end
        await operate('Wall', { x: 3030, y: 3510 }, 'Push', 20);
        expect(at()).toBe('3030,3509,1');
        expect(lines).toContain("I wouldn't go in there if I were you.");
        expect(lines).toContain("They said they'd kill anyone who went in there!");
        expect(shouts).toContain('Die, intruder!');
    }, 180_000);

    it('sees no reason to put anything else down the hole, and will not drop the Draynor Manor cabbage', async () => {
        await useOn('rs:coins', 'Hole', { x: 3031, y: 3507 });
        expect(await talkThrough(player, time, [], 40)).toContain('Why exactly would I want to do that?');
        await useOn('rs:cabbage:1967', 'Hole', { x: 3031, y: 3507 });
        const wrong = await talkThrough(player, time, [], 40);
        expect(wrong).toContain('This is the wrong sort of cabbage!');
        expect(wrong).toContain("I'm not supposed to be HELPING the witch you know...");
        expect([held('rs:cabbage:1967'), stage()]).toEqual([1, 2]);
    }, 180_000);

    it('throws an ordinary cabbage down the hole and watches the potion ruined', async () => {
        expect(await cauldron()).toBe(0);
        const minimap = jest.spyOn(server().outgoingPackets, 'setMinimapState');
        const tabs = jest.spyOn(server().outgoingPackets, 'sendTabWidget');
        const covers: { tick: number; widget: number }[] = [];
        const coverScreen = server().interfaceState.coverScreen.bind(server().interfaceState);
        jest.spyOn(server().interfaceState, 'coverScreen').mockImplementation((widget, fill) => {
            covers.push({ tick: scene.world.currentTick, widget });
            return coverScreen(widget, fill);
        });
        const { result: lines, seen } = await observing(async () => {
            await useOn('rs:cabbage', 'Hole', { x: 3031, y: 3507 });
            let heard = '';
            for (let tries = 0; tries < 8 && !heard.includes('Looks like my work here is done.'); tries++) {
                heard += ` ${await talkThrough(player, time, [], 30)}`;
            }
            return heard;
        });
        // Black between the throw and the scene, and again at the end; the minimap black and the tabs gone from the throw
        // to the end, not back for a moment in between: three videos of 2007
        const course = covers.map(({ tick, widget }) => [tick - covers[0].tick, widget]);
        // The scene is there two ticks into the dark, which runs on over it; the light comes back eight ticks after it began to go
        // (RVpmQL_ZljY, 12 March 2013, 7:13.6 to 7:18.6), and at the end as soon as the hole is there again (7:40.4)
        expect(course.slice(0, 3)).toEqual([
            [0, FADE],
            [3, FULL_BLACK],
            [8, FADE],
        ]);
        expect(course.slice(3).map(([tick, widget]) => [tick - course[3][0], widget])).toEqual([
            [0, FADE],
            [2, FADE],
        ]);
        expect(minimap.mock.calls.map(([state]) => state)).toEqual([MinimapState.BLACK, MinimapState.BLACK, MinimapState.NORMAL]);
        const tabsBack = tabs.mock.calls.findIndex(([, widget]) => widget !== null);
        expect(tabsBack).toBe(2 * Object.values(tabIndex).length);
        jest.restoreAllMocks();
        // As OSRS recorded it (via OpenRune): the throw, the cabbage flying to the hole, then down into the cauldron
        expect(ofType(seen, 'self.animation').map(shown => shown.id)).toContain(4553);
        expect(ofType(seen, 'self.graphic').map(shown => shown.id)).toContain(771);
        expect(ofType(seen, 'message.CreateProjectile', 'gfxId').map(shown => shown.id)).toEqual([772, 772]);
        expect(ofType(seen, 'message.CreateStationaryGFX').map(shown => shown.id)).toEqual([773]);
        // The films' sounds of 2013, in order: BK_throw_cabbage, BK_cabbage_hit, BK_cabbage_land, BK_cauldron_bubbles
        const sounds = ofType(seen, 'message.PlaySound', 'soundId').map(shown => shown.id);
        expect(sounds.filter(sound => [1420, 1414, 1416, 333, 1415, 1419, 1418].includes(sound))).toEqual([1420, 1414, 1416, 1415]);
        // The Ruined Potion jingle (5), as the scene below is there, eight ticks after the throw; its camera two later, the witch's words sixteen
        const jingle = ofType(seen, 'message.PlayQuickSong', 'songId');
        expect(jingle.map(shown => shown.id)).toEqual([5]);
        // The area's music stops under it: the song "silence" (147), as recorded
        expect(ofType(seen, 'message.PlaySong', 'songId')).toContainEqual({ tick: jingle[0].tick, id: 147 });
        const since = (tick: number | undefined) => (tick === undefined ? undefined : tick - jingle[0].tick);
        expect(since(ofType(seen, 'self.animation').find(shown => shown.id === 4553)?.tick)).toBe(-8);
        expect(since(seen.find(o => o.type.startsWith('message.Cutscene') && o.tick >= jingle[0].tick)?.tick)).toBe(2);
        expect(since(seen.find(o => o.type === 'message.ShowChatboxWidget' && o.tick >= jingle[0].tick)?.tick)).toBe(16);
        // The witch cries and the captain panics
        const npcAnims = seen.filter(o => o.type === 'npc.animation').map(o => Number(o.animation));
        expect(npcAnims).toEqual(expect.arrayContaining([860, 2105]));
        expect(lines).toContain('Where has Greldo got to with that magic cabbage!');
        expect(lines).toContain("What's that noise?");
        expect(lines).toContain('Hopefully Greldo with the cabbage... yes, look here it co....NOOOOOoooo!');
        expect(lines).toContain('My potion!');
        expect(lines).toContain("Oh boy, this doesn't look good!");
        expect(lines).toContain('Meow!');
        expect(lines).toContain('Looks like my work here is done. Seems like that');
        expect([held('rs:cabbage'), stage()]).toEqual([0, 3]);
        expect(await cauldron()).toBe(1);
        expect((await journal()).text).toContain("Now that I have sabotaged the witch's potion, I can claim my");
    }, 240_000);

    it('leaves through the wall and down the ladder into the meeting, where the knights set on the player', async () => {
        await operate('Wall', { x: 3030, y: 3510 }, 'Push');
        expect(at()).toBe('3030,3510,1');
        // Back along the passage to the ladder
        const { shouts } = await operate('Ladder', { x: 3022, y: 3518 }, 'Climb-down', 24);
        expect(at()).toMatch(/^30\d\d,35\d\d,0$/);
        expect(shouts).toContain('Die, intruder!');
    }, 180_000);

    it('hears the witch’s fury at the grill', async () => {
        await goTo(listenedFrom);
        const lines = await operateTalking('Grill', { x: 3026, y: 3507 }, 'Listen-at');
        expect(lines).toContain('All that work, FIVE years down the drain, who was it!');
        expect(lines).toContain("She's Maemi... aren't you dear....");
        expect(lines).toContain('Purrr....');
    }, 180_000);

    it('takes the 2500 coins from Sir Amik and completes the quest, the Broken cauldron on its scroll', async () => {
        await goTo(BY_AMIK);
        const coins = held('rs:coins');
        const { result: lines, seen } = await observing(async () => {
            const talked = await talkTo('Sir Amik Varze');
            await time.advance(2);
            return talked;
        });
        const scroll = ((await player.interfaces()).widgets.screen ?? []).map(widget => widget.text ?? '');
        expect(
            seen.filter(o => o.type === 'message.SetWidgetItemModel').map(o => ({ item: Number(o.itemId), zoom: Number(o.itemZoom) })),
        ).toContainEqual({ item: 9591, zoom: 260 });
        expect(scroll).toContain('2500 Coins');
        expect(lines).toContain("I have ruined the Black Knights' invincibility potion.");
        expect(lines).toContain('Now I believe there was some talk of a cash reward...');
        expect(lines).toContain('Sir Amik hands you 2500 coins.');
        expect(quest()).toMatchObject({ progress: 'complete', complete: true });
        expect(held('rs:coins') - coins).toBe(2500);
        expect(server().getQuestPoints()).toBe(15);
        const read = await journal();
        expect(read.text).toContain('then claimed my reward for a job well done.');
        expect(read.text).toContain('QUEST COMPLETE!');
        expect(read.text).toContain('2500gp');
        expect(await talkTo('Sir Amik Varze')).toContain('Hello, friend!');
    }, 180_000);
});

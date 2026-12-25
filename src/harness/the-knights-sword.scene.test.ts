import { findItem } from '@engine/config/config-handler';
import { Skill } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';
import { type Heard, listen } from './util/listen';

/**
 * The Knight's Sword played through the client: the squire in Falador's courtyard, Reldo in Varrock's library (the
 * world's nameless multi-NPC, clicked as the Reldo the player sees), Thurgo won over with a redberry pie, the
 * portrait from Sir Vyvin's cupboard (refused with Vyvin looking on), a relog, Thurgo studying the portrait,
 * blurite mined in the Asgarnian Ice Dungeon, the sword made from it and two iron bars, and the squire's reward.
 */
describe("The Knight's Sword", () => {
    const SEED = 109;
    const QUEST = 'rs:the_knights_sword';
    const QUEST_NAME = "The Knight's Sword";
    /** The quest scroll, and Smithing's level-up box. */
    const QUEST_SCROLL = 277;
    const SMITHING_LEVEL_UP = 174;
    const BY_SQUIRE = { x: 2977, y: 3340, level: 0 };
    const BY_RELDO = { x: 3210, y: 3493, level: 0 };
    const BY_THURGO = { x: 3000, y: 3143, level: 0 };
    const CUPBOARD = { x: 2984, y: 3336 };
    const BY_CUPBOARD = { x: 2984, y: 3335, level: 2 };
    const BESIDE_THE_SEARCHER = { x: 2983, y: 3334, level: 2 };
    const ACROSS_THE_BEDROOM = { x: 2981, y: 3335, level: 2 };
    /** Out by the stairs, the other side of the wall. */
    const AWAY_FROM_CUPBOARD = { x: 2979, y: 3338, level: 2 };
    const BLURITE_ROCK = { x: 3059, y: 9564 };
    const BY_BLURITE = { x: 3058, y: 9564, level: 0 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let heard: Heard[];

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const quest = () => server().getQuest(QUEST);
    const stage = () => quest().progress;
    const held = (key: string) => server().inventory.amount(id(key));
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
    const cupboard = (objectId: number) => `object:${objectId}@${CUPBOARD.x},${CUPBOARD.y}`;
    const vyvin = () => scene.world.npcList.find(npc => npc?.key === 'rs:sir_vyvin' && npc.position.level === 2)!;
    const journal = async (): Promise<{ text: string; clipped: string[] }> => {
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        const read = await readJournal(player, time, QUEST_NAME);
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        return read;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: BY_SQUIRE,
            // The ice dungeon's warriors and giants hunt anyone near; this player shrugs them off and does not stop to
            // fight back
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99, mining: 10 },
            settings: { autoRetaliateEnabled: false },
            inventory: [id('rs:bronze_pickaxe')],
        });
        // The White Knights wandering the castle's top floor (level 3) once crashed pathfinding, which looked for a
        // bridge on a level 4 the map does not have; they stay, so the scene shows that is fixed
        ({ player, time } = await scene.begin());
        heard = listen(time);
        expect(scene.world.npcList.some(npc => npc?.position.level === 3 && npc.name === 'White Knight')).toBe(true);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('starts with the squire, who lost Sir Vyvin’s sword', async () => {
        const said = await talkTo('Squire', [
            'And how is life as a squire?',
            'Is he angry?',
            'Well, the kingdom is fairly abundant with swords...',
            'So would these dwarves make another one?',
            "Ok, I'll give it a go.",
        ]);
        expect(said).toContain("I've gone and lost Sir Vyvin's sword!");
        expect(said).toContain("He doesn't know yet.");
        expect(said).toContain("But THIS isn't any old sword.");
        expect(said).toContain('It was originally made by the Imcando dwarves, who were');
        expect(said).toContain('As I say, the best place to start should be with Reldo...');
        expect(stage()).toBe(1);
        const read = await journal();
        expect(read.text).toContain('Reldo');
        expect(read.clipped).toEqual([]);
        expect(await talkTo('Squire')).toContain("I'm still looking for Imcando dwarves to help me...");
    }, 240_000);

    it('hears from Reldo of the Imcando and their love of redberry pie', async () => {
        await goTo(BY_RELDO);
        const said = await talkTo('Reldo', ['What do you know about the Imcando dwarves?']);
        expect(said).toContain('Hello stranger.');
        expect(said).toContain('They REALLY like redberry pie.');
        expect(stage()).toBe(2);
    }, 180_000);

    it('wins Thurgo over with a redberry pie, and hears he needs a picture', async () => {
        await goTo(BY_THURGO);
        server().giveItem('rs:redberry_pie:0');
        await time.advance(1);
        let said = await talkTo('Thurgo', ['Hello. Are you an Imcando dwarf?', 'Can you make me a special sword?']);
        // Jagex's slip, in what is said alone (UzGY466KA84, 27 December 2007, 1:14)
        expect(said).toContain('Hello. Are you are an Imcando dwarf?');
        expect([held('rs:redberry_pie:0'), stage()]).toEqual([1, 2]);
        said = await talkTo('Thurgo', ['Would you like some redberry pie?']);
        expect(said).toContain('Would you like some redberry pie?');
        expect(said).toContain("You see Thurgo's eyes light up.");
        expect(said).toContain('By Guthix! THAT was good pie!');
        expect([held('rs:redberry_pie:0'), stage()]).toEqual([0, 3]);
        said = await talkTo('Thurgo');
        expect(said).toContain('Could you bring me a picture or something?');
        expect(stage()).toBe(4);
    }, 180_000);

    it('hears of the portrait from the squire', async () => {
        await goTo(BY_SQUIRE);
        const said = await talkTo('Squire');
        expect(said).toContain('Sir Vyvin keeps it in a cupboard in his room I think.');
        expect(stage()).toBe(5);
    }, 180_000);

    it('is stopped by Sir Vyvin beside them, and takes the portrait with him across the bedroom', async () => {
        await goTo(BY_CUPBOARD);
        expect(await talkTo('Sir Vyvin', ['Can I just distract you for a minute?'])).toContain('... ...you are very odd.');
        vyvin().teleport(new Position(AWAY_FROM_CUPBOARD.x, AWAY_FROM_CUPBOARD.y, AWAY_FROM_CUPBOARD.level));
        await time.advance(1);
        heard.splice(0);
        await player.click(cupboard(2271), 'Open');
        // The walk round the furniture and 2004scape's arrive delay take a few ticks: until the open cupboard shows
        const searchable = async () =>
            ((await player.menuFor(cupboard(2272)).catch(() => null))?.menu ?? []).some(row => row.option === 'Search');
        for (let tick = 0; tick < 10 && !(await searchable()); tick++) {
            await time.advance(1);
        }
        expect(await searchable()).toBe(true);
        // cupboard_open: OSRS recording 3241, t1965
        expect(heard.map(({ id }) => id)).toEqual([58]);

        // Beside the player he catches them, and only there: Lost City 377
        await goTo(BY_CUPBOARD);
        vyvin().haltRandomMovement();
        vyvin().teleport(new Position(BESIDE_THE_SEARCHER.x, BESIDE_THE_SEARCHER.y, BESIDE_THE_SEARCHER.level));
        await time.advance(1);
        await player.click(cupboard(2272), 'Search');
        let said = await talkThrough(player, time, [], 40);
        expect(said).toContain('HEY! Just WHAT do you THINK you are DOING???');
        expect(said).toContain('Maybe you need to get Sir Vyvin further away from his cupboard...');
        expect(held('rs:portrait')).toBe(0);

        // In plain sight across his bedroom he lets them: Y5Gicoto9ss (22 December 2007), 2:03 to 2:05.6, where the portrait is in the pack
        // once the box is read
        vyvin().teleport(new Position(ACROSS_THE_BEDROOM.x, ACROSS_THE_BEDROOM.y, ACROSS_THE_BEDROOM.level));
        await time.advance(1);
        await player.click(cupboard(2272), 'Search');
        for (let tick = 0; tick < 10 && server().interfaceState.chatboxWidget === null; tick++) {
            await time.advance(1);
        }
        await time.advance(1);
        expect([vyvin(), server()].map(({ position: { x, y } }) => [x, y])).toEqual([
            [ACROSS_THE_BEDROOM.x, ACROSS_THE_BEDROOM.y],
            [BY_CUPBOARD.x, BY_CUPBOARD.y],
        ]);
        expect(held('rs:portrait')).toBe(0);
        said = await talkThrough(player, time, [], 40);
        expect(said).toContain('You find a small portrait in here which you take.');
        expect(held('rs:portrait')).toBe(1);

        await player.click(cupboard(2272), 'Search');
        expect(await talkThrough(player, time, [], 40)).toContain('There is just a load of junk in here.');
        vyvin().resumeWandering();
    }, 180_000);

    it('keeps the stage and the portrait over a relog, with the 2009 journal for it', async () => {
        await scene.relog(time);
        await time.advance(2);
        expect(stage()).toBe(5);
        expect(held('rs:portrait')).toBe(1);
        const read = await journal();
        expect(read.text).toContain('I now have a picture of the');
        expect(read.clipped).toEqual([]);
    }, 120_000);

    it('has Thurgo study the portrait and ask for blurite and two iron bars', async () => {
        await goTo(BY_THURGO);
        const said = await talkTo('Thurgo');
        expect(said).toContain('You give the portrait to Thurgo. Thurgo studies the portrait.');
        expect(said).toContain('But it is guarded by a very powerful ice giant.');
        expect([held('rs:portrait'), stage()]).toEqual([0, 6]);
    }, 180_000);

    it('mines blurite in the Asgarnian Ice Dungeon', async () => {
        await goTo(BY_BLURITE);
        await player.click(`object:2110@${BLURITE_ROCK.x},${BLURITE_ROCK.y}`, 'Mine');
        for (let tick = 0; tick < 100 && held('rs:blurite_ore') === 0; tick++) {
            await time.advance(1);
        }
        expect(held('rs:blurite_ore')).toBe(1);
    }, 180_000);

    it('has Thurgo make the sword from the blurite and two iron bars', async () => {
        await goTo(BY_THURGO);
        server().giveItem('rs:iron_bar');
        server().giveItem('rs:iron_bar');
        await time.advance(1);
        const said = await talkTo('Thurgo');
        expect(said).toContain('How are you doing finding those sword materials?');
        expect(said).toContain('Thurgo hands you a sword.');
        expect(said).toContain('Just remember to call in with more pie some time!');
        expect([held('rs:blurite_ore'), held('rs:iron_bar'), held('rs:blurite_sword')]).toEqual([0, 0, 1]);
        expect((await journal()).text).toContain("Thurgo has now smithed me a replica of Sir Vyvin's sword.");
    }, 180_000);

    it('gives the sword to the squire, for 12,725 Smithing XP and a quest point', async () => {
        await goTo(BY_SQUIRE);
        const before = server().skills.get(Skill.SMITHING).exp;
        // The chat as it comes, through the talk and after it
        const chat: string[] = [];
        const advance = time.advance.bind(time);
        time.advance = async (ticks?: number) => {
            const result = await advance(ticks);
            chat.push(
                ...result.observations.filter(each => each.type === 'message.ReceiveChatboxMessage').map(each => String(each.message)),
            );
            return result;
        };
        const said = await talkTo('Squire');
        expect(said).toContain('I have retrieved your sword for you.');
        expect(said).toContain('You give the sword to the squire.');
        expect(quest()).toMatchObject({ progress: 'complete', complete: true });
        expect(held('rs:blurite_sword')).toBe(0);
        expect(server().skills.get(Skill.SMITHING).exp - before).toBe(12725);
        expect(server().getQuestPoints()).toBe(1);
        // As 2004scape's queued squire_complete: once the conversation has closed, the scroll comes up and stays, with the
        // congratulations in the chat, and nothing in the chatbox until it is closed
        await time.advance(2);
        const open = server().interfaceState;
        expect([open.getWidget('screen')?.widgetId, open.getWidget('chatbox')?.widgetId]).toEqual([QUEST_SCROLL, undefined]);
        const scroll = ((await player.interfaces()).widgets.screen ?? []).map(widget => widget.text ?? '');
        expect(scroll).toContain("You have completed the Knight's Sword Quest!");
        expect(chat).toContain('Congratulations! Quest complete!');
        time.advance = advance;
        // The level the reward brings comes once the scroll is closed: so in all twelve quest ends OSRS was recorded at
        // with one, a tick after the close in eleven (3275, 1788, 1768, 91, 3467, 3448, 381, 3651, 101), on its tick in 1718
        open.closeAllSlots();
        await time.advance(2);
        expect(open.getWidget('chatbox')?.widgetId).toBe(SMITHING_LEVEL_UP);
        open.closeAllSlots();
        await time.advance(1);
        const read = await journal();
        expect(read.text).toContain('he made me a fine replica of Sir Vyvin');
        expect(read.text).toContain('QUEST COMPLETE!');
        expect(await talkTo('Squire')).toContain('Vyvin never even realised it was a different sword');
    }, 180_000);
});

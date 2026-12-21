import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { loadDynamicQuests } from '../plugins/quests/dynamic/registry';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

// Frontiers and staged beats go to a folder of the scene's own; the quest itself is the real one in data/.
process.env.RUNEJS_DQ_STAGING = mkdtempSync(join(tmpdir(), 'dq-staging-'));

/**
 * The Unholy Grail, the first dynamic quest, played through the client along its spine to the truth ending: King
 * Arthur's request, the three knights' grails, Merlin's judgement, Sir Bedivere's cup and the ending, with Sir Kay
 * remembering the promise the player broke. Getting around Camelot (the gate, the stairs) is tested by its own
 * scenes; this one teleports between the cast and tests the story.
 */
describe('playing The Unholy Grail', () => {
    const QUEST = 'dq:the_unholy_grail';
    // The quest-complete scroll and its close button.
    const QUEST_REWARD = 277;
    const QUEST_REWARD_CLOSE = 15;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;

    const self = () => scene.world.findPlayer(scene.username)!;
    const state = () => self().getQuest(QUEST).metadata.dynamic as { act: number; flags: string[]; ending?: string } | undefined;
    /** Whether the player carries one of the saga's items, by its id in the saga: its own item, or an ordinary one. */
    const carries = (sagaItem: string) => {
        const quest = loadDynamicQuests().find(loaded => loaded.quest.id === QUEST)!.quest;
        return self().inventory.has(findItem(quest.itemKey(sagaItem))!.gameId);
    };

    /**
     * Goes to the cast member with this cache name and talks to it: wherever it stands, since the keeper may have
     * given it a home of its own (Bedivere among the chapel lilies) and it wanders.
     */
    const talkTo = async (name: string): Promise<void> => {
        const standing = scene.world.npcList.find(npc => npc?.name === name && npc.instance === scene.world.globalInstance);
        if (!standing) {
            throw new Error(`${name} is not in the world`);
        }
        const { level } = standing.position;
        self().teleport(new Position(standing.position.x, standing.position.y, level));
        await time.advance(3);
        const npc = (await player.look(12)).entities.find(entity => entity.type === 'npc' && entity.name === name);
        if (!npc) {
            throw new Error(`${name} is not where the server has it, ${standing.position.x},${standing.position.y},${level}`);
        }
        self().teleport(new Position(npc.at.x, npc.at.y - 1, level));
        await time.advance(2);
        await player.click(npc.ref, 'Talk-to');
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 31 });
        scene.placePlayer({ at: { x: 2763, y: 3512 }, skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 } });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        chat = new Conversation(player, time);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('King Arthur asks for the three grails', async () => {
        await talkTo('King Arthur');
        const seen = await chat.through(['I could help you work out which one is real.']);
        expect(seen.join(' ')).toContain('this week they found it.');
        expect(state()?.act).toBe(1);
    });

    it('Sir Lancelot gives up his grail to flattery', async () => {
        await talkTo('Sir Lancelot');
        const seen = await chat.through(["It's the most beautiful grail I have ever seen."]);
        expect(seen.join(' ')).toContain('Mention the dragon.');
        expect(carries('lancelot_grail')).toBe(true);
    });

    it("Sir Gawain hands over the hermit's soup bowl", async () => {
        await talkTo('Sir Gawain');
        const seen = await chat.through(['May I take it to the King?']);
        expect(seen.join(' ')).toContain("'Tis but a scratch.");
        expect(carries('gawain_grail')).toBe(true);
    });

    it('Sir Kay trades his jug for a promise', async () => {
        await talkTo('Sir Kay');
        await chat.through(["I'll tell the King yours is the real one."]);
        expect(carries('kay_grail')).toBe(true);
        expect(state()?.flags).toEqual(expect.arrayContaining(['got_lancelot', 'got_gawain', 'got_kay', 'promised_kay']));
    });

    it('King Arthur sends the player to Merlin', async () => {
        await talkTo('King Arthur');
        const seen = await chat.through([]);
        expect(seen.join(' ')).toContain('So, apparently, does Kay.');
        expect(state()?.act).toBe(2);
    });

    /** Waits out a cutscene the last beat started; whether one held the player. */
    const sitThroughCutscene = async (): Promise<boolean> => {
        for (let tick = 0; tick < 10 && !self().lock.has('cutscene'); tick++) {
            await time.advance(1);
        }
        const held = self().lock.has('cutscene');
        for (let tick = 0; tick < 80 && self().lock.has('cutscene'); tick++) {
            await time.advance(1);
        }
        return held && !self().lock.has('cutscene');
    };

    /** Fights whoever the boss fight puts in front of the player, until its arena closes. */
    const winBossFight = async (foes: string[]): Promise<void> => {
        await time.advance(12);
        expect(self().arena?.open).toBe(true);
        for (let round = 0; round < 60 && self().arena?.open; round++) {
            const here = (await player.look(10)).entities.filter(entity => entity.type === 'npc' && foes.includes(entity.name ?? ''));
            if (here[0]) {
                await player.click(here[0].ref, 'Attack').catch(() => undefined);
            }
            await time.advance(10);
        }
        expect(self().arena).toBeFalsy();
    };

    it('Merlin starts his judgement, and a knight in white armour seizes the grails', async () => {
        await talkTo('Merlin');
        const seen = await chat.through(['Put those down.']);
        expect(seen.join(' ')).toContain('Helmet. Soup. Jug.');
        expect(carries('lancelot_grail') || carries('gawain_grail') || carries('kay_grail')).toBe(false);
        expect(state()?.act).toBe(2);
    });

    it('beating the False Knight unmasks a hired lad, and Merlin names the south road', async () => {
        await winBossFight(['White Knight', 'Black Knight']);
        await chat.until('a sunburnt lad with straw in his hair.', 60);
        const seen = await chat.through([]);
        expect(seen.join(' ')).toContain("fetch the cup that's never put away");
        expect(seen.join(' ')).toContain('I hate being right.');
        expect(state()?.act).toBe(3);
        expect(state()?.flags).toContain('false_knight_beaten');
    });

    it('Sir Gawain points the way to Keep Le Faye', async () => {
        await talkTo('Sir Gawain');
        const seen = await chat.through([]);
        expect(seen.join(' ')).toContain('South, past the hills.');
        expect(state()?.act).toBe(4);
    });

    it('Morgan Le Faye sends her son, and beaten, Mordred jeers about gold', async () => {
        await talkTo('Morgan Le Faye');
        await chat.through(['Why do you want it?']);
        // Mordred steps out of the keep in a cutscene before the fight
        expect(await sitThroughCutscene()).toBe(true);
        await winBossFight(['Sir Mordred', 'Renegade Knight']);
        await chat.until('laughs at you through his teeth.', 60);
        const seen = await chat.through([]);
        expect(seen.join(' ')).toContain('look at what Camelot actually uses.');
        expect(state()?.act).toBe(5);
        expect(state()?.flags).toContain('mordred_beaten');
    });

    it('Sir Bedivere has had the Holy Grail all along', async () => {
        await talkTo('Sir Bedivere');
        const seen = await chat.through(['That cup. Where did you get it?']);
        expect(seen.join(' ')).toContain("I've had it eleven years.");
        expect(carries('holy_grail')).toBe(true);
    });

    it('telling the King the truth completes the quest', async () => {
        const prayer = self().skills.prayer.exp;
        await talkTo('King Arthur');
        await chat.through(['The truth: Bedivere had it all along.']);
        expect(self().getQuest(QUEST).progress).toBe('complete');
        expect(state()?.ending).toBe('truth');
        expect(carries('holy_grail')).toBe(false);
        expect(self().skills.prayer.exp).toBeGreaterThan(prayer);

        // The completion scroll covers the game until the player closes it.
        await time.advance(1);
        const scroll = (await player.interfaces()).widgets.screen ?? [];
        const scrollText = scroll.map(widget => widget.text ?? '');
        expect(scrollText).toContain('You have completed the Unholy Grail Quest!');
        expect(scrollText.filter(text => text === '3 Quest Points')).toHaveLength(1);
        // The close button is drawn only while hovered; clicking it is what reveals it.
        await player.click(`widget:${(QUEST_REWARD << 16) | QUEST_REWARD_CLOSE}`, 'Close');
        await time.advance(2);
        expect((await player.interfaces()).interfaces.screen).toBeNull();
    });

    it('Sir Kay remembers the broken promise', async () => {
        await talkTo('Sir Kay');
        const seen = await chat.through([]);
        expect(seen.join(' ')).toContain("You promised. I'm counting the pies twice");
    });
});

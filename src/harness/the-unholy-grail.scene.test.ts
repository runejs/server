import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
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
    const carries = (key: string) => self().inventory.has(findItem(key)!.gameId);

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
        scene.placePlayer({ at: { x: 2763, y: 3512 } });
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
        expect(carries('rs:steel_med_helm')).toBe(true);
    });

    it("Sir Gawain hands over the hermit's soup bowl", async () => {
        await talkTo('Sir Gawain');
        const seen = await chat.through(['May I take it to the King?']);
        expect(seen.join(' ')).toContain("'Tis but a scratch.");
        expect(carries('rs:bowl')).toBe(true);
    });

    it('Sir Kay trades his jug for a promise', async () => {
        await talkTo('Sir Kay');
        await chat.through(["I'll tell the King yours is the real one."]);
        expect(carries('rs:jug')).toBe(true);
        expect(state()?.flags).toEqual(expect.arrayContaining(['got_lancelot', 'got_gawain', 'got_kay', 'promised_kay']));
    });

    it('King Arthur sends the player to Merlin', async () => {
        await talkTo('King Arthur');
        const seen = await chat.through([]);
        expect(seen.join(' ')).toContain('So, apparently, does Kay.');
        expect(state()?.act).toBe(2);
    });

    it('Merlin keeps the three grails and speaks of lilies', async () => {
        await talkTo('Merlin');
        const seen = await chat.through([]);
        expect(seen.join(' ')).toContain('Helmet. Soup. Jug.');
        expect(carries('rs:steel_med_helm') || carries('rs:bowl') || carries('rs:jug')).toBe(false);
        expect(state()?.act).toBe(3);
    });

    it('Sir Bedivere has had the Holy Grail all along', async () => {
        await talkTo('Sir Bedivere');
        const seen = await chat.through(['That cup. Where did you get it?']);
        expect(seen.join(' ')).toContain("I've had it eleven years.");
        expect(carries('rs:holy_grail')).toBe(true);
    });

    it('telling the King the truth completes the quest', async () => {
        const prayer = self().skills.prayer.exp;
        await talkTo('King Arthur');
        await chat.through(['The truth: Bedivere had it all along.']);
        expect(self().getQuest(QUEST).progress).toBe('complete');
        expect(state()?.ending).toBe('truth');
        expect(carries('rs:holy_grail')).toBe(false);
        expect(self().skills.prayer.exp).toBeGreaterThan(prayer);

        // The completion scroll covers the game until the player closes it.
        await time.advance(1);
        const scroll = (await player.interfaces()).widgets.screen ?? [];
        const scrollText = scroll.map(widget => widget.text ?? '');
        expect(scrollText).toContain('You have completed The Unholy Grail!');
        expect(scrollText.filter(text => text === '2 Quest Points')).toHaveLength(1);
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

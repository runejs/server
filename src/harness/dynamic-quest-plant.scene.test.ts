import { cpSync, mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { handleAdminRequest } from '@server/admin/admin-server';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

// The plugin reads its quests when the world loads it, so the root has to be set before the scene boots. The keeper
// writes a new version of a beat into its quest's folder, so the scene works on a copy of the fixture.
const questRoot = mkdtempSync(join(tmpdir(), 'dq-quests-'));
cpSync(join(__dirname, 'fixtures', 'dynamic-quests-plant'), questRoot, { recursive: true });
process.env.RUNEJS_DYNAMIC_QUESTS = questRoot;
process.env.RUNEJS_DQ_STAGING = mkdtempSync(join(tmpdir(), 'dq-staging-'));

/**
 * Growth without a restart, beside Sir Lancelot on Camelot's first floor: a bookcase is ordinary until a game master
 * plants a story in it (and then only for the player it was written for), the bookcase next to it stays ordinary,
 * and the keeper's new version of a beat, with a question players would want, is what the next conversation offers.
 */
describe('planting a story and superseding a beat while the server runs', () => {
    const QUEST = 'dq:harness_plant';
    const BOOKCASE = 380;
    const PLANTED = { x: 2759, y: 3517, level: 1 };
    const ORDINARY = { x: 2763, y: 3517, level: 1 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;

    const lancelot = async () => (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.name === 'Sir Lancelot')!;
    const lastMessages = async (count: number) => (await player.look(1)).chat.slice(-count).map(line => line.text);
    const search = async (at: { x: number; y: number }) => {
        await player.click(`object:${BOOKCASE}@${at.x},${at.y}`, 'Search');
        await time.advance(6);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 41 });
        scene.placePlayer({ at: { x: 2761, y: 3515, level: 1 } });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        chat = new Conversation(player, time);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('a bookcase nobody planted anything in is just a bookcase', async () => {
        await search(PLANTED);
        expect((await chat.text()).join(' ')).not.toContain('bestiary');
        expect((await lastMessages(3)).join(' ')).not.toContain('nothing of interest');
    });

    it('a game master plants a bestiary beside Lancelot after he tells of his dragon', async () => {
        await player.click((await lancelot()).ref, 'Talk-to');
        await chat.through([]);

        const planted = await handleAdminRequest({
            op: 'dq_plant',
            quest: QUEST,
            player: scene.username,
            beat: {
                id: 'bestiary',
                entry: { on: { object: BOOKCASE, at: PLANTED, option: 'Search' }, acts: [1], when: [{ flag: 'heard_dragon' }] },
                lines: [
                    {
                        who: 'text',
                        text: 'Among dusty ledgers sits a well-thumbed bestiary of dragons, its margins full of notes about hair.',
                    },
                ],
            },
        });
        expect(planted).toEqual({ staged: true, beat: 'bestiary', errors: [] });

        await search(PLANTED);
        await chat.until('a well-thumbed bestiary of dragons');
        await chat.through([]);
    });

    it('the bookcase beside it is still ordinary', async () => {
        await search(ORDINARY);
        expect((await chat.text()).join(' ')).not.toContain('bestiary');
    });

    it('the keeper’s new version of a beat, with a question players would want, is what the next conversation offers', async () => {
        const result = await handleAdminRequest({
            op: 'dq_supersede',
            quest: QUEST,
            beat: {
                id: 'lancelot_again_v2',
                supersedes: 'lancelot_again',
                entry: { on: { talk: 'lancelot' }, acts: [1] },
                lines: [{ who: 'npc', emote: 'POMPOUS', text: 'Still here? The dragon was very large.' }],
                options: [
                    { id: 'large', text: 'How large?', end: true },
                    { id: 'horse', text: "What's a horse?" },
                    { id: 'bye', text: 'Goodbye.', end: true },
                ],
            },
        });
        expect(result).toEqual({ errors: [] });

        // Back from the bookcase to beside Lancelot, wherever his wandering has taken him by now
        const standing = await lancelot();
        // To his tile: the client's pathfinder stops at the nearest one it can reach
        await player.walkTo(standing.at.x, standing.at.y);
        await time.advance(8);
        // He may stand off the screen's edge or behind something: the camera swings round, as a player turns it
        for (let turns = 0; turns < 8; turns++) {
            const menu = await player.menuFor((await lancelot()).ref).catch(() => null);
            if (menu?.menu.some(row => row.option === 'Talk-to')) {
                break;
            }
            await player.camera('left', 45);
            await time.advance(1);
        }
        await player.click((await lancelot()).ref, 'Talk-to');
        const seen = await chat.through(["What's a horse?"]);
        expect(seen).toEqual(expect.arrayContaining(['How large?', "What's a horse?", 'Goodbye.']));
        // Nobody has written the answer yet: a frontier, for a game master.
        expect(seen.join(' ')).toContain('Let me think on that');
        expect(scene.world.findPlayer(scene.username)!.getQuest(QUEST).progress).toBe(1);
    });
});

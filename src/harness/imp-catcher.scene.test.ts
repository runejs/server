import { findItem } from '@engine/config/config-handler';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';

/**
 * Imp Catcher played through the client, the 2006 rework: Wizard Mizgog's quest, the journal's bead list, a relog, the
 * four beads handed over and his spell over them on the magic table, the amulet and the reward.
 */
describe('Imp Catcher', () => {
    const SEED = 73;
    const QUEST = 'rs:imp_catcher';
    const BESIDE_MIZGOG = { x: 3104, y: 3162, level: 2 };
    const SPELL_ANIMATION = 4286;
    const BEADS = ['rs:black_bead', 'rs:white_bead', 'rs:yellow_bead', 'rs:red_bead'];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const messages = (observations: Observation[]): string[] =>
        observations
            .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
            .map(observation => String(observation.message));
    const talkToMizgog = async (choices: string[] = []): Promise<string> => {
        const mizgog = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.name === 'Wizard Mizgog')!;
        await player.click(mizgog.ref, 'Talk-to');
        return talkThrough(player, time, choices);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: BESIDE_MIZGOG, inventory: [id('rs:black_bead')] });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('starts when the player asks nicely', async () => {
        const said = await talkToMizgog(['Give me a quest!', 'Give me a quest please.', "I'll try."]);
        expect(said).toContain('he enlisted an army of hundreds of imps.');
        expect(said).toContain("That's great, thank you.");
        expect(server().getQuest(QUEST).progress).toBe(1);
    }, 120_000);

    it('lists the beads in the journal, the one carried struck through', async () => {
        const journal = await readJournal(player, time, 'Imp Catcher');
        expect(journal.text).toContain('1 Black Bead');
        expect(journal.text).toContain('1 Yellow Bead');
        expect(journal.clipped).toEqual([]);
        server().interfaceState.closeAllSlots();
        await time.advance(1);
    }, 120_000);

    it('keeps the quest over a relog', async () => {
        await scene.relog(time);
        await time.advance(2);
        expect(server().getQuest(QUEST).progress).toBe(1);
    }, 120_000);

    it('has the spell the ending uses in the 435 cache', async () => {
        expect((await player.animation(SPELL_ANIMATION)).exists).toBe(true);
    });

    it('takes the four beads, casts over them, and hands over the amulet', async () => {
        for (const bead of BEADS.slice(1)) {
            server().giveItem(id(bead));
        }
        await time.advance(1);
        const said = await talkToMizgog();
        const after: string[] = [];
        for (let tick = 0; tick < 6; tick++) {
            after.push(...messages((await time.advance(1)).observations));
        }
        expect(said).toContain('You give four coloured beads to Wizard Mizgog.');
        expect(after).toContain('The wizard hands you an amulet.');
        expect(server().getQuest(QUEST)).toMatchObject({ progress: 'complete', complete: true });
        expect(BEADS.some(bead => server().inventory.has(id(bead)))).toBe(false);
        expect(server().inventory.has(id('rs:amulet_of_accuracy'))).toBe(true);
    }, 120_000);
});

import { findItem } from '@engine/config/config-handler';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';

/**
 * Witch's Potion played through the client, as 2004scape has it (not reworked before 2007): Hetty's darker self, the
 * journal's ingredient list, a relog, the ingredients into her cauldron, and the potion drunk.
 */
describe("Witch's Potion", () => {
    const SEED = 79;
    const QUEST = 'rs:witchs_potion';
    const IN_HETTYS_HOUSE = { x: 2967, y: 3207 };
    const INGREDIENTS = ['rs:burnt_meat', 'rs:rats_tail', 'rs:eye_of_newt', 'rs:onion'];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const talkToHetty = async (choices: string[] = []): Promise<string> => {
        const hetty = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.name === 'Hetty')!;
        await player.click(hetty.ref, 'Talk-to');
        return talkThrough(player, time, choices);
    };
    const drinkFromCauldron = async (): Promise<string> => {
        const cauldron = (await player.look(6)).entities.find(entity => entity.type === 'object' && entity.options.includes('Drink From'))!;
        await player.click(cauldron.ref, 'Drink From');
        return talkThrough(player, time);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: IN_HETTYS_HOUSE, inventory: [id('rs:onion')] });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('will not let the player drink before the potion is made', async () => {
        expect(await drinkFromCauldron()).toContain("As nice as that looks I think I'll give it a miss for now.");
    }, 120_000);

    it('starts when the player wants their darker side', async () => {
        const said = await talkToHetty(['I am in search of a quest.', 'Yes help me become one with my darker side.']);
        expect(said).toContain("You need an eye of newt, a rat's tail, an onion... Oh and a piece of burnt meat.");
        expect(server().getQuest(QUEST).progress).toBe(50);
    }, 120_000);

    it('lists the ingredients in the journal, the onion carried struck through', async () => {
        const journal = await readJournal(player, time, "Witch's Potion");
        expect(journal.text).toContain('I have an onion with me');
        expect(journal.text).toContain('A piece of burnt meat');
        expect(journal.clipped).toEqual([]);
        server().interfaceState.closeAllSlots();
        await time.advance(1);
    }, 120_000);

    it('takes the ingredients into the cauldron after a relog', async () => {
        await scene.relog(time);
        await time.advance(2);
        for (const key of INGREDIENTS.slice(0, 3)) {
            server().giveItem(id(key));
        }
        await time.advance(1);
        const said = await talkToHetty();
        expect(said).toContain('The cauldron bubbles mysteriously.');
        expect(said).toContain('Ok, now drink from the cauldron.');
        expect(server().getQuest(QUEST).progress).toBe(75);
        expect(INGREDIENTS.some(key => server().inventory.has(id(key)))).toBe(false);
    }, 120_000);

    it('ends with the potion drunk', async () => {
        const magicBefore = server().skills.magic.exp;
        const said = await drinkFromCauldron();
        await time.advance(2);
        expect(said).toContain('You drink from the cauldron, it tastes horrible!');
        expect(server().getQuest(QUEST)).toMatchObject({ progress: 'complete', complete: true });
        expect(server().skills.magic.exp - magicBefore).toBe(325);
    }, 120_000);
});

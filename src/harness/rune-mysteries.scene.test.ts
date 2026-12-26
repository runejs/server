import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { type Heard, listen } from './util/listen';
import { standBeside } from './util/stand-beside';

/**
 * Rune Mysteries played through the client, as 2004scape's scripts have it: the Duke's talisman, Sedridor's package,
 * a relog, Aubury's notes, the secret of the Rune Essence, then Aubury's teleport into the mine and its portal back.
 */
describe('Rune Mysteries', () => {
    const SEED = 61;
    const QUEST = 'rs:rune_mysteries';
    const BESIDE_DUKE = { x: 3211, y: 3221, level: 1 };
    const BESIDE_SEDRIDOR = { x: 3104, y: 9572, level: 0 };
    const BESIDE_AUBURY = { x: 3253, y: 3401, level: 0 };
    /** The Rune Essence mine: map square 45_75. */
    const inTheMine = (at: { x: number; y: number }) => at.x >= 2880 && at.x < 2944 && at.y >= 4800 && at.y < 4864;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let heard: Heard[];

    const server = () => scene.world.findPlayer(scene.username)!;
    const has = (key: string) => server().inventory.has(findItem(key)!.gameId);
    const stage = () => server().getQuest(QUEST).progress;
    const goTo = async (at: { x: number; y: number; level: number }) => {
        server().teleport(new Position(at.x, at.y, at.level));
        await time.advance(3);
    };
    const talkTo = async (name: string, choices: string[] = []): Promise<string> => {
        const { x, y, level } = server().position;
        const near = scene.world.npcList.find(
            npc =>
                npc?.name === name &&
                npc.position.level === level &&
                Math.abs(npc.position.x - x) < 16 &&
                Math.abs(npc.position.y - y) < 16,
        )!;
        await standBeside(scene, time, near);
        const npc = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.name === name)!;
        // They wander, out of sight at times
        await clickInView(player, time, npc.ref, 'Talk-to');
        return talkThrough(player, time, choices, 200);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        // Strong enough for the mugger south of Aubury's shop (level 6; he goes for nobody over twice that) to leave them alone: he
        // wanders in, as in 2006, and a hit closes a conversation, as it did then (OSRS recordings, Lost City 377)
        scene.placePlayer({ at: BESIDE_DUKE, skills: { attack: 20, strength: 20, defence: 20, hitpoints: 20 } });
        ({ player, time } = await scene.begin());
        heard = listen(time);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('starts with the Duke, who hands over the air talisman', async () => {
        const said = await talkTo('Duke Horacio', ['Have you any quests for me?', 'Sure, no problem.']);
        expect(said).toContain('Greetings. Welcome to my castle.');
        expect(said).toContain('should not take you very long at all. I would be awfully grateful.');
        expect(said).toContain('The Duke hands you an air talisman.');
        expect(stage()).toBe(1);
        expect(has('rs:air_talisman')).toBe(true);
    }, 120_000);

    it('goes on with Sedridor, who takes the talisman and gives a package for Aubury', async () => {
        await goTo(BESIDE_SEDRIDOR);
        const said = await talkTo('Sedridor', ["I'm looking for the head wizard.", 'Ok, here you are.', 'Yes, certainly.']);
        expect(said).toContain('Wow! This is... incredible!');
        expect(said).toContain('The head wizard gives you a package.');
        expect(stage()).toBe(3);
        expect(has('rs:air_talisman')).toBe(false);
        expect(has('rs:research_package')).toBe(true);
    }, 180_000);

    it('keeps the package and the stage across a relog', async () => {
        await scene.relog(time);
        await time.advance(2);
        expect(stage()).toBe(3);
        expect(has('rs:research_package')).toBe(true);
    }, 120_000);

    it('has Sedridor cast a lost package back', async () => {
        server().removeFirstItem('rs:research_package');
        const sedridor = scene.world.npcList.find(npc => npc?.name === 'Sedridor')!;
        const moves = jest.spyOn(sedridor, 'playAnimation');
        const said = await talkTo('Sedridor');
        expect(said).toContain('will be able to teleport it back here without too much effort.');
        expect(await talkThrough(player, time, [], 30)).toContain('Ok, I have retrieved it.');
        // The OSRS wiki's transcript of 31 March 2021: "casts a spell, that looks like a teleport"
        expect(moves.mock.calls.flat()).toContain(1818);
        moves.mockRestore();
        expect(has('rs:research_package')).toBe(true);
    }, 120_000);

    it('has the 2009 journal for the package', async () => {
        const journal = await readJournal(player, time, 'Rune Mysteries Quest');
        expect(journal.text).toContain('I should take this Research Package to Aubury in Varrock');
        expect(journal.clipped).toEqual([]);
        server().interfaceState.closeAllSlots();
        await time.advance(1);
    }, 120_000);

    it('has Aubury take the package, then give his notes', async () => {
        await goTo(BESIDE_AUBURY);
        heard.splice(0);
        const handed = await talkTo('Aubury', ['I have been sent here with a package for you.']);
        expect(handed).toContain('You hand Aubury the research package.');
        expect(stage()).toBe(4);
        const notes = await talkTo('Aubury');
        expect(notes).toContain('Aubury gives you his research notes.');
        expect(stage()).toBe(5);
        expect(has('rs:notes')).toBe(true);
        // Nothing is heard as things change hands: 3DFPeYm6GAI (9 March 2013)
        expect(heard).toEqual([]);
    }, 180_000);

    it('ends with Sedridor telling the secret and giving the talisman back', async () => {
        await goTo(BESIDE_SEDRIDOR);
        heard.splice(0);
        const said = await talkTo('Sedridor');
        expect(said).toContain("This rock was called the 'Rune Essence' by the magicians who studied its powers.");
        expect(said).toContain('You hand the head wizard the research notes. He hands you back the Air Talisman.');
        await time.advance(2);
        expect(server().getQuest(QUEST)).toMatchObject({ progress: 'complete', complete: true });
        expect(has('rs:air_talisman')).toBe(true);
        expect(has('rs:notes')).toBe(false);
        // Nor here, but for quest_complete_3
        expect(heard.map(({ id }) => id)).toEqual([154]);
    }, 240_000);

    it('lets Aubury send the player into the Rune Essence mine', async () => {
        server().interfaceState.closeAllSlots();
        await goTo(BESIDE_AUBURY);
        await talkTo('Aubury', ['Can you teleport me to the Rune Essence?']);
        for (let tick = 0; tick < 15 && !inTheMine(scene.truth().player.position); tick++) {
            await time.advance(1);
        }
        expect(inTheMine(scene.truth().player.position)).toBe(true);
    }, 180_000);

    it("brings the player back to Aubury's shop through the mine's portal", async () => {
        // Beside one of the mine's portals (loc 2492), where the client draws it
        server().teleport(new Position(2931, 4815, 0));
        await time.advance(3);
        const portal = (await player.look(4)).entities.find(entity => entity.type === 'object' && entity.name === 'Portal')!;
        expect(portal).toBeDefined();
        await player.click(portal.ref, 'Use');
        for (let tick = 0; tick < 40 && inTheMine(scene.truth().player.position); tick++) {
            await time.advance(1);
        }
        const at = scene.truth().player.position;
        // A tile or two off his own, as recorded (OSRS 70, t1030)
        expect(Math.max(Math.abs(at.x - 3253), Math.abs(at.y - 3401))).toBeLessThanOrEqual(2);
    }, 180_000);
});

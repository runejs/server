import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { SILENT_NPC, expectSilent } from './util/silent-npc';

/**
 * Talk-to on an NPC with no script answers as the 2006 engine did, "Nothing interesting happens." (Lost City 377's
 * Player.ts and 2004scape); an NPC scripted to refuse says so in its own words: Jonny the Beard and the bandit camp's
 * leaders (Lost City 377's jonny_the_beard.rs2 and bandit_camp_leaders.rs2).
 */
describe('Talk-to with no conversation', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};
    const said: Record<string, string[]> = {};

    // The chatbox after each, in turn: each NPC's answer is its own line, and the first is checked before any other speaks
    const talkTo = async (npc: Npc): Promise<string[]> => {
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        // The way there, for the farthest of them, and the tick after the last step
        await time.advance(8);
        return (await player.look()).chat.map(line => line.text);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 69 });
        expectSilent();
        npcs.robert = await scene.spawnNpc(SILENT_NPC, { x: 3220, y: 3222 }, 'SOUTH');
        npcs.jonny = await scene.spawnNpc('rs:jonny_the_beard', { x: 3224, y: 3222 }, 'SOUTH');
        npcs.donny = await scene.spawnNpc('rs:donny_the_lad', { x: 3226, y: 3219 }, 'WEST');
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        for (const which of Object.keys(npcs)) {
            said[which] = await talkTo(npcs[which]);
        }
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('answers an NPC with no script "Nothing interesting happens."', () => {
        expect(said.robert).toContain('Nothing interesting happens.');
        expect(said.robert.some(line => line.includes('not interested in talking'))).toBe(false);
    });

    it("has Jonny the Beard refuse in his script's words", () => {
        expect(said.jonny).toContain('Jonny the Beard is not interested in talking.');
    });

    it("has a bandit camp leader refuse by name, in the leaders' script's words", () => {
        expect(said.donny).toContain('Donny the lad is not interested in talking.');
    });
});

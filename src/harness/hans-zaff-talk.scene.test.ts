import type { Npc } from '@engine/world/actor/npc';
import { isRetreating } from '@plugins/combat/core/retreat';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Hans and Zaff say what they said in 2006: Hans's three choices as the RuneScape Wiki of 13 Nov 2006 quotes them, and
 * his backing away from a threat with "Help! Help!" over his head; Zaff's shop and his pun, with no Achievement Diary.
 */
describe('Hans and Zaff', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let hans: Npc;
    let zaff: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;

    const talkTo = async (npc: Npc, choices: string[]): Promise<string> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        return talkThrough(player, time, choices);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 86 });
        hans = await scene.spawnNpc('rs:hans', { x: 3224, y: 3220 }, 'WEST');
        zaff = await scene.spawnNpc('rs:varrock_zaff', { x: 3219, y: 3216 }, 'EAST');
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has Hans ask what the player is doing here, and answer', async () => {
        const said = await talkTo(hans, ["I'm looking for whoever is in charge of this place."]);
        expect(said).toContain('Hello. What are you doing here?');
        expect(said).toContain("Who, the Duke? He's in his study, on the first floor.");
        expect(said).not.toContain('RuneJS');
        expect(await talkTo(hans, ["I don't know. I'm lost. Where am I?"])).toContain('You are in Lumbridge Castle.');
    });

    it('has Zaff open his shop at once, and pun at a refusal', async () => {
        const said = await talkTo(zaff, ['No, thank you.']);
        expect(said).toContain("Well, 'stick' your head in again if you change your mind.");
        expect(said).not.toContain('battlestaffs');
        await talkTo(zaff, ['Yes, please!']);
        await time.advance(2);
        expect(self().interfaceState.screenWidget).not.toBeNull();
        self().interfaceState.closeAllSlots();
        await time.advance(1);
    });

    it('has Hans back away from a threat, crying for help, and come back to himself', async () => {
        const cries: string[] = [];
        const say = jest.spyOn(hans, 'say').mockImplementation(line => {
            cries.push(line);
        });
        try {
            const from = hans.position.distanceBetween(self().position);
            await talkTo(hans, ['I have come to kill everyone in this castle!']);
            await time.advance(6);
            expect(cries).toEqual(['Help! Help!']);
            expect(hans.position.distanceBetween(self().position)).toBeGreaterThan(from + 2);
            expect(isRetreating(hans)).toBe(true);
            expect(hans.metadata.faceActor).toBe(self());
            for (let tick = 0; tick < 80 && isRetreating(hans); tick++) {
                await time.advance(1);
            }
            expect(isRetreating(hans)).toBe(false);
        } finally {
            say.mockRestore();
        }
    });
});

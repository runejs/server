import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** Rimmington's Chemist and its Brian, who sells bows, and Seth Groats by the Lum. */
describe('the Chemist, Brian of the bows and Seth Groats', () => {
    const SHOP = 300;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chemist: Npc;
    let brian: Npc;
    let seth: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;

    const talkTo = async (npc: Npc, choices: string[] = []): Promise<string> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(12)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        return talkThrough(player, time, choices);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 125 });
        chemist = await scene.spawnNpc('rs:chemist', { x: 3219, y: 3220 }, 'SOUTH');
        brian = await scene.spawnNpc('rs:brian:1860', { x: 3225, y: 3220 }, 'SOUTH');
        seth = await scene.spawnNpc('rs:seth_groats', { x: 3225, y: 3216 }, 'SOUTH');
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has the Chemist explain the still, or get on with his work', async () => {
        const said = await talkTo(chemist, ['Yes.', 'Yes please.']);
        expect(said).toContain('Do you want to talk about lamps?');
        expect(said).toContain('Just put ordinary swamp tar in');
        expect(await talkTo(chemist, ['No.'])).toContain('I have a few things to do right now.');
    });

    it('has Brian sell his bows, and Seth go milking', async () => {
        expect(await talkTo(brian, ["No thanks, I've got all the archery equipment I need."])).toContain('Fare well on your travels.');
        await talkTo(brian, ["Let's see what you've got, then."]);
        for (let tick = 0; tick < 8 && (await player.look(0)).interfaces.screen !== SHOP; tick++) {
            await time.advance(1);
        }
        const texts = ((await player.interfaces()).widgets.screen ?? []).map(({ text }) => text ?? '');
        expect(texts.join(' ')).toContain("Brian's Archery Supplies.");
        expect(await talkTo(seth)).toContain('going to milk me cowsies!');
    });
});

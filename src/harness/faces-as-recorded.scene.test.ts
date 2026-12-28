import { gameId } from '@engine/config/item-keys';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

/**
 * The faces people make as they talk, box by box, where a recording has the whole talk: by the head's own animation, as the client is
 * told it. 554 asks, 567 is happy, 571 shocked, 575 confused, 588 neutral, 605 laughs, 614 is angry, and one more for each line of words.
 */
const HERE = { x: 3222, y: 3218 };
const TALKS: { who: string; key: string; recorded: string; choices: string[]; faces: number[] }[] = [
    { who: 'Tassie Slipcast', key: 'rs:tassie_slipcast', recorded: 'OSRS 3211 t269', choices: [], faces: [590, 614] },
    { who: 'Tegid', key: 'rs:tegid', recorded: 'OSRS 3249 t603', choices: [], faces: [567, 588, 567, 588] },
    // The goodbye at the end is not in the recording
    {
        who: 'Candle seller',
        key: 'rs:candle_seller',
        recorded: 'OSRS 75 t11659',
        choices: ['Yes please.', 'Thanks, bye.'],
        faces: [588, 588, 567, 590, 588],
    },
];

describe('a face for every line, as recorded', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 614 });
        scene.placePlayer({ at: HERE, inventory: [{ itemId: gameId('rs:coins'), amount: 1000 }] });
        for (const [place, { key }] of TALKS.entries()) {
            await scene.spawnNpc(key, { x: HERE.x + 1 - place, y: HERE.y + (place % 2) });
        }
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(() => scene.destroy());

    it.each(TALKS)('$who, $recorded', async ({ who, choices, faces }) => {
        const told = jest.spyOn(scene.world.findPlayer(scene.username)!.outgoingPackets, 'playWidgetAnimation');
        const { ref } = (await player.look(4)).entities.find(({ type, name }) => type === 'npc' && name === who)!;
        await player.click(ref, 'Talk-to');
        await time.advance(2);
        await new Conversation(player, time).through(choices);
        const shown = told.mock.calls.map(([, , animation]) => animation);
        told.mockRestore();
        expect(shown).toEqual(faces);
    });
});

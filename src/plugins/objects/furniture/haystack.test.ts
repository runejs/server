import type { ObjectInteractionAction, ObjectInteractionActionHook } from '@engine/action/pipe/object-interaction.action';
import * as rng from '@engine/util/rng';
import * as dialogues from '@engine/world/actor/dialogue';
import * as hits from '@plugins/combat/core/hits';
import * as gifts from '@plugins/items/give-or-drop';
import furniture from './furniture.plugin';

jest.mock('@engine/config/item-keys', () => ({ gameId: (key: string) => key }));

/** What a search of the hay turns up, by the roll: two in a hundred a prick, the ten above them a needle. */
describe('searching a haystack', () => {
    const HAYSTACK = 'rs:object/300';
    const hook = (furniture.hooks as ObjectInteractionActionHook[]).find(
        ({ objectIds, options }) => options === 'search' && [objectIds].flat().includes(HAYSTACK),
    )!;
    const search = async (roll: number) => {
        jest.restoreAllMocks();
        const player = {
            sendMessage: jest.fn(),
            playAnimation: jest.fn(),
            playSound: jest.fn(),
            delayManager: { scriptDelay: jest.fn().mockResolvedValue(undefined) },
        };
        jest.spyOn(rng, 'random').mockReturnValue(roll / 100);
        const said = jest.spyOn(dialogues, 'dialogue').mockResolvedValue(true);
        const hurt = jest.spyOn(hits, 'dealDamage').mockImplementation(() => undefined);
        const given = jest.spyOn(gifts, 'giveOrDrop').mockImplementation(() => undefined);
        await hook.handler!({ player } as unknown as ObjectInteractionAction);
        const lines = said.mock.calls.map(([, [line]]) => (line as () => [string, string])());
        return { player, lines, hurt: hurt.mock.calls.map(([, { damage }]) => damage), given: given.mock.calls.length };
    };

    afterAll(() => {
        jest.restoreAllMocks();
    });

    it('pricks on a 0 or a 1: a sad word, 1 damage and the recorded sound', async () => {
        for (const roll of [0, 1]) {
            const { player, lines, hurt, given } = await search(roll);
            expect(lines).toEqual([['SAD', "Ow! There's something sharp in there!"]]);
            expect([hurt, given]).toEqual([[1], 0]);
            expect(player.playSound.mock.calls).toEqual([['rs:sound/human_hit_3', 1, 20]]);
        }
    });

    it('gives a needle on the ten rolls after those', async () => {
        for (const roll of [2, 11]) {
            const { lines, hurt, given } = await search(roll);
            expect(lines).toEqual([['HAPPY', 'Wow! A needle!\nNow what are the chances of finding that?']]);
            expect([hurt, given]).toEqual([[], 1]);
        }
    });

    it('finds nothing on the rest', async () => {
        for (const roll of [12, 99]) {
            const { player, lines, hurt, given } = await search(roll);
            expect([lines, hurt, given]).toEqual([[], [], 0]);
            expect(player.sendMessage).toHaveBeenLastCalledWith('You find nothing of interest.');
        }
    });
});

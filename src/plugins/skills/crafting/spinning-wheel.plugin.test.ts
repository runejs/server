import type { ButtonAction } from '@engine/action/pipe/button.action';
import { gameId } from '@engine/config/item-keys';
import { createCombatActor } from '@plugins/combat/core/_testing';
import { buttonClicked } from './spinning-wheel.plugin';

jest.mock('@engine/config/config-handler', () => ({
    findItem: () => ({ name: 'Wool' }),
    findNpc: jest.fn(),
    widgets: { whatWouldYouLikeToSpin: 459 },
}));

const FIVE_BALLS = 99;

/** Recorded, OSRS r227/cap1718 t7454: the wheel at 0, 2, 5 and 8, and the task of spinning a first ball done at 2. */
describe('spinning, from the tick the choice is played in', () => {
    const spin = async (wool: number): Promise<string[]> => {
        const player = createCombatActor('player');
        await player.advance(1);
        const pack = Array<number>(wool).fill(gameId('rs:wool'));
        const seen: string[] = [];
        let tick = 0;
        Object.assign(player.actor, {
            interfaceState: { closeAllSlots: jest.fn(), findWidget: () => ({}) },
            hasItemInInventory: (id: number) => pack.includes(id),
            removeFirstItem: (id: number) => (pack.includes(id) ? pack.splice(pack.indexOf(id), 1).length : -1),
            giveItem: () => seen.push(`${tick} ball`),
            playAnimation: () => seen.push(`${tick} turn`),
            sendMessage: (text: string) => seen.push(text),
        });
        player.actor.skills.setLevel('crafting', 99);
        jest.spyOn(player.actor.skills, 'addExp').mockImplementation(() => undefined);
        void buttonClicked({ player: player.actor, buttonId: FIVE_BALLS } as unknown as ButtonAction);
        for (; tick < 16; tick++) {
            await player.advance(1);
        }
        return seen;
    };

    it('gives the first ball two ticks on and one every three after', async () => {
        expect(await spin(5)).toEqual([
            ...['0 turn', '2 ball', '2 turn', '5 ball', '5 turn', '8 ball', '8 turn', '11 ball', '11 turn', '14 ball'],
        ]);
    });

    it('does not turn the wheel for wool that is not there', async () => {
        expect(await spin(1)).toEqual(['0 turn', '2 ball', "You don't have any wool."]);
        expect(await spin(0)).toEqual(["You don't have any wool."]);
    });
});

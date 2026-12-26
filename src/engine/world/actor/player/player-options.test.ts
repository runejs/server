import { Player, registerPlayerOption } from './player';

describe('an option on other players that two places give', () => {
    registerPlayerOption({ option: 'Dare', index: 4, placement: 'BOTTOM', onlyWhenShown: true });
    const updatePlayerOption = jest.fn();
    // No whole player, who would want a world and a save
    const player: Player = Object.create(Player.prototype, {
        shownPlayerOptions: { value: new Map() },
        outgoingPackets: { value: { updatePlayerOption } },
    });

    it('is there for as long as either gives it, whichever goes first', () => {
        player.showPlayerOption('Dare', true, 'one');
        player.showPlayerOption('Dare', true, 'other');
        player.showPlayerOption('Dare', false, 'one');
        expect(updatePlayerOption.mock.calls).toEqual([['Dare', 4, 'BOTTOM']]);
        player.showPlayerOption('Dare', false, 'one');
        player.showPlayerOption('Dare', false, 'other');
        expect(updatePlayerOption.mock.calls.slice(1)).toEqual([[null, 4, 'BOTTOM']]);
    });
});

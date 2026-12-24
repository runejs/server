import { gameId } from '@engine/config/item-keys';
import { Filestore } from '@runejs/filestore';
import { runeTime } from './bedroom.plugin';
import { piecesOf } from './rooms';
import study from './study.plugin';

jest.mock('@engine/world/instances', () => ({ WorldInstance: jest.fn() }));
jest.mock('@engine/world/map/composed-map', () => ({ ComposedMap: jest.fn(), LEVELS: 4, PIECE: 8 }));

describe('the time by a house’s clock', () => {
    it.each([
        [0, `It's Rune o'clock.`],
        [15, `It's a quarter past Rune.`],
        [40, `It's twenty to Rune.`],
        [30, `It's half past Rune.`],
        [59, `It's one to Rune.`],
    ])('%i minutes past the hour: %s', (minutes, said) => {
        expect(runeTime(minutes)).toBe(said);
    });
});

describe('the study', () => {
    it('makes every tablet the lectern’s screen names, each an item to break', () => {
        const store = new Filestore('cache', { xteas: {} });
        const screen = store.widgetStore.decodeWidget(400) as unknown as { children: { id: number; hintText?: string }[] };
        const named = screen.children.filter(({ hintText }) => hintText).map(({ id }) => id);
        const { buttonIds } = study.hooks.find(({ type }) => type === 'button') as { buttonIds: number[] };
        expect([...buttonIds].sort((a, b) => a - b)).toEqual(named);
    });

    it('has a lectern for each pair of marks, and three balls', () => {
        expect(piecesOf('study', 'lectern')).toHaveLength(7);
        expect(piecesOf('study', 'crystal_ball').map(({ objects }) => objects[0])).toEqual([13659, 13660, 13661]);
        expect(gameId('rs:bones_to_peaches:8015')).toBe(8015);
    });
});

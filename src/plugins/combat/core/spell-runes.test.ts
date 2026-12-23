import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { type CombatSpell, canCast, consumeRunes, runesSpent } from './spells';

jest.mock('@engine/config/config-handler', () => {
    const { gameId: idOf } = jest.requireActual('@engine/config/item-keys');
    const nameOf = (key: string) =>
        key
            .replace(/^rs:/, '')
            .replace('_', ' ')
            .replace(/^./, first => first.toUpperCase());
    return { findItem: (key: string) => ({ gameId: idOf(key), name: nameOf(key), key }) };
});
jest.mock('./weapons', () => ({
    wieldedWeapon: (player: { staff?: string }) => player.staff && { metadata: { rune_substitute: player.staff } },
}));

/** A player's runes, one stack a kind, and what a cast does to them. */
const caster = (runes: Record<string, number>, staff?: string) => {
    const items = Object.entries(runes).map(([key, amount]): { itemId: number; amount: number } | null => ({
        itemId: gameId(key),
        amount,
    }));
    const sendMessage = jest.fn();
    const player = {
        staff,
        sendMessage,
        skills: { magic: { level: 99 } },
        inventory: {
            items,
            amount: (id: number) => items.filter(item => item?.itemId === id).reduce((sum, item) => sum + item!.amount, 0),
            findAll: (id: number) => items.flatMap((item, slot) => (item?.itemId === id ? [slot] : [])),
            set: (slot: number, item: { itemId: number; amount: number }) => (items[slot] = item),
            remove: (slot: number) => (items[slot] = null),
        },
    } as unknown as Player;
    const left = () => Object.keys(runes).map(key => player.inventory.amount(gameId(key)));
    return { player, sendMessage, left };
};

const spell = (runes: Record<string, number>) => ({ level: 1, runes }) as unknown as CombatSpell;
const VARROCK = spell({ 'rs:air_rune': 3, 'rs:fire_rune': 1, 'rs:law_rune': 1 });

describe('combination runes', () => {
    it('pay for both of their elements at once, before the runes themselves', () => {
        const { player, left } = caster({ 'rs:smoke_rune': 2, 'rs:air_rune': 5, 'rs:fire_rune': 5, 'rs:law_rune': 1 });
        expect(canCast(player, VARROCK)).toBe(true);
        consumeRunes(player, VARROCK);
        // The first smoke rune is an air and a fire, the second an air; one more air is owed
        expect(left()).toEqual([0, 4, 5, 0]);
    });

    it('are enough alone', () => {
        const { player, left } = caster({ 'rs:dust_rune': 2, 'rs:smoke_rune': 1, 'rs:law_rune': 1 });
        expect(canCast(player, VARROCK)).toBe(true);
        consumeRunes(player, VARROCK);
        expect(left()).toEqual([0, 0, 0]);
    });

    it('do not stand in for an element they are not of', () => {
        const { player, sendMessage } = caster({ 'rs:mist_rune': 9, 'rs:law_rune': 1 });
        expect(canCast(player, VARROCK)).toBe(false);
        expect(sendMessage).toHaveBeenCalledWith('You do not have enough Fire Runes to cast this spell.');
    });

    it('are not spent on what the staff pays', () => {
        const { player } = caster({ 'rs:smoke_rune': 4, 'rs:law_rune': 1 }, 'air');
        expect([...runesSpent(player, VARROCK)]).toEqual([
            [gameId('rs:smoke_rune'), 1],
            [gameId('rs:law_rune'), 1],
        ]);
    });

    it('leave a cast with none of them as it was', () => {
        const { player, left } = caster({ 'rs:air_rune': 4, 'rs:fire_rune': 1, 'rs:law_rune': 2 });
        consumeRunes(player, VARROCK);
        expect(left()).toEqual([1, 0, 1]);
    });
});

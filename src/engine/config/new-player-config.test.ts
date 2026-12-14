import { type ItemResolver, resolveNewPlayerConfig } from './new-player-config';

const items: ItemResolver = {
    keyToId: key => ({ 'rs:coins': 995, 'rs:lobster': 379, 'rs:iron_scimitar': 1323 })[key] ?? null,
    idExists: id => [995, 379, 1323, 2428].includes(id),
    stackable: id => id === 995,
    requirements: id => (id === 1323 ? { attack: 20 } : {}),
};

describe('the new-player config', () => {
    test('a skill margin raises every skill the kit requires to that requirement plus the margin', () => {
        const kit = resolveNewPlayerConfig({ bank: ['rs:iron_scimitar'], skillMargin: 5, skills: { attack: 10, strength: 22 } }, items);
        expect(kit.skills).toEqual({ attack: 25, strength: 22 });
    });

    test('resolves keys and cache ids, slots and skills', () => {
        const kit = resolveNewPlayerConfig(
            {
                position: { x: 2725, y: 3492 },
                inventory: [{ item: 'rs:coins', amount: 250 }, 'rs:lobster'],
                bank: [{ item: 2428, amount: 3 }],
                equipment: { main_hand: 'rs:iron_scimitar' },
                skills: { attack: 30 },
            },
            items,
        );
        expect(kit).toEqual({
            position: { x: 2725, y: 3492, level: 0 },
            inventory: [
                { itemId: 995, amount: 250 },
                { itemId: 379, amount: 1 },
            ],
            bank: [{ itemId: 2428, amount: 3 }],
            equipment: [{ index: 3, itemId: 1323, amount: 1 }],
            skills: { attack: 30 },
        });
    });

    test('names every problem at once', () => {
        expect(() =>
            resolveNewPlayerConfig(
                {
                    inventory: ['rs:no_such_item', { item: 'rs:lobster', amount: 4 }],
                    bank: [99999],
                    equipment: { tail: 'rs:coins' } as never,
                    skills: { attack: 120 },
                },
                items,
            ),
        ).toThrow(
            [
                'new-player config:',
                '  inventory[0]: rs:no_such_item is not a configured item',
                '  inventory[1]: item 379 does not stack; list it once per slot',
                '  bank[0]: no item 99999 in the cache',
                '  equipment.tail: not an equipment slot (head, back, neck, main_hand, torso, off_hand, legs, hands, feet, ring, quiver)',
                '  skills.attack: a level from 1 to 99',
            ].join('\n'),
        );
    });
});

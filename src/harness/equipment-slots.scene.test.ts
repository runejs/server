import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * One item for every slot, from the equipment filled in from the wiki database, worn through the client: each goes
 * where it belongs, and the equipment stats screen shows the bonuses the wiki gives them, summed. Three of them (the
 * shield, the ring, the arrows) take their equipment from a family preset rather than their own entry.
 */
describe('wearing an item in every slot', () => {
    const INVENTORY_TAB = 3;
    const EQUIPMENT_TAB = 4;
    const SHOW_EQUIPMENT_STATS = (387 << 16) | 24;
    const EQUIPMENT_STATS = 465;

    // Slot, item id, name
    const WORN: Array<[slot: string, id: number, name: string]> = [
        ['head', 4089, 'Mystic hat'],
        ['back', 6568, 'Obsidian cape'],
        ['neck', 1724, 'Unholy symbol'],
        ['main_hand', 6525, 'Toktz-xil-ek'],
        ['torso', 4091, 'Mystic robe top'],
        ['off_hand', 6215, 'Broodoo shield (10)'],
        ['legs', 4093, 'Mystic robe bottom'],
        ['hands', 4095, 'Mystic gloves'],
        ['feet', 4097, 'Mystic boots'],
        ['ring', 2552, 'Ring of dueling(8)'],
        ['quiver', 5618, 'Steel arrow(p+)'],
    ];

    // The wiki database's bonuses for the eleven, added up: what the stats screen should show
    const EXPECTED_LINES = [
        'Stab: +18',
        'Slash: +50',
        'Crush: +2',
        'Magic: +50',
        'Range: -5',
        'Stab: +19',
        'Slash: +19',
        'Crush: +24',
        'Magic: +59',
        'Range: +9',
        'Strength: +39',
        'Prayer: +13',
    ];
    const STAT_LINES = [108, 109, 110, 111, 112, 113, 114, 115, 116, 117, 119, 120];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let wornIds: Record<string, number | undefined>;
    let statLines: Array<string | undefined>;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 81 });
        scene.placePlayer({
            skills: { attack: 60, strength: 60, defence: 60, ranged: 60, magic: 60, prayer: 60, hitpoints: 60 },
            inventory: WORN.map(([, id]) => id),
        });
        ({ player, time } = await scene.begin());
        const server = scene.world.findPlayer(scene.username)!;

        await player.openTab(INVENTORY_TAB);
        await time.advance(2);
        for (let slot = 0; slot < WORN.length; slot++) {
            // Wear or Wield, whichever the item offers: not always the first option (a ring of dueling's is Rub)
            const menu = await player.menuFor(`item:${slot}`);
            const offered = menu.options;
            await player.click(
                `item:${slot}`,
                offered.find(option => /^(wear|wield)$/i.test(option)),
            );
            await time.advance(1);
        }
        wornIds = Object.fromEntries(WORN.map(([slot]) => [slot, server.getEquippedItem(slot as never)?.itemId]));

        await player.openTab(EQUIPMENT_TAB);
        await time.advance(2);
        await player.click(`widget:${SHOW_EQUIPMENT_STATS}`);
        await time.advance(2);
        const screen = (await player.interfaces()).widgets.screen ?? [];
        statLines = STAT_LINES.map(child => screen.find(widget => widget.id === ((EQUIPMENT_STATS << 16) | child))?.text);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each(WORN)('wears the %s item (%s)', (slot, id) => {
        expect(wornIds[slot]).toBe(id);
    });

    it("shows the wiki's bonuses for them, added up", () => {
        expect(statLines).toEqual(EXPECTED_LINES);
    });
});

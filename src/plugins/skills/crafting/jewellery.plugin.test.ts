import type { WidgetInteractionAction } from '@engine/action/pipe/widget-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { createCombatActor } from '@plugins/combat/core/_testing';
import { Filestore } from '@runejs/filestore';
import * as data from '../../../../data/config/crafting.json';
import plugin from './jewellery.plugin';

jest.mock('@engine/config/config-handler', () => ({ findItem: () => undefined, findNpc: jest.fn() }));

const FURNACE = data.animations.oven;

/** A player at the furnace with these in their pack, who clicks a link of the gold (446) or silver (438) screen. */
const atFurnace = async (held: string[], widget: number, link: number, ticks: number): Promise<string[]> => {
    const player = createCombatActor('player');
    await player.advance(1);
    const pack = held.map(gameId);
    const seen: string[] = [];
    let tick = -1;
    Object.assign(player.actor, {
        interfaceState: { closeAllSlots: jest.fn() },
        tellsLevelsAfter: (work: () => Promise<void>) => work(),
        inventory: { has: (id: number) => pack.includes(id) },
        removeFirstItem: (id: number) => pack.splice(pack.indexOf(id), 1),
        giveItem: () => seen.push(`${tick} piece`),
        playAnimation: (id: number) => seen.push(`${Math.max(tick, 0)} ${id === FURNACE ? 'furnace' : id}`),
    });
    player.actor.skills.setLevel('crafting', 99);
    jest.spyOn(player.actor.skills, 'addExp').mockImplementation(() => undefined);
    const hook = plugin.hooks!.find(each => each.type === 'widget_interaction' && [each.widgetIds].flat().includes(widget)) as unknown as {
        handler: (action: WidgetInteractionAction) => void;
    };
    hook.handler({ player: player.actor, childId: link } as unknown as WidgetInteractionAction);
    for (tick = 0; tick < ticks; tick++) {
        await player.advance(1);
    }
    return seen;
};

/** Recorded (OSRS cap1150 t17598, gold; cap1846 t8851, silver): the furnace at 0, 2 and 5, a piece with all but the first. */
describe('casting at a furnace, from the tick the choice is played in', () => {
    const [rings] = data.jewellery.rows;

    it('makes the first gold piece two ticks on and the next three after, and stops with the bars', async () => {
        const five = rings.links.first + data.jewellery.amounts.indexOf(5);
        expect(await atFurnace([rings.mould, 'rs:gold_bar', 'rs:gold_bar'], data.jewellery.screen, five, 12)).toEqual([
            '0 furnace',
            '2 piece',
            '2 furnace',
            '5 piece',
        ]);
    });

    it('makes silver at the same rhythm', async () => {
        const [symbol] = data.silver.items;
        const five = symbol.links + data.silver.amounts.indexOf(5);
        expect(await atFurnace([symbol.mould, 'rs:silver_bar', 'rs:silver_bar'], data.silver.screen, five, 12)).toEqual([
            '0 furnace',
            '2 piece',
            '2 furnace',
            '5 piece',
        ]);
    });
});

/** What the 435's own screen 438 says on its links: "Make X", "Make 10", "Make 5" and "Make 1", for each of the eight pieces. */
it('knows every link of the silver casting screen by what it says', () => {
    const { children } = new Filestore('cache', { xteas: {} }).widgetStore.decodeWidget(data.silver.screen) as unknown as {
        children: Record<string, { hintText?: string }>;
    };
    for (const { links } of data.silver.items) {
        expect(data.silver.amounts.map((_, offset) => children[links + offset].hintText)).toEqual(
            data.silver.amounts.map(amount => `Make ${amount}`),
        );
    }
});

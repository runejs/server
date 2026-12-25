import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import { sendItems } from '@plugins/player/trade/trade';
import { linesOf } from './rules';

/** The 435's own screens for a duel, read from its cache. */
export const RULES_SCREEN = { widgetId: 107, yourStake: 98, theirStake: 99, name: 248, level: 245, worn: 211, accept: 103, status: 113 };
export const SIDE_PANEL = { widgetId: 109, containerId: 0 };
export const CONFIRM_SCREEN = {
    widgetId: 106,
    accept: 143,
    status: 133,
    before: [138, 118, 119, 126, 127],
    during: [129, 130, 131, 132, 134, 135, 136, 137, 139, 140, 141],
    yours: { nothing: 102, oneColumn: 96, twoColumns: 94 },
    theirs: { nothing: 103, oneColumn: 90, twoColumns: 95 },
};
export const VICTORY_SCREEN = { widgetId: 110, spoils: 88, title: 91, claim: 92, name: 105, level: 104 };

/** The confirm screen's one column has room for this many. */
const ONE_COLUMN_ITEMS = 10;

/** A level as the client colours it in its menus, by how much it is over or under one's own (MovedStatics.getCombatLevelColour). */
export const levelColour = (own: number, theirs: number): string => {
    const lead = own - theirs;
    const steps: [boolean, string][] = [
        [lead < -9, 'ff0000'],
        [lead < -6, 'ff3000'],
        [lead < -3, 'ff7000'],
        [lead < 0, 'ffb000'],
        [lead > 9, '00ff00'],
        [lead > 6, '40ff00'],
        [lead > 3, '80ff00'],
        [lead > 0, 'c0ff00'],
    ];
    return steps.find(([here]) => here)?.[1] ?? 'ffff00';
};

export const openRules = (player: Player, other: Player): void => {
    const { widgetId, name, level, status } = RULES_SCREEN;
    const theirs = other.skills.getCombatLevel();
    const text = (child: number, words: string): void => player.outgoingPackets.updateWidgetString(widgetId, child, words);
    text(name, other.displayName);
    text(level, `<col=${levelColour(player.skills.getCombatLevel(), theirs)}>${theirs}</col>`);
    text(status, '');
    player.interfaceState.openWidget(widgetId, { slot: 'screen', multi: true });
    player.interfaceState.openWidget(SIDE_PANEL.widgetId, { slot: 'tabarea', multi: true });
    // In the middle stands what the player has on themselves (on film: video ScCFff_tj-o, 20 July 2006, at 0:55)
    player.outgoingPackets.sendUpdateAllWidgetItems({ widgetId, containerId: RULES_SCREEN.worn }, player.equipment);
};

export const showStakes = (player: Player, inventory: (Item | null)[], own: Item[], theirs: Item[]): void => {
    const { widgetId, yourStake, theirStake } = RULES_SCREEN;
    sendItems(player, SIDE_PANEL, inventory);
    sendItems(player, { widgetId, containerId: yourStake }, own);
    sendItems(player, { widgetId, containerId: theirStake }, theirs);
};

export const openConfirm = (player: Player, rules: number, own: Item[], theirs: Item[]): void => {
    const { widgetId, before, during, status, yours, theirs: other } = CONFIRM_SCREEN;
    const text = (child: number, words: string): void => player.outgoingPackets.updateWidgetString(widgetId, child, words);
    player.interfaceState.openWidget(widgetId, { slot: 'screen' });
    const lines = linesOf(rules);
    before.forEach((child, line) => text(child, lines.before[line] ?? ''));
    during.forEach((child, line) => text(child, lines.during[line] ?? ''));
    text(status, '');
    for (const [items, list] of [
        [own, yours],
        [theirs, other],
    ] as const) {
        const inOne = items.length <= ONE_COLUMN_ITEMS;
        text(list.nothing, items.length ? '' : 'Absolutely nothing!');
        sendItems(player, { widgetId, containerId: list.oneColumn }, inOne ? items : []);
        sendItems(player, { widgetId, containerId: list.twoColumns }, inOne ? [] : items);
    }
};

export const openVictory = (player: Player, loser: { name: string; level: number }, resigned: boolean, spoils: Item[]): void => {
    const { widgetId, title, name, level } = VICTORY_SCREEN;
    const text = (child: number, words: string): void => player.outgoingPackets.updateWidgetString(widgetId, child, words);
    // Both on film: videos QggKGBAl_X8, 23 February 2007, at 0:43, and HFp6hOkiCns, 16 July 2006, at 8:40
    text(title, resigned ? 'You are victorious! Your opponent resigned!' : 'You are victorious!');
    text(name, loser.name);
    text(level, String(loser.level));
    player.interfaceState.openWidget(widgetId, { slot: 'screen' });
    sendItems(player, { widgetId, containerId: VICTORY_SCREEN.spoils }, spoils);
};

/**
 * The battle axe that shows where one may challenge (Jagex's manual, 1956): it draws the cache's sprite "overlay_duel". 105, of the same
 * size and in the same place, is a skull and crossbones.
 */
export const AXE_OVERLAY = 389;

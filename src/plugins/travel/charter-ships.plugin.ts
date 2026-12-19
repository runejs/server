import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { ButtonAction } from '@engine/action/pipe/button.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { findShop, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { fadeIn, fadeOut } from '@engine/interface/fade';
import { Emote, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import * as data from '../../../data/config/charter-ships.json';

/**
 * Charter ships: Trader Stan and his crew sail a player between the ports on the 435 cache's charter map (widget 95)
 * for a fare. A port behind a quest is refused until that quest is completed. The voyage is ours, marked: no 2006
 * account of its screen was found, so the view blacks out under the sailing jingle for as long as the Karamja boats
 * are at sea, eight ticks.
 */

interface Port {
    key: string;
    name: string;
    /** The port's button on the map, the label inside it, and the ship model inside it: a click can land on any. */
    button: number;
    label: number;
    dock: Position;
    quest?: string;
    /** What it costs to sail from this port to each other port it sails to. */
    fares: Record<string, number>;
}

const CHARTER_MAP = 95;
/** The ship model inside each port's button: children 1-9 inside buttons 19-27. */
const SHIP_MODEL_OFFSET = 18;
/** How near a dock a player must be to count as at that port. */
const PORT_RADIUS = 30;
const SAILING_JINGLE = 'rs:sailing_journey';
/** At sea as long as the Karamja boats (ship.ts's p_delay(7)): ours, see the plugin's note. */
const VOYAGE_TICKS = 8;
const COINS = 'rs:coins';
const RING_OF_CHAROS_A = 'rs:ring_of_charos_a';
const CABIN_FEVER = 'rs:cabin_fever';
const KARAMJAN_RUM = 'rs:karamjan_rum';
const SHOP = 'rs:trader_stans_trading_post';
export const CHARTER_CREW = [
    'rs:trader_stan',
    'rs:trader_crewmember',
    'rs:trader_crewmember:4652',
    'rs:trader_crewmember:4653',
    'rs:trader_crewmember:4654',
    'rs:trader_crewmember:4655',
    'rs:trader_crewmember:4656',
];

export const PORTS: readonly Port[] = Object.entries(data.ports).map(([key, port]) => ({
    key,
    name: port.name,
    button: port.button,
    label: port.label,
    dock: new Position(port.dock.x, port.dock.y, port.dock.level),
    quest: 'quest' in port ? (port.quest as string) : undefined,
    fares: port.fares as Record<string, number>,
}));

/** The port the player stands at: the nearest dock within PORT_RADIUS, if any. */
export const portAt = (position: Position): Port | undefined => {
    const distance = (port: Port) => Math.max(Math.abs(port.dock.x - position.x), Math.abs(port.dock.y - position.y));
    return PORTS.filter(port => port.dock.level === position.level && distance(port) <= PORT_RADIUS).sort(
        (a, b) => distance(a) - distance(b),
    )[0];
};

const completed = (player: Player, questId: string): boolean => questStageReached(questProgressOf(player, questId), 'complete');

/** The fare from one port to another for this player: halved for Cabin Fever, halved again for a ring of charos (a). */
export const fareFor = (player: Player, from: Port, to: Port): number | undefined => {
    let fare = from.fares[to.key];
    if (fare === undefined) {
        return undefined;
    }
    if (completed(player, CABIN_FEVER)) {
        fare = Math.floor(fare / 2);
    }
    if (player.isItemEquipped(gameId(RING_OF_CHAROS_A))) {
        fare = Math.floor(fare / 2);
    }
    return fare;
};

/** Opens the map with the player's own port taken off it, and the ports not sailed to from here. */
const openMap = (player: Player): void => {
    const here = portAt(player.position);
    player.interfaceState.openWidget(CHARTER_MAP, { slot: 'screen' });
    for (const port of PORTS) {
        const shown = !here || (port !== here && here.fares[port.key] !== undefined);
        player.outgoingPackets.toggleWidgetVisibility(CHARTER_MAP, port.button, !shown);
    }
};

const takeCoins = (player: Player, amount: number): boolean => {
    const slot = player.inventory.findIndex(gameId(COINS));
    const stack = player.inventory.items[slot];
    if (!stack || stack.amount < amount) {
        return false;
    }
    player.inventory.remove(slot, false);
    if (stack.amount > amount) {
        player.inventory.set(slot, { itemId: stack.itemId, amount: stack.amount - amount }, false);
    }
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
    return true;
};

const sail = async (player: Player, to: Port, fare: number): Promise<void> => {
    if (!takeCoins(player, fare)) {
        await dialogue([player], [text => `You don't have enough coins to charter this ship.`]);
        return;
    }
    player.sendMessage(`You pay ${fare.toLocaleString('en-US')} coins and sail to ${to.name}.`);
    player.music.jingle(SAILING_JINGLE);
    await fadeOut(player);
    try {
        await player.delayManager.scriptDelay(VOYAGE_TICKS);
    } catch {
        // Left the world at sea: back where they boarded, their fare spent as it would be on any ship
        return;
    }
    player.teleport(to.dock);
    await fadeIn(player);
    player.sendMessage(`The ship arrives at ${to.name}.`);
};

/** A port picked on the map: refused, or offered at its fare. */
const pick = async (player: Player, to: Port): Promise<void> => {
    player.interfaceState.closeAllSlots();
    const from = portAt(player.position);
    if (from === to) {
        player.sendMessage(`You are already at ${to.name}.`);
        return;
    }
    const fare = from && fareFor(player, from, to);
    if (!from || fare === undefined) {
        player.sendMessage("The crew won't sail there from here.");
        return;
    }
    if (to.quest && !completed(player, to.quest)) {
        await dialogue([player], [text => `You can't charter a ship to ${to.name} yet.`]);
        return;
    }
    // OSRS: the crew will not carry Karamjan rum (marked)
    if (player.inventory.has(gameId(KARAMJAN_RUM))) {
        await dialogue([player], [text => "The crew won't take you anywhere while you're trying to smuggle that rum."]);
        return;
    }
    let choice: 'okay' | 'again' | undefined;
    await dialogue(
        [player],
        [
            text => `Sailing to ${to.name} costs ${fare} coins.`,
            options => ['Okay', [execute(() => (choice = 'okay'))], 'Choose again', [execute(() => (choice = 'again'))], 'Cancel', []],
        ],
    );
    if (choice === 'okay') {
        await sail(player, to, fare);
    } else if (choice === 'again') {
        openMap(player);
    }
};

const portClicked = ({ player, buttonId }: ButtonAction): void => {
    const port = PORTS.find(candidate => [candidate.button, candidate.label, candidate.button - SHIP_MODEL_OFFSET].includes(buttonId));
    if (port) {
        void pick(player, port);
    }
};

const openShop = ({ player }: NpcInteractionAction): void => {
    findShop(SHOP)?.open(player);
};

/** Our lines, marked: the OSRS crew's conversation in short (who they are, a charter, the shop). */
const talk = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const crew = { npc: npc as Npc, key: 'crew' };
    let next: 'charter' | 'shop' | undefined;
    const offer = (options: unknown) => [
        'Yes, I would like to charter a ship.',
        [execute(() => (next = 'charter'))],
        "I'd like to see your wares.",
        [execute(() => (next = 'shop'))],
        'No thanks.',
        [],
    ];
    await dialogue(
        [player, crew],
        [
            crew => [Emote.GENERIC, 'Can I help you?'],
            options => [
                'Yes, who are you?',
                [
                    player => [Emote.GENERIC, 'Yes, who are you?'],
                    crew => [
                        Emote.HAPPY,
                        "We sail for Trader Stan, with one of the largest trading fleets on the seas. If the price is right, we'll charter you a ship to wherever we trade.",
                    ],
                    offer,
                ],
                'Yes, I would like to charter a ship.',
                [execute(() => (next = 'charter'))],
                'No thanks.',
                [],
            ],
        ],
    );
    if (next === 'charter') {
        await dialogue([player, crew], [crew => [Emote.GENERIC, 'Where would you like to go?']]);
        openMap(player);
    } else if (next === 'shop') {
        findShop(SHOP)?.open(player);
    }
};

export default {
    pluginId: 'rs:charter_ships',
    hooks: [
        { type: 'npc_interaction', npcs: CHARTER_CREW, options: 'talk-to', walkTo: true, handler: talk },
        { type: 'npc_interaction', npcs: CHARTER_CREW, options: 'trade', walkTo: true, handler: openShop },
        { type: 'npc_interaction', npcs: CHARTER_CREW, options: 'charter', walkTo: true, handler: ({ player }) => openMap(player) },
        { type: 'button', widgetId: CHARTER_MAP, handler: portClicked },
    ],
};

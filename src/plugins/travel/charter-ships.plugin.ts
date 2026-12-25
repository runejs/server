import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { ButtonAction } from '@engine/action/pipe/button.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findShop, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { setDarkness } from '@engine/interface/fade';
import { activeWorld } from '@engine/world';
import { Emote, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import * as data from '../../../data/config/charter-ships.json';

/**
 * Charter ships: Trader Stan and his crew sail a player between the ports on the 435 cache's charter map (widget 95)
 * for a fare (Jagex's Knowledge Base of 2007). A port behind a quest is refused until that quest is completed.
 *
 * The voyage is modern OSRS's, marked: the 435 cache has no journey screen for most charter routes (widget 299 draws
 * only the old Karamja boats' ports), and OSRS, recorded twice by rune-js-research, plays the short sailing jingle and
 * fades to black as the player confirms, takes the fare and lands them two ticks later, and has faded back in by the
 * fifth.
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
const SAILING_JINGLE = 'rs:sailing_journey_short';
/**
 * The voyage tick by tick, as OSRS has it: the darkness each tick shows (fade.ts's levels, 4 black), and the tick the
 * player lands on, in the dark.
 */
// UNVERIFIED (NS-3): that a fade stands for the voyage is OSRS's. The 2007 wiki has a map with a moving ship for "all
// nautical travel", but the 435 cache's ship map has no charter ports. A 2006-07 video of a charter would settle it.
const VOYAGE_DARKNESS = [1, 3, 4, 3, 1, 0] as const;
const LANDING_TICK = 2;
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

/** The port the player stands at: the nearest dock within PORT_RADIUS, if any, on the quay or the ship's deck. */
export const portAt = (position: Position): Port | undefined => {
    const distance = (port: Port) => Math.max(Math.abs(port.dock.x - position.x), Math.abs(port.dock.y - position.y));
    return PORTS.filter(port => distance(port) <= PORT_RADIUS).sort((a, b) => distance(a) - distance(b))[0];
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
    player.music.jingle(SAILING_JINGLE);
    // The fare is paid: whoever leaves the world on the way has landed when they come back
    const lands = evenIfTheyLeave(player, () => player.teleport(to.dock));
    for (const [tick, darkness] of VOYAGE_DARKNESS.entries()) {
        setDarkness(player, darkness);
        if (tick === LANDING_TICK) {
            player.sendMessage(`You pay ${fare.toLocaleString('en-US')} coins and sail to ${to.name}.`);
            lands();
        }
        if (tick === VOYAGE_DARKNESS.length - 1) {
            break;
        }
        // On the world's clock, as fade.ts paces a fade: a delay run from the dialogue would hold a tick more
        await activeWorld.ticks(1);
        if (!activeWorld.playerOnline(player)) {
            return;
        }
    }
};

/**
 * A port picked on the map: refused, or offered at its fare.
 *
 * UNVERIFIED (SA-1): the four refusals are our own words (already there, no sailing between the two, the port's quest,
 * and too few coins). No source has any. A video of 2005-07 with one of them would settle it.
 */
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
    let choice: 'okay' | 'again' | undefined;
    await dialogue(
        [player],
        [
            text => `Sailing to ${to.name} costs ${fare.toLocaleString('en-US')} coins.`,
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

/**
 * Karamjan rum stops a charter before the map opens, in the crew's words, as OSRS records it at Musa Point (cap1863):
 * on Charter at once, and after "Where would you like to go?" on Talk-to. No 2006 source has the rule; OSRS's is it.
 */
const refusesRum = async (player: Player, npc: Npc): Promise<boolean> => {
    if (!player.inventory.has(gameId(KARAMJAN_RUM))) {
        return false;
    }
    await dialogue(
        [player, { npc, key: 'crew' }],
        [crew => [Emote.GENERIC, "Sorry, we can't take you anywhere if you are trying to smuggle that rum."]],
    );
    return true;
};

const charter = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    if (!(await refusesRum(player, npc as Npc))) {
        openMap(player);
    }
};

/**
 * The crew's talk, as OSRS records it (cap1098 t10815-10823, cap1863 t5640-5644), each head with its recorded
 * animation. The recording of "who are you?" ends with the ports line, so the talk does too. The charter path's two
 * heads are not in the r227 transcript: the crew's recorded neutral one (GENERIC) is used for them.
 */
const talk = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const crew = { npc: npc as Npc, key: 'crew' };
    let next: 'charter' | 'shop' | undefined;
    await dialogue(
        [player, crew],
        [
            crew => [Emote.POMPOUS, 'Can I help you?'],
            options => [
                'Yes, who are you?',
                [
                    player => [Emote.POMPOUS, 'Yes, who are you?'],
                    crew => [
                        Emote.HAPPY,
                        "I'm one of Trader Stan's crew. We are all part of one of the largest fleet of trading and sailing vessels to ever sail the seas.",
                    ],
                    crew => [
                        Emote.GENERIC,
                        'If you want to get to a port in a hurry, then you can charter one of our ships to take you there, if the price is right...',
                    ],
                    player => [Emote.POMPOUS, 'So, where exactly can I go with your ships?'],
                    crew => [
                        Emote.GENERIC,
                        'We run ships all over the place. Port Sarim, Catherby, Brimhaven, Musa Point and Port Khazard are just a few of our many destinations!',
                    ],
                ],
                'Yes, I would like to charter a ship.',
                [
                    player => [Emote.GENERIC, 'Yes, I would like to charter a ship.'],
                    crew => [Emote.GENERIC, 'Certainly, sir. Where would you like to go?'],
                    execute(() => (next = 'charter')),
                ],
                "Yes, let's see what you're trading.",
                [execute(() => (next = 'shop'))],
                'No thanks.',
                [player => [Emote.GENERIC, 'No thanks.']],
            ],
        ],
    );
    if (next === 'charter') {
        if (!(await refusesRum(player, npc as Npc))) {
            openMap(player);
        }
    } else if (next === 'shop') {
        findShop(SHOP)?.open(player);
    }
};

/**
 * A charter ship's disembarking gangplank (the _off one of each port's pair, 17393-17409 odd): from the deck beside it,
 * the player is put three tiles on, ashore, two ticks after arriving, as OSRS records it at Port Tyras (cap3276
 * t8163-8166). The boarding planks (_on) are not recorded: needs-source, left alone.
 */
const disembark: objectInteractionActionHandler = async ({ player, position }) => {
    const dx = Math.sign(position.x - player.position.x);
    const dy = Math.sign(position.y - player.position.y);
    if ((dx !== 0) === (dy !== 0)) {
        return;
    }
    try {
        await player.delayManager.scriptDelay(0);
    } catch {
        return;
    }
    const { x, y } = player.position;
    player.teleport(new Position(x + 3 * dx, y + 3 * dy, 0));
};
const DISEMBARK_PLANKS = [17393, 17395, 17397, 17399, 17401, 17403, 17405, 17407, 17409].map(id => `rs:object/${id}`);

export default {
    pluginId: 'rs:charter_ships',
    hooks: [
        { type: 'npc_interaction', npcs: CHARTER_CREW, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
        { type: 'npc_interaction', npcs: CHARTER_CREW, options: 'trade', walkTo: true, handler: openShop },
        { type: 'npc_interaction', npcs: CHARTER_CREW, options: 'charter', walkTo: true, handler: charter },
        { type: 'object_interaction', objectIds: DISEMBARK_PLANKS, options: 'cross', walkTo: true, handler: disembark },
        { type: 'button', widgetId: CHARTER_MAP, handler: portClicked },
    ],
};

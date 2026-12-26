import type { AreaEnterAction } from '@engine/action/pipe/area-enter.action';
import type { AreaLeaveAction } from '@engine/action/pipe/area-leave.action';
import type { ButtonAction } from '@engine/action/pipe/button.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { Emote, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { closeSkillcapeSale, isMaster } from '@plugins/items/capes/skillcape-sale';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import * as data from '../../../../data/config/agility/brimhaven-arena.json';
import { changePlanks, clockBetween, raiseTimedBlades } from './brimhaven-arena-traps.plugin';

/**
 * Brimhaven's Agility Arena, as Lost City's 377 scripts (May 2006) run it: Cap'n Izzy No-Beard takes the 200 coin
 * entrance fee, a flashing arrow moves to one of 24 ticket pillars every 98 ticks for everyone, and tagging the arrow's
 * pillar twice or more in a row earns a ticket each time; Pirate Jackie the Fruit exchanges tickets for Agility
 * experience or items. The obstacles and traps between the pillars are their own plugin's.
 */

const CLERK = 'rs:cap_n_izzy_no_beard';
const TRADER = 'rs:pirate_jackie_the_fruit';
/** Izzy's parrot, who speaks first (the 435 cache's Parrot, the head OSRS shows for it). */
const PARROT = 4535;
const TICKET = 'rs:agility_arena_ticket';
const COINS = 'rs:coins';
const EXCHANGE = 6;
const OVERLAY = 5;
/** The arena's varp (the 435 cache's number; Lost City's agilityarena_varbit), its bits as 377 has them. */
const ARENA_VARP = 309;
const Bit = { TAGGED: 0, PAID: 1, ELIGIBLE: 2, FIRST_TAGGED: 3 } as const;
const AGILITY_COMPLETE = 'rs:agility_complete';
/** The hint icon over a tile's centre, how high above it. */
const HINT_CENTRE = 2;
const HINT_HEIGHT = 60;
/**
 * Lost City has 10, and 100 for the arrow and the planks; OSRS records 7 (343 of 352 risings) and 98, fourteen of them, the same in 2024
 * (cap75, cap1863, revision 227) as in 2026 (cap1102, 237).
 */
const TIMED_BLADE_TICKS = 7;

const PILLARS = data.pillars.map(([x, y, level]) => new Position(x, y, level));
const ARENA = data.arena;

/** Where the arrow points, for everyone: moved by the loop the clerk starts. */
let pillar = 0;

const bits = (player: Player): number => (player.savedMetadata.agilityArena as number | undefined) ?? 0;
const has = (player: Player, bit: number): boolean => (bits(player) & (1 << bit)) !== 0;
const set = (player: Player, bit: number, on: boolean): void => {
    const value = on ? bits(player) | (1 << bit) : bits(player) & ~(1 << bit);
    player.savedMetadata.agilityArena = value;
    player.outgoingPackets.updateClientConfig(ARENA_VARP, value);
};

/**
 * In the arena's map square, whatever the level: the pit a fall drops a player into is part of it. Lost City 377 keys
 * the arena's mapzone as 0_43_149 though the arena stands on level 3, so the zone is the square's, not a level's.
 */
const inArena = (player: Player): boolean => {
    const { x, y } = player.position;
    return x >= ARENA.x && x < ARENA.x + ARENA.w && y >= ARENA.y && y < ARENA.y + ARENA.h;
};

const pointAtPillar = (player: Player): void => {
    player.outgoingPackets.showHintIcon(HINT_CENTRE, PILLARS[pillar], HINT_HEIGHT);
};

/** In the arena: the lights on, a fresh run of pillars, the arrow (Lost City's ~add_agilityarena_timer). */
const enterArena = (player: Player): void => {
    set(player, Bit.ELIGIBLE, false);
    set(player, Bit.FIRST_TAGGED, false);
    set(player, Bit.TAGGED, false);
    player.interfaceState.openScreenOverlayWidget(OVERLAY);
    pointAtPillar(player);
};

/** Out of it: the lights off and the fee spent (~clear_agilityarena_timer clears bits 0 to 3). */
const leaveArena = (player: Player): void => {
    player.interfaceState.closeScreenOverlayWidget(OVERLAY);
    player.outgoingPackets.hideHintIcon();
    for (const bit of [Bit.TAGGED, Bit.PAID, Bit.ELIGIBLE, Bit.FIRST_TAGGED]) {
        set(player, bit, false);
    }
};

/** The arrow moves on: a pillar left untagged breaks the run (377's timer agilityarena_pillar). */
const pillarMoved = (): void => {
    for (const player of activeWorld.playerList) {
        if (!player || !inArena(player)) {
            continue;
        }
        if (!has(player, Bit.TAGGED)) {
            set(player, Bit.ELIGIBLE, false);
            set(player, Bit.FIRST_TAGGED, false);
        }
        set(player, Bit.TAGGED, false);
        pointAtPillar(player);
    }
};

/** Points the arrow at a pillar, as the arena's clock does every 98 ticks. */
export const movePillar = (index: number): void => {
    pillar = index;
    pillarMoved();
};

/** The pillar the arrow points at. */
export const currentPillar = (): Position => PILLARS[pillar];

/** The arena's clock, kept by Cap'n Izzy for as long as he stands (377's ai_timer on the clerk). */
let clockRunning = false;
const keepTime = async (clerk: Npc): Promise<void> => {
    if (clockRunning) {
        return;
    }
    clockRunning = true;
    try {
        // Every 7 ticks the timed blades rise; every 98 the arrow moves on and the plank bridges change
        for (let tick = 0; clerk.exists; tick += TIMED_BLADE_TICKS) {
            if (tick % data.pillarMoveTicks === 0) {
                movePillar(clockBetween(0, PILLARS.length - 1));
                changePlanks();
            }
            raiseTimedBlades();
            await activeWorld.ticks(TIMED_BLADE_TICKS);
        }
    } finally {
        clockRunning = false;
    }
};

const tagPillar = async ({ player, position }: ObjectInteractionAction): Promise<void> => {
    if (!PILLARS[pillar].equals(position)) {
        player.sendMessage('You can only get a ticket when the flashing arrow is above the pillar.');
        return;
    }
    if (has(player, Bit.TAGGED)) {
        if (has(player, Bit.FIRST_TAGGED)) {
            player.sendMessage('You get tickets by tagging more than one pillar in a row, tag the next');
            player.sendMessage('pillar!');
            return;
        }
        player.sendMessage('You can only get one ticket at a time, wait till the arrow moves again.');
        return;
    }
    set(player, Bit.TAGGED, true);
    if (!has(player, Bit.ELIGIBLE)) {
        set(player, Bit.ELIGIBLE, true);
        set(player, Bit.FIRST_TAGGED, true);
        player.sendMessage('You get tickets by tagging more than one pillar in a row, tag the next');
        player.sendMessage('pillar!');
        await dialogue(
            [player],
            [text => 'You get tickets by tagging more than one pillar in a row. @red@Tag the @red@next pillar for a ticket!'],
        );
        return;
    }
    set(player, Bit.FIRST_TAGGED, false);
    player.music.jingle(AGILITY_COMPLETE);
    giveOrDrop(player, { itemId: gameId(TICKET), amount: 1 });
    player.sendMessage('You have received an Agility Arena Ticket!');
    await dialogue([player], [item => [gameId(TICKET), 'You have received an Agility Arena Ticket!']]);
};

const takeCoins = (player: Player, amount: number): boolean => {
    if (player.inventory.amount(gameId(COINS)) < amount) {
        return false;
    }
    const slot = player.inventory.findIndex(gameId(COINS));
    const stack = player.inventory.items[slot]!;
    player.inventory.remove(slot, false);
    if (stack.amount > amount) {
        player.inventory.set(slot, { itemId: stack.itemId, amount: stack.amount - amount }, false);
    }
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
    return true;
};

const payFee = (player: Player): void => {
    set(player, Bit.PAID, true);
    takeCoins(player, data.fee);
};

/** Word for word on film, 11 June 2007 (yhYNW-cNZ68, 2:58); the faces are recorded (OSRS cap3366). */
const sellCape = async (player: Player, npc: Npc): Promise<void> => {
    let pays = false;
    await dialogue(
        [player, { npc, key: 'izzy' }],
        [
            player => [Emote.POMPOUS, 'May I buy a Skillcape of Agility, please?'],
            izzy => [Emote.GENERIC, "Most certainly, I think it'll really suit you. All that remains to be done is pay me 99000 gold!"],
            options => [
                "I'm afraid I can't afford that.",
                [
                    // UNVERIFIED (MR-36): his answer is the OSRS wiki's, and both faces are ours
                    player => [Emote.SAD, "I'm afraid I can't afford that."],
                    izzy => [
                        Emote.GENERIC,
                        "So sad, too bad. Go and pickpocket some wealthy people and come back here once you're richer.",
                    ],
                ],
                'Certainly, here you go.',
                [player => [Emote.HAPPY, 'Certainly, here you go.'], execute(() => (pays = true))],
            ],
        ],
    );
    if (pays) {
        await closeSkillcapeSale(player, npc, {
            skill: 'agility',
            hood: 'rs:agility_hood',
            farewell: 'Excellent! That cape really does suit you.',
        });
    }
};

const clerkTalk = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const izzy = { npc, key: 'izzy' };
    let choice: 'place' | 'do' | 'use' | 'cape' | 'bye' | null = null;
    const master = isMaster(player, 'agility');
    const ask = (options: unknown) => [
        'What is this place?',
        [execute(() => (choice = 'place'))],
        'What do I do in the arena?',
        [execute(() => (choice = 'do'))],
        "I'd like to use the Agility Arena, please.",
        [execute(() => (choice = 'use'))],
        master ? 'Is it true you sell Skillcapes of Agility?' : 'Can you tell me a bit about the Skillcape of Agility, please?',
        [execute(() => (choice = 'cape'))],
        'See you later.',
        [execute(() => (choice = 'bye'))],
    ];
    await dialogue([player, izzy], [player => [Emote.HAPPY, "Ahoy Cap'n!"], izzy => [Emote.HAPPY, 'Ahoy there!'], ask]);
    while (choice) {
        const asked: string = choice;
        choice = null;
        if (asked === 'place') {
            await dialogue(
                [player, izzy],
                [
                    player => [Emote.WONDERING, 'What is this place?'],
                    izzy => [Emote.HAPPY, 'This, me hearty, is the entrance to the Brimhaven Agility Arena!'],
                    izzy => [Emote.HAPPY, 'I were diggin for buried treasure when I found it! Amazed I was! It was a sight to behold!'],
                    izzy => [Emote.HAPPY, "It were the biggest thing I'd ever seen! It must've been at least a league from side to side!"],
                    izzy => [Emote.HAPPY, 'It made me list, I were that excited!'],
                    izzy => [
                        Emote.HAPPY,
                        "I'd found a huge cave with all these platforms. I reckon it be an ancient civilisation that made it. I had to be mighty careful as there was these traps everywhere! Dangerous it was!",
                    ],
                    izzy => [Emote.HAPPY, 'Entrance is only 200 coins!'],
                    ask,
                ],
            );
        } else if (asked === 'do') {
            await dialogue(
                [player, izzy],
                [
                    player => [Emote.WONDERING, 'What do I do in the arena?'],
                    izzy => [
                        Emote.GENERIC,
                        "Well, me hearty, it's simple. Ye can cross between two platforms by using the traps or obstacles strung across 'em. Try and make your way to the pillar that is indicated by the flashing arrow.",
                    ],
                    izzy => [
                        Emote.GENERIC,
                        "Ye receive tickets for tagging more than one pillar in a row. So ye won't get a ticket from the first pillar but ye will for every platform ye tag in a row after that.",
                    ],
                    izzy => [
                        Emote.GENERIC,
                        "If ye miss a platform ye will miss out on the next ticket so try and get every platform you can! When ye be done, take the tickets to Jackie over there and she'll exchange them for more stuff!",
                    ],
                    player => [Emote.HAPPY, 'Thanks!'],
                    ask,
                ],
            );
        } else if (asked === 'use') {
            await useArena(player, npc);
        } else if (asked === 'cape' && master) {
            await sellCape(player, npc);
        } else if (asked === 'cape') {
            await dialogue(
                [player, izzy],
                [
                    // UNVERIFIED (MR-36): what he says below level 99 is the OSRS wiki's, less the clause about the cape's later perk, and
                    // its faces ours. A film of 2006-07 would settle it
                    player => [Emote.POMPOUS, 'Can you tell me a bit about the Skillcape of Agility, please?'],
                    izzy => [
                        Emote.HAPPY,
                        'Aye, to be sure! The Skillcape of Agility be the symbol of the master of dexterity! One who wears it can climb like a cat, run like the wind and jump like...err, well, jump like a jumping thing!',
                    ],
                    izzy => [Emote.GENERIC, "Now, be there anything else ye'd like to know?"],
                    ask,
                ],
            );
        } else {
            await dialogue([player, izzy], [player => [Emote.GENERIC, 'See you later.']]);
        }
    }
};

const useArena = async (player: Player, npc: Npc): Promise<void> => {
    const izzy = { npc, key: 'izzy' };
    await dialogue([player, izzy], [player => [Emote.GENERIC, "I'd like to use the Agility Arena, please."]]);
    if (has(player, Bit.PAID)) {
        await dialogue([player, izzy], [izzy => [Emote.LAUGH, "Ye've already paid, so down ye goes..."]]);
        return;
    }
    await dialogue(
        [player, izzy],
        [
            izzy => [Emote.GENERIC, 'Aye, entrance be 200 coins.'],
            izzy => [Emote.SHOCKED, 'A word of warning me hearty! There are dangerous traps down there!'],
        ],
    );
    if (player.inventory.amount(gameId(COINS)) < data.fee) {
        await dialogue(
            [player, izzy],
            [player => [Emote.GENERIC, "I don't have the money on me at the moment."], izzy => [Emote.ANGRY, 'No coins, no entrance!']],
        );
        return;
    }
    let pays = false;
    await dialogue(
        [player, izzy],
        [options => ["Okay, here's 200 coins.", [execute(() => (pays = true))], 'Never mind.', [player => [Emote.GENERIC, 'Never mind.']]]],
    );
    if (!pays) {
        return;
    }
    await dialogue([player, izzy], [player => [Emote.GENERIC, "Okay, here's 200 coins."]]);
    payFee(player);
    player.sendMessage("You give Cap'n Izzy 200 coins.");
    await dialogue(
        [player, izzy],
        [item => [gameId(COINS), "You give Cap'n Izzy 200 coins."], izzy => [Emote.HAPPY, 'May the wind be in ye sails!']],
    );
};

const clerkPay = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    if (has(player, Bit.PAID)) {
        await dialogue([player, { npc, key: 'izzy' }], [izzy => [Emote.LAUGH, "Avast there, ye've already paid!"]]);
        return;
    }
    if (player.inventory.amount(gameId(COINS)) < data.fee) {
        player.sendMessage("You don't have the 200 coin entrance fee.");
        return;
    }
    payFee(player);
    player.sendMessage("You give Cap'n Izzy the 200 coin entrance fee.");
    await dialogue([player], [item => [gameId(COINS), "You give Cap'n Izzy the 200 coin entrance fee."]]);
};

const ladderDown = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (!has(player, Bit.PAID)) {
        const clerk = activeWorld.npcList.find(
            (npc): npc is Npc => !!npc && npc.key === CLERK && npc.instanceId === player.instance.instanceId,
        );
        if (clerk) {
            // As OSRS records it: Izzy's parrot first, then Izzy (Lost City 377 has only Izzy's line). The parrot's
            // head is the 435 cache's Parrot (4535, the OSRS head's own); its head animation is OSRS's 9, which in 2006
            // was another animation (duck_death), so the head is shown still.
            // UNVERIFIED (CW-3): still for want of its animation. A 2005-07 video of the unpaid ladder would settle it.
            await dialogue(
                [player, { npc: PARROT, key: 'parrot' }, { npc: clerk, key: 'izzy' }],
                [parrot => [Emote.NONE, "Clap 'em in irons!"], izzy => [Emote.ANGRY, 'Ahoy there! Pay up first!']],
            );
        }
        return;
    }
    player.playAnimation(827);
    await activeWorld.ticks(2);
    player.teleport(new Position(data.down[0], data.down[1], data.down[2]));
};

const ladderUp = async ({ player }: ObjectInteractionAction): Promise<void> => {
    player.playAnimation(828);
    await activeWorld.ticks(2);
    player.teleport(new Position(data.up[0], data.up[1], data.up[2]));
};

const traderTalk = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const jackie = { npc, key: 'jackie' };
    let choice: string | null = null;
    const ask = (options: unknown) => [
        'What is this place?',
        [execute(() => (choice = 'place'))],
        'What do you do?',
        [execute(() => (choice = 'do'))],
        "I'd like to trade in my tickets, please.",
        [execute(() => (choice = 'tickets'))],
        'What potions do these new herbs make?',
        [execute(() => (choice = 'potions'))],
        'See you later.',
        [execute(() => (choice = 'bye'))],
    ];
    await dialogue([player, jackie], [jackie => [Emote.HAPPY, 'Ahoy!'], ask]);
    while (choice) {
        const asked: string = choice;
        choice = null;
        if (asked === 'place') {
            await dialogue(
                [player, jackie],
                [
                    player => [Emote.WONDERING, 'What is this place?'],
                    jackie => [Emote.HAPPY, 'Welcome to the Brimhaven Agility Arena!'],
                    jackie => [Emote.GENERIC, "If ye want to know more talk to Cap'n Izzy, he found it!"],
                    ask,
                ],
            );
        } else if (asked === 'do') {
            await dialogue(
                [player, jackie],
                [
                    player => [Emote.GENERIC, 'What do you do?'],
                    jackie => [
                        Emote.GENERIC,
                        "I be the Jack o' Tickets. I exchange the tickets ye collect in the Agility Arena for more stuff. Ye can obtain more agility experience or some items ye won't find anywhere else!",
                    ],
                    player => [Emote.HAPPY, 'Sounds good!'],
                    ask,
                ],
            );
        } else if (asked === 'tickets') {
            await dialogue(
                [player, jackie],
                [
                    player => [Emote.GENERIC, "I'd like to trade in my tickets, please."],
                    jackie => [Emote.GENERIC, 'Aye, ye be on the right tack.'],
                ],
            );
            openExchange(player);
        } else if (asked === 'potions') {
            await dialogue(
                [player, jackie],
                [
                    player => [Emote.GENERIC, 'What potions do these new herbs make?'],
                    jackie => [Emote.GENERIC, 'I be no herbalist but I were given the recipes to go with these herbs...'],
                    item => [gameId('rs:toadflax'), 'Toadflax + toad legs = Agility potion'],
                    item => [gameId('rs:snapdragon'), "Snapdragon + red spiders' eggs = Super restore potion."],
                    player => [Emote.HAPPY, 'Thanks!'],
                    ask,
                ],
            );
        } else {
            await dialogue([player, jackie], [player => [Emote.GENERIC, 'See you later.']]);
        }
    }
};

const openExchange = (player: Player): void => {
    player.interfaceState.openWidget(EXCHANGE, { slot: 'screen' });
};

/** A button on the exchange: tickets for Agility experience or an item (377's agilityarena_buy_xp, _buy_item). */
const exchange = ({ player, buttonId }: ButtonAction): void => {
    const name = (data.buttons as Record<string, string>)[String(buttonId)];
    const offer = name ? (data.exchange as Record<string, { tickets: number; xp?: number; item?: string }>)[name] : undefined;
    if (!offer) {
        return;
    }
    if (player.inventory.amount(gameId(TICKET)) < offer.tickets) {
        player.sendMessage(`You'd need ${offer.tickets} Agility Arena Ticket${offer.tickets === 1 ? '' : 's'} to buy that.`);
        return;
    }
    let left = offer.tickets;
    while (left > 0) {
        const slot = player.inventory.findIndex(gameId(TICKET));
        const stack = player.inventory.items[slot]!;
        player.inventory.remove(slot, false);
        if (stack.amount > left) {
            player.inventory.set(slot, { itemId: stack.itemId, amount: stack.amount - left }, false);
        }
        left -= Math.min(left, stack.amount);
    }
    if (offer.xp) {
        player.skills.addExp('agility', offer.xp);
        player.sendMessage('You have been granted some Agility experience!');
    } else if (offer.item) {
        giveOrDrop(player, { itemId: gameId(offer.item), amount: 1 });
    }
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
};

const hook = (objectIds: string | string[], options: string, handler: (action: ObjectInteractionAction) => unknown) => ({
    type: 'object_interaction',
    objectIds,
    options,
    walkTo: true,
    handler,
});

export default {
    pluginId: 'rs:agility_brimhaven_arena',
    hooks: [
        { type: 'npc_init', npcs: CLERK, handler: ({ npc }: { npc: Npc }) => void keepTime(npc) },
        { type: 'npc_interaction', npcs: CLERK, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: clerkTalk },
        { type: 'npc_interaction', npcs: CLERK, options: 'pay', walkTo: true, handler: clerkPay },
        { type: 'npc_interaction', npcs: TRADER, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: traderTalk },
        {
            type: 'npc_interaction',
            npcs: TRADER,
            options: 'trade',
            walkTo: true,
            handler: ({ player }: NpcInteractionAction) => openExchange(player),
        },
        { type: 'button', widgetId: EXCHANGE, handler: exchange },
        hook('rs:object/3617', 'climb-down', ladderDown),
        hook('rs:object/3618', 'climb-up', ladderUp),
        hook(['rs:object/3608', 'rs:object/3581'], 'tag', tagPillar),
        { type: 'area_enter', areas: ARENA, handler: ({ player }: AreaEnterAction) => enterArena(player) },
        { type: 'area_leave', areas: ARENA, handler: ({ player }: AreaLeaveAction) => leaveArena(player) },
    ],
};

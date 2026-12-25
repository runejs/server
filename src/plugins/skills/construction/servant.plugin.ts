import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import { askAmount } from '@engine/world/actor/player/item-amount';
import type { Player } from '@engine/world/actor/player/player';
import { fromNote } from '@engine/world/items/item';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { PLANK_TYPES } from '@plugins/npcs/varrock/sawmill.constants';
import { depositToBank, removeFromContainer } from '@plugins/objects/bank/bank.plugin';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins, takeItems } from '@plugins/travel/fare';
import { type Home, homeOf, ownHomeOf } from './home';
import { type HiredServant, kindOf, planeOf } from './owned-house';
import { piecesOf } from './rooms';
import { MATERIALS, SERVANTS, type Servant, TRIPS_A_WAGE, forWhom, servantOf, servantsRoom } from './servants';
import { talkInTheGuild } from './servants-guild.plugin';
import { showHired } from './servants-guild.plugin';
import { arrivalIn, watchHouses } from './visits';

/**
 * A servant at work in a house: to the bank and the sawmill and back with what was asked for, at the portal to greet guests, paid now and then, and let
 * go (Jagex's manual, article 2576, 2 November 2006; the numbers and the words: servants.ts).
 *
 * What they carry is in the house's own save from the moment it leaves the bank or the pack, so nothing is lost with a trip that is cut short: "Any items
 * that the servant is holding will be deposited in the bank if the player leaves the house or if the servant is fired" (the OSRS wiki's Servant).
 *
 * UNVERIFIED (MF-138): that they are fetched a tick's walk away and come back beside their employer, and follow them while they have something for
 * them, is that wiki's; where they stand meanwhile is ours. A film of 2006-07 of one sent out would settle them.
 *
 * Not here: tea, dinner and drinks, of which no source shows how they are served.
 */
const BOW = 858;
const PAGE = 4;
const SERVANT_KEYS = SERVANTS.map(({ npc }) => npc);
/** Who touches no bones. */
const DEMON = 'demon_butler';
/** 2009scape's, for Rick and the maid. */
const CANNOT_MILL = 'I am unable to travel to the sawmill for you.';

/** The servant in each house, while they are in it. */
const inside = new WeakMap<Home, Npc>();
const atWork = (home: Home): { hired: HiredServant; servant: Servant } | null => {
    const hired = home.house.servant;
    return hired ? { hired, servant: servantOf(hired) } : null;
};

/** Has the servant stand somewhere in the house: beside their employer, or in their room, or by the portal if they are to greet. */
const appear = async (home: Home, at: Position): Promise<Npc | null> => {
    const work = atWork(home);
    if (!work || inside.has(home)) {
        return null;
    }
    const npc = await activeWorld.spawnNpc(work.servant.npc, at, 'SOUTH', work.hired.greets ? 0 : 1, home.instance, { respawn: false });
    inside.set(home, npc);
    return npc;
};
const vanish = (home: Home): void => {
    inside.get(home)?.despawn();
    inside.delete(home);
};

const MIDDLE_OF_ROOM = 3;
const ownPlace = (home: Home): Position | null => {
    const room = servantsRoom(home.house);
    if (!room) {
        return null;
    }
    if (home.house.servant?.greets) {
        const { x, y, level } = arrivalIn(home);
        return new Position(x + 1, y, level);
    }
    const { x, y } = home.cornerOf(room);
    return new Position(x + MIDDLE_OF_ROOM, y + MIDDLE_OF_ROOM, planeOf(room));
};

type Said = [who: 'servant' | 'player', line: string];
/** Lines said between the player and their servant. */
const talkOf = (player: Player, npc: Npc, ...lines: Said[]) =>
    dialogue(
        [player, { npc, key: 'servant' }],
        lines.map(([who, line]): DialogueTree[number] =>
            who === 'player' ? player => [Mood.neutral, line] : servant => [Mood.neutral, forWhom(line, player)],
        ),
    );

/** Has the player choose one of these, or null. */
const oneOf = async <T>(player: Player, offers: [label: string, value: T][], title?: string): Promise<T | null> => {
    let chosen: T | null = null;
    const rows = offers.flatMap(([label, value]): [string, DialogueTree] => [label, [execute(() => (chosen = value))]]);
    await dialogue([player], [options => (title ? titled(title, rows) : rows)]);
    return chosen;
};

/** Puts what the servant carries in their employer's bank, as far as it fits; the rest they keep. */
const toTheBank = ({ owner, house }: Home): void => {
    const carrying = house.servant?.carrying;
    if (!carrying) {
        return;
    }
    const item = { itemId: gameId(carrying.item), amount: carrying.amount };
    if (owner.bank.canFit(item, true)) {
        delete house.servant!.carrying;
        owner.bank.addStacking(item);
    }
};

/** Lets the servant go: what they carry is in the bank first, and where there is no room for it they stay. */
const fire = async (player: Player, home: Home, npc: Npc): Promise<void> => {
    const { hired, servant } = atWork(home)!;
    toTheBank(home);
    if (hired.carrying) {
        player.sendMessage("You don't have enough space in your bank account.");
        return;
    }
    await talkOf(player, npc, ['player', `You're fired!`], ['servant', servant.says.fired]);
    delete home.house.servant;
    showHired(player);
    vanish(home);
};

/** Asks for the wages that are due: whether the servant goes on working. */
const paid = async (player: Player, home: Home, npc: Npc): Promise<boolean> => {
    const { hired, servant } = atWork(home)!;
    if (hired.trips < TRIPS_A_WAGE) {
        return true;
    }
    const { wages, says } = servant;
    await talkOf(player, npc, ['servant', says.wages]);
    const answer = await oneOf<'pay' | 'later' | 'fire'>(player, [
        ...(coinsHeld(player) >= wages ? [[`Okay, here's ${wages.toLocaleString('en-US')} coins.`, 'pay'] as [string, 'pay']] : []),
        [`I'll pay you later.`, 'later'],
        [`You're fired!`, 'fire'],
    ]);
    if (ownHomeOf(player) !== home || home.house.servant !== hired) {
        return false;
    }
    if (answer === 'fire') {
        await fire(player, home, npc);
    } else if (answer === 'later') {
        await talkOf(player, npc, ['player', `I'll pay you later.`]);
    } else if (answer === 'pay' && coinsHeld(player) >= wages) {
        payCoins(player, wages);
        hired.trips = 0;
        await talkOf(player, npc, ['player', `Okay, here's ${wages} coins.`], ['servant', says.paid]);
        return home.house.servant === hired;
    }
    return false;
};

/** Gives the player what the servant has for them, as much as they have room for, once the wages are paid. */
const handOver = async (player: Player, home: Home, npc: Npc): Promise<void> => {
    const { hired, servant } = atWork(home)!;
    if (!(await paid(player, home, npc)) || !hired.carrying || ownHomeOf(player) !== home) {
        return;
    }
    const { item, amount } = hired.carrying;
    const given = Math.min(amount, player.inventory.getOpenSlotCount());
    hired.carrying.amount -= given;
    if (hired.carrying.amount === 0) {
        delete hired.carrying;
    }
    for (let one = 0; one < given; one++) {
        player.giveItem(item);
    }
    if (hired.carrying) {
        await talkOf(player, npc, ['servant', `I still have ${amount - given} left for you to take from me.`]);
        return;
    }
    // Nothing more to follow them for
    npc.interaction.cancel();
    await talkOf(player, npc, ['servant', servant.says.back]);
};

/** Sends the servant out; they are back beside their employer after their time, with what they carry. */
const sendOut = async (player: Player, home: Home, npc: Npc): Promise<void> => {
    const { hired, servant } = atWork(home)!;
    hired.trips++;
    await talkOf(player, npc, ['servant', servant.says.sent]);
    vanish(home);
    await schedule(servant.tripTicks);
    if (ownHomeOf(player) !== home || home.house.servant !== hired) {
        return;
    }
    const back = await appear(home, besideOwner(player));
    if (!back) {
        return;
    }
    back.follow(player);
    if (!player.interfaceState.hasModalOpen() && !player.delayManager.isDelayed()) {
        await (hired.carrying ? handOver(player, home, back) : paid(player, home, back));
    }
};

/** A free tile beside a player, or theirs where there is none. */
const besideOwner = ({ position, pathfinding }: Player): Position => {
    const sides = [
        [0, 1],
        [1, 0],
        [0, -1],
        [-1, 0],
    ].map(([dx, dy]) => new Position(position.x + dx, position.y + dy, position.level));
    return sides.find(side => pathfinding.canStep(position, side)) ?? position.copy();
};

const fetch = async (player: Player, home: Home, npc: Npc, item: string): Promise<void> => {
    const { hired, servant } = atWork(home)!;
    const id = gameId(item);
    const asked = await askAmount(player);
    if (asked === null || ownHomeOf(player) !== home || home.house.servant !== hired || hired.carrying) {
        return;
    }
    const amount = Math.min(asked, servant.capacity, player.bank.amount(id));
    if (amount < 1) {
        await talkOf(player, npc, ['servant', servant.says.noneInBank]);
        return;
    }
    // Out of the bank and into the servant's hands: one step, both in the player's own save
    hired.carrying = { item, amount: removeFromContainer(player.bank, id, amount) };
    hired.last = { to: 'bank', item };
    await sendOut(player, home, npc);
};

/** Has the player say what to bring, over as many pages as it takes. */
const whatToFetch = async (player: Player): Promise<string | null> => {
    for (let from = 0; ; from = (from + PAGE) % (Math.ceil(MATERIALS.length / PAGE) * PAGE)) {
        const MORE = '';
        const chosen = await oneOf(player, [...MATERIALS.slice(from, from + PAGE), ['More...', MORE]]);
        if (chosen !== MORE) {
            return chosen;
        }
    }
};

const mill = async (player: Player, home: Home, npc: Npc, logs: string): Promise<void> => {
    const { hired, servant } = atWork(home)!;
    const { plank, price } = PLANK_TYPES.find(type => type.logs === logs)!;
    const asked = await askAmount(player);
    const count = (): number => Math.min(asked ?? 0, servant.capacity, player.inventory.amount(gameId(logs)));
    const amount = count();
    if (amount < 1) {
        return;
    }
    const cost = amount * price;
    const inGold = cost.toLocaleString('en-US');
    await talkOf(player, npc, ['servant', servant.says.fee(inGold)]);
    const agreed = await oneOf(
        player,
        [
            ['Yes', true],
            ['No', false],
        ],
        `Convert the planks for ${inGold} coins?`,
    );
    if (!agreed || ownHomeOf(player) !== home || home.house.servant !== hired || hired.carrying || count() < amount) {
        return;
    }
    if (coinsHeld(player) < cost) {
        player.sendMessage("You don't have enough coins for that.");
        return;
    }
    payCoins(player, cost);
    takeItems(player, gameId(logs), amount);
    hired.carrying = { item: plank, amount };
    hired.last = { to: 'sawmill', item: logs };
    await sendOut(player, home, npc);
};

const deposit = async (player: Player, home: Home, npc: Npc, itemId: number): Promise<void> => {
    const { hired, servant } = atWork(home)!;
    const asked = await askAmount(player);
    const slot = player.inventory.findIndex(itemId);
    if (asked === null || slot < 0 || ownHomeOf(player) !== home || home.house.servant !== hired || hired.carrying) {
        return;
    }
    const before = player.inventory.amount(itemId);
    // Straight into the bank, as at its counter: what the servant takes there is there at once, and they are away for their time
    depositToBank({ player, itemId, itemSlot: slot } as ItemInteractionAction, Math.min(asked, servant.capacity));
    if (player.inventory.amount(itemId) < before) {
        await sendOut(player, home, npc);
    }
};

type Errand = 'take' | 'bring' | 'sawmill' | 'greet' | 'fire' | 'last' | 'bank' | 'else';

const askErrand = async (player: Player, { hired }: { hired: HiredServant }): Promise<Errand | null> => {
    if (hired.last) {
        const { to, item } = hired.last;
        const name = findItem(item)!.name.toLowerCase();
        const again = await oneOf<Errand>(
            player,
            [
                [to === 'bank' ? `Bring ${name} from the bank` : `Take ${name} to the sawmill`, 'last'],
                ['Something else...', 'else'],
            ],
            'Repeat last task?',
        );
        if (again !== 'else') {
            return again;
        }
    }
    const errand = await oneOf<Errand>(player, [
        ['Go to the bank...', 'bank'],
        ['Go to the sawmill...', 'sawmill'],
        ['Greet guests', 'greet'],
        [`You're fired`, 'fire'],
    ]);
    return errand === 'bank'
        ? oneOf<Errand>(player, [
              ['Take something to the bank', 'take'],
              ['Bring something from the bank', 'bring'],
          ])
        : errand;
};

const attend = async (player: Player, home: Home, npc: Npc, opening: string): Promise<void> => {
    const work = atWork(home);
    if (!work || player.delayManager.isDelayed()) {
        return;
    }
    if (work.hired.carrying) {
        return handOver(player, home, npc);
    }
    if (!(await paid(player, home, npc))) {
        return;
    }
    const { hired, servant } = work;
    const { says } = servant;
    await talkOf(player, npc, ['servant', opening]);
    const errand = await askErrand(player, work);
    if (!errand || ownHomeOf(player) !== home || home.house.servant !== hired) {
        return;
    }
    switch (errand) {
        case 'take':
            await talkOf(player, npc, ['player', 'Can you take something to the bank for me?'], ['servant', says.takeToBank]);
            return;
        case 'bring': {
            await talkOf(player, npc, ['player', 'Can you fetch something from the bank for me?'], ['servant', says.bringWhat]);
            const item = await whatToFetch(player);
            return item ? fetch(player, home, npc, item) : undefined;
        }
        case 'sawmill':
            await talkOf(player, npc, ['servant', servant.sawmill ? says.handMeLogs : CANNOT_MILL]);
            return;
        case 'last':
            return hired.last!.to === 'bank' ? fetch(player, home, npc, hired.last!.item) : mill(player, home, npc, hired.last!.item);
        case 'greet':
            hired.greets = true;
            await talkOf(player, npc, ['player', 'Stay at the entrance and greet guests.'], ['servant', says.greets]);
            vanish(home);
            await appear(home, ownPlace(home) ?? besideOwner(player));
            return;
        case 'fire': {
            const sure = await oneOf(
                player,
                [
                    ['Yes', true],
                    ['No', false],
                ],
                'Do you really want to fire your servant?',
            );
            if (sure && ownHomeOf(player) === home && home.house.servant === hired) {
                await fire(player, home, npc);
            }
        }
    }
};
const talk: npcInteractionActionHandler = action => {
    const { player, npc } = action;
    const home = homeOf(player);
    if (!home) {
        return talkInTheGuild(action);
    }
    if (ownHomeOf(player) !== home || inside.get(home) !== npc) {
        return;
    }
    return attend(player, home, npc, atWork(home)!.servant.says.atYourService);
};

const give: itemOnNpcActionHandler = async ({ player, npc, item }) => {
    const home = ownHomeOf(player);
    const work = home && inside.get(home) === npc ? atWork(home) : null;
    if (!home || !work || player.delayManager.isDelayed()) {
        return;
    }
    if (work.hired.carrying || !(await paid(player, home, npc))) {
        return work.hired.carrying ? handOver(player, home, npc) : undefined;
    }
    const { says, sawmill } = work.servant;
    const key = findItem(item.itemId)?.key;
    const logs = sawmill ? PLANK_TYPES.find(type => type.logs === key)?.logs : undefined;
    const unnoted = findItem(fromNote(item.itemId)) ?? findItem(item.itemId);
    if (work.servant.key === DEMON && unnoted?.metadata?.prayerBuryXp !== undefined) {
        await talkOf(player, npc, ['servant', 'Bones are a tool of prayer, and demonic magic prevents me from touching them, my Lord.']);
        return;
    }
    await talkOf(player, npc, ['servant', logs ? says.offerBankOrMill : says.offerBank]);
    const where = await oneOf<'mill' | 'bank' | 'no'>(
        player,
        logs
            ? [
                  ['Sawmill', 'mill'],
                  ['Bank', 'bank'],
                  ['Never mind', 'no'],
              ]
            : [
                  ['Yes', 'bank'],
                  ['No', 'no'],
              ],
    );
    if (ownHomeOf(player) !== home || home.house.servant !== work.hired) {
        return;
    }
    if (where === 'mill') {
        await mill(player, home, npc, logs!);
    } else if (where === 'bank') {
        await deposit(player, home, npc, item.itemId);
    }
};

/** poh_bell_use_crude for the rope, and poh_bell_use_posh. */
const BELLS = [3667, 3668, 3668];
const bells = piecesOf('dining_room', 'bell_pull').map(({ objects }) => objects[0]);
/**
 * UNVERIFIED (MF-138): that the second bell-pull is pulled as the third, that a bell sounds bell_peal, and what is said where nobody comes: ours. A film
 * of 2006-07 of each rung would settle them.
 */
const ring: objectInteractionActionHandler = async ({ player, object }) => {
    const home = ownHomeOf(player);
    if (!home || player.delayManager.isDelayed()) {
        return;
    }
    player.playAnimation(BELLS[bells.indexOf(object.objectId)]);
    player.playSound('rs:sound/bell_peal');
    const work = atWork(home);
    const npc = inside.get(home);
    if (!work || !npc) {
        player.sendMessage(work ? 'Your servant is out.' : 'You have no servant to call.');
        return;
    }
    npc.teleport(besideOwner(player));
    npc.playAnimation(BOW);
    await attend(player, home, npc, work.servant.says.rang);
};

watchHouses({
    ownerIn: home => {
        const at = ownPlace(home);
        if (at) {
            void appear(home, at);
        }
    },
    ownerOut: home => {
        vanish(home);
        toTheBank(home);
    },
    // UNVERIFIED (MF-138): the butler's words, for them all; that the guest is asked is his transcript's, and that no is an answer ours
    guestIn: async (home, guest) => {
        const npc = inside.get(home);
        const room = home.roomOf(home.owner.position);
        if (!npc || !home.house.servant?.greets || !room) {
            return;
        }
        const where = kindOf(room).name.toLowerCase();
        await talkOf(guest, npc, ['servant', `${home.owner.displayName} is entertaining in the ${where}. Would {sir} care to follow me?`]);
        const comes = await oneOf(guest, [
            ['Yes', true],
            ['No', false],
        ]);
        if (comes && homeOf(guest) === home && ownHomeOf(home.owner) === home) {
            guest.teleport(besideOwner(home.owner), true, true);
        }
    },
});

export default {
    pluginId: 'rs:house_servant',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: SERVANT_KEYS,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
        { type: 'item_on_npc', npcs: SERVANT_KEYS, walkTo: true, handler: give },
        { type: 'object_interaction', objectIds: bells, options: 'ring', walkTo: true, handler: ring },
    ],
} satisfies ContentPlugin;

import { PASS } from '@engine/action/hook/action-hook';
import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { findItem, widgets } from '@engine/config/config-handler';
import { random, randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { withItemAmount } from '@engine/world/actor/player/item-amount';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldInstance } from '@engine/world/instances';
import { type Item, sameData } from '@engine/world/items/item';
import { ItemContainer } from '@engine/world/items/item-container';
import type { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import type { World } from '@engine/world/world';
import { stacks } from '@plugins/player/trade/trade';
import { receive } from '@plugins/player/trade/trade-offer';
import { holdItems, itemsHeldBy, keepersOf, releaseItems } from '@plugins/world/held-items';
import { logger } from '@runejs/common';
import { CHEST_SIZE, type GiftMark, PartyChest, TAKEN, isMark } from './chest-file';

/**
 * The Party Drop Chest: Lost City 377's partyroom_chest.rs2. "You must accept the current items before adding any more." is on film
 * (Ve5UF8B3BMw, 16 August 2006, 3:13).
 *
 * A player's offer lies in their own save, away from their pack, until they press Accept. Then it goes over in one turn of the server,
 * in which nothing else of theirs can happen: it gets a number and they are saved; the chest is written with it and the number; it is
 * struck out and they are saved again; and the number is struck out of the chest. Wherever the server stops, the next login or start
 * finds from the number where the things are ({@link recoverGift}, chest-file.ts).
 *
 * They are saved with everybody, as always, so what they had just got of somebody is in both saves. The chest is in none of them: it is
 * nobody's, a file of the world's, written before or after that round and never in it. So it keeps a number of its own, and an exchange
 * between two players (two-saves.ts) cannot take its place.
 */
export const CHEST_WINDOW = { widgetId: 265, chest: 115, offer: 116, accept: 89 };
export const CHEST_SIDE = { widgetId: 266, containerId: 0 };
const OFFER_SIZE = 8;
const OFFER = 'party:offer';
const GIFT = 'party:gift';
const GIFT_MARK = 'partyRoomGift';

const chests = new WeakMap<World, PartyChest>();
export const partyChest = (): PartyChest => {
    let chest = chests.get(activeWorld);
    if (!chest) {
        chest = new PartyChest();
        chests.set(activeWorld, chest);
    }
    return chest;
};

const offerOf = (player: Player): Item[] => itemsHeldBy(player, OFFER);
/**
 * Where a gift lies that went to a chest whose file could not be read since: the old file alone knows whether it had it. Its chest and its
 * number are in the keeper's name, so that no other gift touches it, and it settles itself should that file ever be put back.
 */
const inDoubt = ({ chest, number }: GiftMark): string => `${GIFT}:${chest}:${number}`;
const doubtsOf = (player: Player): GiftMark[] =>
    keepersOf(player)
        .filter(keeper => keeper.startsWith(`${GIFT}:`))
        .map(keeper => {
            const [chest, number] = keeper.slice(GIFT.length + 1).split(':');
            return { chest, number: Number(number) };
        });
/** What a keeper holds, over to another one, beside what that one has. */
const handOn = (player: Player, from: string, to: string): void => {
    const items = releaseItems(player, from);
    if (items.length > 0) {
        holdItems(player, to, items);
    }
};

const setHeld = (player: Player, keeper: string, items: Item[]): void => {
    releaseItems(player, keeper);
    if (items.length > 0) {
        holdItems(player, keeper, items);
    }
};

const contents = (size: number, items: readonly (Item | null)[]): ItemContainer => {
    const container = new ItemContainer(size);
    items.forEach((item, slot) => container.set(slot, item, false));
    return container;
};
const isOpenFor = (player: Player): boolean => player.interfaceState.widgetOpen('screen', CHEST_WINDOW.widgetId);
const showChest = (player: Player): void =>
    player.outgoingPackets.sendUpdateAllWidgetItems(
        { widgetId: CHEST_WINDOW.widgetId, containerId: CHEST_WINDOW.chest },
        contents(CHEST_SIZE, partyChest().items),
    );
/** Everybody who has it open sees what comes and goes. */
const showChestToAll = (): void => activeWorld.playerList.filter(player => player && isOpenFor(player)).forEach(showChest);
const showPack = (player: Player): void => {
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
    player.outgoingPackets.sendUpdateAllWidgetItems(CHEST_SIDE, player.inventory);
};
const showOffer = (player: Player): void => {
    player.outgoingPackets.sendUpdateAllWidgetItems(
        { widgetId: CHEST_WINDOW.widgetId, containerId: CHEST_WINDOW.offer },
        contents(OFFER_SIZE, offerOf(player)),
    );
    showPack(player);
};

/** Into the pack with what is held for the player, as much of it as there is room for; the rest stays held. */
const handBack = (player: Player, keeper: string): void => {
    const left: Item[] = [];
    for (const item of itemsHeldBy(player, keeper)) {
        const fuller = receive(player.inventory.items, [item], stacks);
        if (fuller) {
            player.inventory.setAll(fuller);
        } else {
            left.push(item);
        }
    }
    setHeld(player, keeper, left);
};

const LID = { shut: 2417, open: 2418, stays: standsFor(300) };
export const CLOSED_CHEST = `rs:object/${LID.shut}`;
export const OPEN_CHEST = `rs:object/${LID.open}`;
const OPENS = { seq: 536, sound: 'rs:sound/chest_open' };
const SHUTS = { seq: 535, sound: 'rs:sound/chest_close' };

/** The lid, up for so long or until it is shut (Lost City 377's open_chest and close_chest). */
const turnsLid =
    (to: number, { seq, sound }: typeof OPENS): objectInteractionActionHandler =>
    async ({ player, object }) => {
        player.playAnimation(seq);
        player.playSound(sound);
        await player.delayManager.scriptDelay(0);
        await player.instance.replaceGameObject(to, object, LID.stays);
    };
export const opensLid = turnsLid(LID.open, OPENS);
export const shutsLid = turnsLid(LID.shut, SHUTS);

/** Lifts it for somebody who is no player, for so many ticks. Whether it was shut. */
export const liftsLid = ({ instance }: { instance: WorldInstance }, at: Position, stays: number): boolean => {
    if (instance.getTileModifications(at).mods.spawnedObjects.some(({ objectId }) => objectId === LID.open)) {
        return false;
    }
    const { filestoreLandscapeObjects } = activeWorld.chunkManager.getChunkForWorldPosition(at);
    const shut = [...filestoreLandscapeObjects.values()].find(
        ({ objectId, x, y, level }) => objectId === LID.shut && x === at.x && y === at.y && level === at.level,
    );
    if (shut) {
        void instance.replaceGameObject(LID.open, shut, stays);
    }
    return shut !== undefined;
};

export const openWindow: objectInteractionActionHandler = ({ player }) => {
    player.interfaceState.openWidget(CHEST_WINDOW.widgetId, { slot: 'screen', multi: true });
    player.interfaceState.openWidget(CHEST_SIDE.widgetId, { slot: 'tabarea', multi: true });
    const closed = player.interfaceState.closed.subscribe(({ widget }) => {
        if (widget.widgetId === CHEST_WINDOW.widgetId) {
            closed.unsubscribe();
            offLogout();
            handBack(player, OFFER);
            showPack(player);
        }
    });
    const offLogout = player.onLogout(() => {
        closed.unsubscribe();
        handBack(player, OFFER);
    });
    showChest(player);
    showOffer(player);
};

/** So many of what is in this slot, from it and from the others with the same. */
const takeFrom = (items: (Item | null)[], slot: number, amount: number): (Item | null)[] => {
    const wanted = items[slot]!;
    const left = [...items];
    let still = amount;
    for (const at of [slot, ...left.keys()]) {
        const item = left[at];
        if (still > 0 && item && item.itemId === wanted.itemId && sameData(item.data, wanted.data)) {
            const taken = Math.min(still, item.amount);
            left[at] = item.amount > taken ? { ...item, amount: item.amount - taken } : null;
            still -= taken;
        }
    }
    return left;
};
const howMany = (items: (Item | null)[], { itemId, data }: Item): number =>
    items.reduce((sum, item) => sum + (item?.itemId === itemId && sameData(item.data, data) ? item.amount : 0), 0);

/** As many as asked, as there are, and as there is room for: moved from one list to the other, or null when none can be. */
const moved = (
    from: (Item | null)[],
    to: (Item | null)[],
    slot: number,
    amount: number,
): { from: (Item | null)[]; to: (Item | null)[] } | null => {
    const item = from[slot]!;
    const stack = stacks(item.itemId);
    const free = to.filter(held => held === null).length;
    const some = Math.min(amount, howMany(from, item), stack ? Number.POSITIVE_INFINITY : free);
    if (some <= 0) {
        return null;
    }
    const pieces = stack ? [{ ...item, amount: some }] : Array.from({ length: some }, () => ({ ...item, amount: 1 }));
    const fuller = receive(to, pieces, stacks);
    return fuller && { from: takeFrom(from, slot, some), to: fuller };
};
/** The offer's row with its free places; one that something came back to is never cut. */
const padded = (items: Item[]): (Item | null)[] =>
    Array.from({ length: Math.max(OFFER_SIZE, items.length) }, (_, slot) => items[slot] ?? null);

const deposit = (player: Player, slot: number, itemId: number, amount: number): void => {
    const item = player.inventory.items[slot];
    if (!isOpenFor(player) || item?.itemId !== itemId) {
        return;
    }
    if (findItem(itemId)?.tradable === false) {
        player.sendMessage("You can't offer this item.");
        return;
    }
    const move = moved(player.inventory.items, padded(offerOf(player)), slot, amount);
    if (!move) {
        player.sendMessage('You must accept the current items before adding any more.');
        return;
    }
    player.inventory.setAll(move.from);
    setHeld(
        player,
        OFFER,
        move.to.filter(each => each !== null),
    );
    showOffer(player);
};
const withdraw = (player: Player, slot: number, itemId: number, amount: number): void => {
    const offer = offerOf(player);
    if (!isOpenFor(player) || offer[slot]?.itemId !== itemId) {
        return;
    }
    const move = moved(offer, player.inventory.items, slot, amount);
    if (move) {
        setHeld(
            player,
            OFFER,
            move.from.filter(each => each !== null),
        );
        player.inventory.setAll(move.to);
        showOffer(player);
    }
};
/** Passes when the chest is not open: the pack beside it is the one beside the bank, too. */
export const deposits: itemInteractionActionHandler = ({ player, itemSlot, itemId, option }) =>
    isOpenFor(player) ? withItemAmount(player, option, amount => deposit(player, itemSlot, itemId, amount)) : PASS;
export const withdraws: itemInteractionActionHandler = ({ player, itemSlot, itemId, option }) =>
    withItemAmount(player, option, amount => withdraw(player, itemSlot, itemId, amount));

/** What of the offer the chest has room for goes over into it; the rest stays an offer. False when nothing went. */
export const giveOffer = (player: Player, chest: PartyChest): boolean => {
    const offer = offerOf(player);
    const gift = chest.roomFor(offer);
    if (gift.length === 0 || itemsHeldBy(player, GIFT).length > 0) {
        return false;
    }
    const mark: GiftMark = { chest: chest.id, number: chest.number() };
    const undone = (): false => {
        releaseItems(player, GIFT);
        delete player.savedMetadata[GIFT_MARK];
        setHeld(player, OFFER, offer);
        return false;
    };
    const rest = offer.filter(item => !gift.includes(item));
    setHeld(player, OFFER, rest);
    setHeld(player, GIFT, gift);
    player.savedMetadata[GIFT_MARK] = mark;
    if (!player.save()) {
        return undone();
    }
    if (!chest.receive(gift, mark.number, player.username)) {
        return undone();
    }
    releaseItems(player, GIFT);
    delete player.savedMetadata[GIFT_MARK];
    // Not written, the number stays with the chest and speaks for it at their next login
    if (player.save()) {
        chest.giftSettled(mark.number);
    }
    logger.info(`${player.username} put into the Party Drop Chest: ${JSON.stringify(gift)}.`);
    return true;
};

export const accepts = ({ player }: { player: Player }): void => {
    if (!isOpenFor(player) || offerOf(player).length === 0) {
        return;
    }
    if (!giveOffer(player, partyChest())) {
        player.sendMessage('The chest cannot hold your offer at the moment.');
        return;
    }
    showChestToAll();
    showOffer(player);
};

/** A gift on its way when the server stopped: struck out where the chest has it, and else back in the pack, or in the offer's row where that is full. */
const settleGift = (player: Player, chest: PartyChest, mark: GiftMark, keeper: string): void => {
    if (chest.received(mark, player.username)) {
        releaseItems(player, keeper);
    } else {
        handBack(player, keeper);
        handOn(player, keeper, OFFER);
    }
};

/** Somebody comes into the world whose save was written with an offer, or with a gift on its way. */
export const recoverGift = (player: Player, chest: PartyChest): void => {
    const mark = player.savedMetadata[GIFT_MARK] as GiftMark | undefined;
    delete player.savedMetadata[GIFT_MARK];
    if (mark) {
        handOn(player, GIFT, inDoubt(mark));
    }
    const doubts = doubtsOf(player);
    const settled = doubts.filter(doubt => doubt.chest === chest.id);
    settled.forEach(doubt => settleGift(player, chest, doubt, inDoubt(doubt)));
    for (const doubt of doubts.filter(each => !settled.includes(each))) {
        logger.error(
            `${player.username}'s gift ${doubt.number} to the Party Drop Chest ${doubt.chest}, which was put aside, stays held for them.`,
        );
    }
    if (settled.length > 0 && player.save()) {
        settled.forEach(({ number }) => chest.giftSettled(number));
    }
    handBack(player, OFFER);
    const taken = (player.savedMetadata[TAKEN] as GiftMark[] | undefined) ?? [];
    setTaken(
        player,
        taken.filter(each => each.chest === chest.id && chest.isLying(each.number)),
    );
};
export const comesBack: playerInitActionHandler = ({ player }) => {
    if ([GIFT_MARK, TAKEN].some(key => player.savedMetadata[key]) || keepersOf(player).some(keeper => keeper.startsWith('party:'))) {
        recoverGift(player, partyChest());
    }
};

const setTaken = (player: Player, taken: GiftMark[]): void => {
    if (taken.length > 0) {
        player.savedMetadata[TAKEN] = taken;
    } else {
        delete player.savedMetadata[TAKEN];
    }
};

/** A finder has it in their pack: they are saved with it and its number, and then the chest forgets it. */
export const hasPickedUp = (player: Player, chest: PartyChest, number: number): void => {
    const mark: GiftMark = { chest: chest.id, number };
    const others = (player.savedMetadata[TAKEN] as GiftMark[] | undefined) ?? [];
    setTaken(player, [...others, mark]);
    chest.goesTo(number, player.username);
    if (player.save()) {
        chest.noLongerLies(number);
        setTaken(
            player,
            others.filter(each => !isMark(each, mark)),
        );
    }
};

/** Out of the chest and onto the floor, for this player. */
export const dropFromChest = (player: Player, slot: number, amount: number, at: Position, liesFor: number): boolean => {
    const chest = partyChest();
    const item = chest.items[slot];
    const number = item && chest.letFall(slot, amount, player.username);
    if (!item || typeof number !== 'number') {
        return false;
    }
    const lying = player.instance.spawnWorldItem({ ...item, amount: Math.min(amount, item.amount) }, at, {
        owner: player,
        expires: liesFor,
    });
    lying.onTaken = by => hasPickedUp(by, chest, number);
    void activeWorld.ticks(liesFor).then(() => {
        // Nobody wanted it, and it is gone, as anything on a floor
        if (lying.removed) {
            chest.noLongerLies(number);
        }
    });
    showChestToAll();
    return true;
};

const BALLOON_LIES_FOR = 100;
/** With so many things in the chest there is one in every balloon. */
const PLENTY = 100;
/** UNVERIFIED (PTY-3): "estimated off OSRS", says the script. A film of a drop, counted out, would settle it. */
const ONE_IN = 4;

/**
 * What a balloon had in it: a place in the chest by chance, where there may be nothing, and of a stack any part. The gap closes only two
 * times in three: "in old videos the inv doesn't reorg sometimes" (the script, of Ve5UF8B3BMw, 4:11).
 */
export const fromBalloon = (player: Player, at: Position): boolean => {
    const chest = partyChest();
    const { count } = chest;
    if (count === 0 || (count < PLENTY && randomBetween(1, ONE_IN) !== 1)) {
        return false;
    }
    const gaps = chest.items.slice(0, count).filter(item => item === null).length;
    const slot = randomBetween(0, count + gaps - 1);
    const item = chest.items[slot];
    if (!item) {
        return false;
    }
    const amount = stacks(item.itemId) ? randomBetween(1, item.amount) : 1;
    if (!dropFromChest(player, slot, amount, at.copy(), BALLOON_LIES_FOR)) {
        return false;
    }
    if (amount === item.amount && random() * 3 < 2) {
        chest.closeUp();
        showChestToAll();
    }
    return true;
};

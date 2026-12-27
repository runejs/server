import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { ItemContainer } from '@engine/world/items/item-container';
import { Mood } from '@plugins/quests/mesanim';
import { filter, take } from 'rxjs';
import { drawCatch } from './fish';
import { catchOf, drawnFor, setCatch, setDrawn } from './log-book';

/**
 * The net by the pier (2166), with a player's share of the last trip in it: "inspect the net and choose from the assortment of fish and junk what you would like
 * to keep" (Jagex's manual, article 1980). The experience comes as it is drawn. "Click Dump Items to close the window and discard remaining items." is the 435's own
 * line on interface 367, so what is left in it is gone; Lost City drops it on the ground, after Old School.
 * The client shuts the window itself at that line. Nobody dumps anything by losing their connection, or by the server's end: they find it in the net again.
 */
export const CATCH = { widgetId: 367, containerId: 75 };
const PLACES = 40;
const LEAST_LEVEL = 15;
const REACHES_DOWN = 827;

const shown = new WeakMap<Player, ItemContainer>();
const show = (player: Player, container: ItemContainer): void => {
    setDrawn(
        player,
        container.items.filter(item => item !== null),
    );
    player.outgoingPackets.sendUpdateAllWidgetItems(CATCH, container);
};

const open = (player: Player, container: ItemContainer): void => {
    player.interfaceState.openWidget(CATCH.widgetId, { slot: 'screen' });
    shown.set(player, container);
    show(player, container);
    player.interfaceState.closed
        .pipe(
            filter(({ widget }) => widget?.widgetId === CATCH.widgetId),
            take(1),
        )
        .subscribe(() => {
            shown.delete(player);
            if (!player.linkDead) {
                setDrawn(player, []);
            }
        });
};

export const inspectCatch: objectInteractionActionHandler = async ({ player }) => {
    const before = drawnFor(player);
    if (before.length > 0) {
        player.playAnimation(REACHES_DOWN);
        await player.delayManager.scriptDelay(0);
        const container = new ItemContainer(PLACES);
        container.setAll(before);
        open(player, container);
        return;
    }
    if (catchOf(player) === 0) {
        await dialogue([player], [player => [Mood.neutral, "I'd better not steal other people's fish!"]]);
        return;
    }
    if (player.skills.fishing.level < LEAST_LEVEL) {
        player.sendMessage(`You need to have a Fishing level of ${LEAST_LEVEL} to find fish here.`);
        return;
    }
    player.playAnimation(REACHES_DOWN);
    await player.delayManager.scriptDelay(0);
    const share = catchOf(player);
    setCatch(player, 0);
    const container = new ItemContainer(PLACES);
    const { level } = player.skills.fishing;
    let experience = 0;
    for (let i = 0; i < share; i++) {
        const drawn = drawCatch(level);
        container.addStacking(gameId(drawn.item));
        experience += drawn.experience;
    }
    open(player, container);
    player.skills.addExp('fishing', experience);
};

export const takeFromCatch: itemInteractionActionHandler = ({ player, itemId, itemSlot, option }) => {
    const container = shown.get(player);
    const there = container?.items[itemSlot];
    if (!container || there?.itemId !== itemId) {
        return;
    }
    const wanted = option === 'withdraw-all' ? there.amount : 1;
    let taken = 0;
    while (taken < wanted && player.giveItem(itemId)) {
        taken++;
    }
    if (taken < wanted) {
        player.sendMessage("You don't have enough inventory space.");
    }
    container.set(itemSlot, taken < there.amount ? { itemId, amount: there.amount - taken } : null);
    show(player, container);
    if (container.items.every(item => !item)) {
        player.interfaceState.closeAllSlots();
    }
};

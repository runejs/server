import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnItemAction } from '@engine/action/pipe/item-on-item.action';
import type { NpcDyingAction } from '@engine/action/pipe/npc-dying.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { type AttackRule } from '@plugins/combat/core/attack-rules';
import { isUnsuspecting } from '@plugins/combat/core/combat-state';
import { asItFalls } from '@plugins/combat/core/death';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { EMPTY_POUCH, FILLED_POUCH, FUNGUS, ONE_GHAST, PEAR, STEM, Stage, isDone, stageOf, stepsOn } from './stages';

/**
 * The druid pouch, and the ghasts that it lets one fight: quest_druidspirit.rs2 and ghast.rs2, a film of 17 October 2007 (9FWqA3_PG0c) for the
 * lines, and OSRS 1638, t4387 to 4513. What the pouch does as a ghast sets upon somebody stands in world/mort-myre/ghasts.plugin.ts.
 */
export const SEEN_GHAST = 'rs:ghast:1053';
/** The best first, with what each is worth. */
const BOUNTY = [
    { item: PEAR, worth: 3 },
    { item: STEM, worth: 2 },
    { item: FUNGUS, worth: 1 },
];
export const HARVESTS = BOUNTY.map(({ item }) => item);
const NEEDS = 3;
const PRAYER = 30;

const fills = async (player: Player, pouch: number): Promise<void> => {
    if (stageOf(player) < Stage.pickedWithSickle) {
        await dialogue([player], [item => [EMPTY_POUCH, `You've not been told how to use this item yet.`]]);
        return;
    }
    const chosen = BOUNTY.flatMap(({ item, worth }) =>
        Array.from({ length: player.inventory.amount(item) }, () => ({ item, worth })),
    ).slice(0, NEEDS);
    if (chosen.length < NEEDS) {
        player.sendMessage('You need at least three blossomed items to add something to the druid pouch.');
        return;
    }
    chosen.forEach(({ item }) => player.removeFirstItem(item));
    const harvests = chosen.reduce((all, { worth }) => all + worth, 0);
    if (pouch === gameId(EMPTY_POUCH)) {
        player.removeFirstItem(EMPTY_POUCH);
    }
    giveOrDrop(player, { itemId: gameId(FILLED_POUCH), amount: harvests });
    player.sendMessage(`You add ${harvests} natures harvests to your druid pouch.`);
    stepsOn(player, Stage.pickedWithSickle, Stage.filledPouch);
};

export const fillsPouch = ({ player, itemId }: ItemInteractionAction): Promise<void> => fills(player, itemId);
export const usesOnPouch = ({ player, usedItem, usedWithItem }: ItemOnItemAction): Promise<void> => {
    const pouches = [EMPTY_POUCH, FILLED_POUCH].map(gameId);
    return fills(player, pouches.includes(usedItem.itemId) ? usedItem.itemId : usedWithItem.itemId);
};

/** Nobody strikes a ghast, by hand or from afar, before they have filled a pouch of their own. */
export const mayStrikeGhast: AttackRule = (player, target) =>
    (target as Npc).key === SEEN_GHAST && stageOf(player) < Stage.filledPouch
        ? 'You need to make your own druid pouch to attack Ghasts.'
        : undefined;

const COUNTED: Record<number, string> = {
    [Stage.filledPouch]: "That's one Ghast, 2 more to kill.",
    [Stage.killedOne]: "That's two Ghasts, 1 more to kill.",
    [Stage.killedTwo]: "That's all three Ghasts!",
};

/**
 * One let go of as it falls (OSRS 1638, t4422 and t4511): for whoever struck the last blow and the most of them, as Lost City counts it; with
 * the quest done there is the prayer alone.
 */
export const ghastFalls = (action: NpcDyingAction): void => {
    const { npc, killer } = action;
    // The killer is who did the most; and somebody else may have struck it last
    if (!killer || !isPlayer(killer) || isUnsuspecting(npc, killer)) {
        return;
    }
    asItFalls(action, () => {
        if (!killer.inWorld) {
            return;
        }
        killer.skills.addExp('prayer', PRAYER);
        const stage = stageOf(killer);
        if (!isDone(killer) && COUNTED[stage]) {
            killer.sendMessage(COUNTED[stage]);
            stepsOn(killer, stage, stage + ONE_GHAST);
        }
    });
};

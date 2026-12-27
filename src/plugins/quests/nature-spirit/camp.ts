import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import type { PickupRule } from '@plugins/items/item-rules';
import { JOURNAL, MIRROR, Stage, stageOf } from './stages';

/** What lies about Filliman's camp: quest_druidspirit.rs2. UNVERIFIED (CQ-113), all of it. */
const BOWL = 'rs:washing_bowl';
const BOWL_AT = new Position(3437, 3337, 0);
const MIRROR_LIES_FOR = 200;

/** Under the bowl that lies there, and no other, is a mirror for whoever has none with them when it is taken. */
export const hidesMirror: PickupRule = (_player, itemId, bowl) => {
    if (itemId === gameId(BOWL) && bowl.position.equals(BOWL_AT)) {
        bowl.onTaken = by => {
            if (!by.inventory.has(MIRROR)) {
                by.instance.spawnWorldItem({ itemId: gameId(MIRROR), amount: 1 }, BOWL_AT.copy(), { owner: by, expires: MIRROR_LIES_FOR });
                by.sendMessage('You find a small mirror under the washing bowl.');
            }
        };
    }
    return undefined;
};

export const looksAtTree = ({ player }: ObjectInteractionAction): void => {
    player.sendMessage('It looks like a tree on a large rock with roots trailing down to the ground.');
};

/** The journal in the knot, until Filliman has it. */
export const searchesTree = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (player.inventory.has(JOURNAL) || stageOf(player) >= Stage.givenJournal) {
        player.sendMessage('You find nothing interesting.');
        return;
    }
    giveOrDrop(player, { itemId: gameId(JOURNAL), amount: 1 });
    await dialogue(
        [player],
        [
            item => [
                JOURNAL,
                `You search the strange rock. You find a knot and inside of it you discover a small tome. The words on the front are a bit vague, but you make out the words 'Tarlock' and 'journal'.`,
            ],
        ],
    );
};

export const readsJournal = async ({ player }: { player: Player }): Promise<void> => {
    await dialogue(
        [player],
        [
            item => [
                JOURNAL,
                `Most of the writing is pretty uninteresting, but something inside refers to a nature spirit. The requirements are:`,
            ],
            item => [
                JOURNAL,
                `'Something from nature', 'something with faith' and 'something of the spirit-to-become freely given'. It's all pretty vague.`,
            ],
        ],
    );
};

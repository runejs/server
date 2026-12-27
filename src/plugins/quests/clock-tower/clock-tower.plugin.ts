import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { setPickupRule } from '@plugins/items/item-rules';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { LEVERS, Loc, opensGate, pullsLever } from './cage';
import { BUCKET_OF_WATER, SPINDLES, WRONG_SPINDLES, fitsCog, guardsTheCogs, poursWater } from './cogs';
import { CLOCK_JOURNAL } from './journal';
import { KOJO, talkToKojo } from './kojo';
import { BACK_GATE, RAT_POISON, TROUGH, goesThroughBackGate, poisonsTrough } from './rats';
import { COGS, QUEST_ID, clockVarps, cogItem } from './stages';

setPickupRule('clock-tower cogs', guardsTheCogs);

const COINS = 'rs:coins';
const object = (objectId: number) => `rs:object/${objectId}` as const;

export default {
    pluginId: 'rs:clock_tower_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 49,
            name: 'Clock Tower',
            points: 1,
            journalHandler: CLOCK_JOURNAL,
            varps: clockVarps,
            onComplete: {
                /** UNVERIFIED (MF-193): Lost City's lines, and the jingle, which nobody has heard. salmoneus.net's picture of 5 February 2007 would settle the lines. */
                questCompleteWidget: {
                    title: 'You have completed the Clock Tower Quest!',
                    rewardText: ['500 Coins'],
                    itemId: gameId(COINS),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => giveOrDrop(player, { itemId: gameId(COINS), amount: 500 }),
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(KOJO, QUEST_ID, talkToKojo),
        {
            type: 'item_on_world_item',
            items: [{ item: BUCKET_OF_WATER, worldItem: cogItem('black') }],
            walkTo: true,
            handler: poursWater,
        },
        {
            type: 'item_on_object',
            objectIds: [...Object.values(SPINDLES), ...WRONG_SPINDLES].map(object),
            itemIds: COGS.map(cogItem),
            walkTo: true,
            handler: fitsCog,
        },
        { type: 'object_interaction', objectIds: LEVERS.map(object), options: 'pull', walkTo: true, handler: pullsLever },
        { type: 'object_interaction', objectIds: object(Loc.gate), options: 'open', walkTo: true, handler: opensGate },
        { type: 'item_on_object', objectIds: object(TROUGH), itemIds: RAT_POISON, walkTo: true, handler: poisonsTrough },
        { type: 'object_interaction', objectIds: object(BACK_GATE), options: 'go-through', walkTo: true, handler: goesThroughBackGate },
    ],
};

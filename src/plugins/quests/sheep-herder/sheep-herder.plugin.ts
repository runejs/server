import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { BRUMTY, talkToBrumty } from './brumty';
import { HALGRIVE, talkToHalgrive } from './halgrive';
import { HERDER_JOURNAL } from './journal';
import { ORBON, talkToOrbon } from './orbon';
import { BONES, Loc, ORES, burnsBones, goesThroughGate, refusesOre } from './pen';
import { cries, prods, usesOnSheep } from './sheep';
import { CATTLEPROD, FEED, FLOCKS, QUEST_ID, herderVarps } from './stages';

const COINS = 'rs:coins';
const object = (objectId: number) => `rs:object/${objectId}` as const;
/** A click comes in under the name of the form they are seen in. */
const SEEN = FLOCKS.map(({ seenAs }) => seenAs);

export default {
    pluginId: 'rs:sheep_herder_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 111,
            name: 'Sheep Herder',
            points: 4,
            journalHandler: HERDER_JOURNAL,
            varps: herderVarps,
            onComplete: {
                /** UNVERIFIED (MF-194): Lost City's lines, and the jingle, which nobody has heard. salmoneus.net's picture of 13 February 2007 would settle the lines. */
                questCompleteWidget: {
                    title: 'You have completed the Sheep Herder Quest!',
                    rewardText: ['3,100 Coins'],
                    itemId: gameId(COINS),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => giveOrDrop(player, { itemId: gameId(COINS), amount: 3100 }),
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(HALGRIVE, QUEST_ID, talkToHalgrive),
        ...classicTalkHooks(ORBON, QUEST_ID, talkToOrbon),
        ...classicTalkHooks(BRUMTY, QUEST_ID, talkToBrumty),
        { type: 'npc_init', npcs: FLOCKS.map(({ sheep }) => sheep), handler: cries },
        { type: 'npc_interaction', npcs: SEEN, options: 'prod', walkTo: true, handler: prods },
        { type: 'item_on_npc', npcs: SEEN, itemIds: [CATTLEPROD, FEED], walkTo: true, handler: usesOnSheep },
        {
            type: 'object_interaction',
            objectIds: [Loc.left, Loc.right].map(object),
            options: 'open',
            walkTo: true,
            handler: goesThroughGate,
        },
        { type: 'item_on_object', objectIds: object(Loc.incinerator), itemIds: BONES, walkTo: true, handler: burnsBones },
        { type: 'item_on_object', objectIds: object(Loc.incinerator), itemIds: ORES, walkTo: true, handler: refusesOre },
    ],
};

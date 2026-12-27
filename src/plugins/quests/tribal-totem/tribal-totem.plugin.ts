import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { TOTEM_JOURNAL } from './journal';
import { talkToKangaiMau } from './kangai-mau';
import {
    CHEST,
    LOCK,
    LOCKED_DOOR,
    STAIRS,
    climbsStairs,
    investigatesStairs,
    opensChest,
    pressesLock,
    searchesChest,
    shutsChest,
    triesLockedDoor,
} from './mansion';
import { BLOCK_CRATE, HANDELMORTS_CRATE, investigatesBlockCrate, investigatesHandelmortsCrate, labelsBlockCrate } from './parcels';
import { LABEL, QUEST_ID, TOTEM, totemVarps } from './stages';

const SWORDFISH = 'rs:swordfish';
const FISH = 5;

const object = <const Id extends number>(objectId: Id) => `rs:object/${objectId}` as const;
const clicked = { type: 'object_interaction', walkTo: true } as const;

export default {
    pluginId: 'rs:tribal_totem_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 123,
            name: 'Tribal Totem',
            points: 1,
            journalHandler: TOTEM_JOURNAL,
            varps: totemVarps,
            onComplete: {
                /** As on salmoneus.net's picture, kept on 10 February 2007. UNVERIFIED (CQ-116): the jingle, which nobody has heard. */
                questCompleteWidget: {
                    title: 'You have completed the Tribal Totem Quest!',
                    rewardText: ['1775 Thieving XP', 'Swordfish'],
                    itemId: gameId(TOTEM),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => {
                    player.skills.addExp('thieving', 1775);
                    for (let fish = 0; fish < FISH; fish++) {
                        giveOrDrop(player, { itemId: gameId(SWORDFISH), amount: 1 });
                    }
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks('rs:kangai_mau', QUEST_ID, talkToKangaiMau),
        { ...clicked, objectIds: object(HANDELMORTS_CRATE), options: 'investigate', handler: investigatesHandelmortsCrate },
        { ...clicked, objectIds: object(BLOCK_CRATE), options: 'investigate', handler: investigatesBlockCrate },
        { type: 'item_on_object', objectIds: object(BLOCK_CRATE), itemIds: LABEL, walkTo: true, handler: labelsBlockCrate },
        { ...clicked, objectIds: object(LOCKED_DOOR), options: 'open', handler: triesLockedDoor },
        { type: 'button', widgetId: LOCK.widgetId, buttonIds: [...LOCK.back, ...LOCK.forth, LOCK.enter], handler: pressesLock },
        { ...clicked, objectIds: object(STAIRS), options: 'climb-up', handler: climbsStairs },
        { ...clicked, objectIds: object(STAIRS), options: 'investigate', handler: investigatesStairs },
        { ...clicked, objectIds: object(CHEST.shut), options: 'open', scriptArriveDelay: true, handler: opensChest },
        { ...clicked, objectIds: object(CHEST.open), options: 'search', handler: searchesChest },
        { ...clicked, objectIds: object(CHEST.open), options: 'close', scriptArriveDelay: true, handler: shutsChest },
    ],
};

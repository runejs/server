import type { ItemOnObjectActionHook } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionActionHook, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { talkToKingRoald } from '@plugins/quests/shield-of-arrav/king-roald';
import { essenceOnDrezel, notedEssenceOnDrezel, talkToDrezelBelow } from './drezel-below';
import {
    keyOnCellDoor,
    openCellDoor,
    openCoffin,
    talkThroughCellDoor,
    talkToDrezelInCell,
    waterOnCoffin,
    waterOnDrezel,
} from './drezels-cell';
import { PRIEST_IN_PERIL_JOURNAL } from './journal';
import {
    bucketOnWell,
    climbDownEasternTrapdoor,
    closeEasternTrapdoor,
    openEasternTrapdoor,
    openGate,
    passBarrier,
    searchWell,
} from './mausoleum';
import { MONUMENTS, MONUMENT_THINGS, studyMonument, takeFromMonument, useOnMonument } from './monuments';
import {
    BLESSED_WATER,
    BUCKET,
    BUCKET_OF_WATER,
    COMPLETE,
    DREZEL,
    DREZEL_BELOW,
    ESSENCE,
    GOLDEN_KEY,
    IRON_KEY,
    KEY_MONK,
    KING_ROALD,
    MURKY_WATER,
    NOTED_ESSENCE,
    QUEST_ID,
    Stage,
    TEMPLE_GUARDIAN,
    VARP,
    WOLFBANE,
} from './stages';
import { knockAtTempleDoors, openTempleDoors } from './temple-doors';
import { guardianAttackRule, guardianDied, keyMonkDied } from './temple-guardian';

setAttackRule('priest-in-peril-temple-guardian', guardianAttackRule);

/** stat_advance(prayer, 1406), and on the scroll. */
const REWARD_PRAYER_XP = 1406;

const TEMPLE_DOORS = ['rs:object/3489', 'rs:object/3490'];
const CELL_DOOR = 'rs:object/3463';
const COFFIN = 'rs:object/3480';
const WELL = 'rs:object/3485';

const click = (objectIds: string | string[], options: string, handler: objectInteractionActionHandler): ObjectInteractionActionHook => ({
    type: 'object_interaction',
    objectIds,
    options,
    walkTo: true,
    handler,
});

const useOn = (
    objectIds: string | string[],
    itemIds: string | string[],
    handler: ItemOnObjectActionHook['handler'],
): ItemOnObjectActionHook => ({ type: 'item_on_object', objectIds, itemIds, walkTo: true, handler });

export default {
    pluginId: 'rs:priest_in_peril_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 98,
            name: 'Priest in Peril',
            points: 1,
            journalHandler: PRIEST_IN_PERIL_JOURNAL,
            varps: quest => [{ varp: VARP, value: quest.complete ? COMPLETE : Number(quest.progress) }],
            onComplete: {
                // As on _YOX1OcqCvI (18 April 2007, 8:41) and Nhgp_fe9Ld4 (9 March 2013, 13:36)
                questCompleteWidget: {
                    title: 'You have completed the Priest In Peril Quest!',
                    rewardText: ['1406 Prayer XP', 'Wolfbane dagger', 'Route to Canifis'],
                    itemId: gameId(WOLFBANE),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_2',
                },
                giveRewards: (player: Player): void => {
                    giveOrDrop(player, { itemId: gameId(WOLFBANE), amount: 1 });
                    player.skills.prayer.addExp(REWARD_PRAYER_XP);
                },
            },
        }),
    ],
    hooks: [
        // The king is Shield of Arrav's too, and answers for both
        ...classicTalkHooks(KING_ROALD, QUEST_ID, talkToKingRoald),
        ...classicTalkHooks(DREZEL, QUEST_ID, talkToDrezelInCell),
        ...classicTalkHooks(DREZEL_BELOW, QUEST_ID, talkToDrezelBelow),
        { type: 'item_on_npc', npcs: DREZEL, itemIds: MURKY_WATER, walkTo: true, handler: waterOnDrezel },
        { type: 'item_on_npc', npcs: DREZEL_BELOW, itemIds: ESSENCE, walkTo: true, handler: essenceOnDrezel },
        { type: 'item_on_npc', npcs: DREZEL_BELOW, itemIds: NOTED_ESSENCE, walkTo: true, handler: notedEssenceOnDrezel },
        { type: 'npc_death', npcs: TEMPLE_GUARDIAN, handler: guardianDied },
        { type: 'npc_death', npcs: KEY_MONK, handler: keyMonkDied },
        // The temple
        click(TEMPLE_DOORS, 'open', openTempleDoors),
        click(TEMPLE_DOORS, 'knock-at', knockAtTempleDoors),
        click(CELL_DOOR, 'open', openCellDoor),
        click(CELL_DOOR, 'talk-through', talkThroughCellDoor),
        useOn(CELL_DOOR, [IRON_KEY, GOLDEN_KEY], keyOnCellDoor),
        click(COFFIN, 'open', openCoffin),
        useOn(COFFIN, [BUCKET_OF_WATER, MURKY_WATER, BLESSED_WATER], waterOnCoffin),
        // The mausoleum below it
        click('rs:object/3444', 'open', openGate(Stage.findKey)),
        click('rs:object/3445', 'open', openGate(Stage.meetBelow)),
        click(WELL, 'search', searchWell),
        useOn(WELL, BUCKET, bucketOnWell),
        click(MONUMENTS, 'study', studyMonument),
        click(MONUMENTS, 'take-from', takeFromMonument),
        useOn(MONUMENTS, MONUMENT_THINGS, useOnMonument),
        click('rs:object/3443', 'pass-through', passBarrier),
        click('rs:object/3432', 'open', openEasternTrapdoor),
        click('rs:object/3433', 'climb-down', climbDownEasternTrapdoor),
        click('rs:object/3433', 'close', closeEasternTrapdoor),
    ],
};

import { gameId } from '@engine/config/item-keys';
import { setEquipRule } from '@engine/world/actor/player/equip-rules';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { mendWornItem } from '@plugins/items/mend-worn-items';
import { tells } from '@plugins/npcs/before-their-quests/tells';
import { plainTalk } from '@plugins/npcs/talk/plain-talk';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { Mood } from '@plugins/quests/mesanim';
import {
    ORDER,
    opensEquipmentRoom,
    opensHaroldsDoor,
    opensTenzingsBackDoor,
    opensTenzingsDoor,
    placesBall,
    readsCombination,
    readsIou,
} from './castle';
import { talkToDenulth } from './denulth';
import { CONTINUE, ROLL, TABLE, clicksAtTable, goesOnAtTable } from './dice';
import { talkToDunstan } from './dunstan';
import { talkToEohric } from './eohric';
import { DRINKS, offersHaroldADrink, talkToHarold } from './harold';
import { DEATH_PLATEAU_JOURNAL } from './journal';
import { END_OF_THE_WAY, readsDangerSign, seesThePlateau } from './mountain';
import { talkToSaba } from './saba';
import {
    CLIMBING_BOOTS,
    COMBINATION,
    DENULTH,
    DUNSTAN,
    EOHRIC,
    HAROLD,
    IOU,
    QUEST_ID,
    SABA,
    SPIKED_BOOTS,
    STEEL_CLAWS,
    TENZING,
    deathPlateauVarps,
    isDone,
} from './stages';
import { talkToTenzing } from './tenzing';

// "Trying to walk in these would be difficult. I'll carry them for now." is recorded (OSRS 3252 t2822). UNVERIFIED (CB-106): the other line, Lost City's alone
setEquipRule('death-plateau boots', (player, { key }) =>
    key === SPIKED_BOOTS
        ? ["Trying to walk in these would be difficult. I'll carry them for now."]
        : key === CLIMBING_BOOTS && !isDone(player)
          ? ["The sherpa's feet must be very small; I can't get them on."]
          : undefined,
);

const Loc = {
    stoneAtCorner: 3676,
    stoneAtSide: 3677,
    equipmentRoomDoor: 3743,
    haroldsDoor: 3747,
    tenzingsDoor: 3745,
    tenzingsBackDoor: 3746,
    dangerSign: 3742,
} as const;
const object = <const Id extends number>(objectId: Id) => `rs:object/${objectId}` as const;
const clicked = { type: 'object_interaction', walkTo: true } as const;

export default {
    pluginId: 'rs:death_plateau_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 51,
            name: 'Death Plateau',
            points: 1,
            journalHandler: DEATH_PLATEAU_JOURNAL,
            varps: deathPlateauVarps,
            onComplete: {
                /** UNVERIFIED (CB-106): Lost City's scroll; a picture of it of February 2007 is known (salmoneus.net), and not at hand. */
                questCompleteWidget: {
                    title: 'You have completed the Death Plateau Quest!',
                    rewardText: ['3000 Attack XP', 'Steel claws', 'Ability to make claws'],
                    itemId: gameId(STEEL_CLAWS),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => {
                    giveOrDrop(player, { itemId: gameId(STEEL_CLAWS), amount: 1 });
                    player.skills.addExp('attack', 3000);
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(DENULTH, QUEST_ID, talkToDenulth),
        ...classicTalkHooks(EOHRIC, QUEST_ID, talkToEohric),
        ...classicTalkHooks(HAROLD, QUEST_ID, talkToHarold),
        ...classicTalkHooks(DUNSTAN, QUEST_ID, talkToDunstan),
        ...classicTalkHooks(SABA, QUEST_ID, talkToSaba),
        ...classicTalkHooks(TENZING, QUEST_ID, talkToTenzing),
        // The castle's archers, and the one who was locked in
        tells(['rs:archer:1073', 'rs:archer:1074'], `The archer won't talk whilst on duty.`),
        plainTalk('rs:archer:1075', [
            player => [Mood.happy, `Hi!`],
            npc => [Mood.happy, `Thank goodness you opened that door! I've been trapped here since last night!`],
            player => [Mood.happy, `No problem!`],
        ]),
        { type: 'item_on_npc', npcs: HAROLD, itemIds: DRINKS, walkTo: true, handler: offersHaroldADrink },
        { type: 'item_on_npc', npcs: DUNSTAN, walkTo: true, handler: mendWornItem },
        { type: 'button', widgetId: TABLE, buttonIds: ROLL, handler: clicksAtTable },
        { type: 'widget_interaction', widgetIds: TABLE, childIds: CONTINUE, handler: goesOnAtTable },
        { type: 'item_interaction', itemIds: IOU, options: 'read', handler: readsIou },
        { type: 'item_interaction', itemIds: COMBINATION, options: 'read', handler: readsCombination },
        {
            type: 'item_on_object',
            objectIds: [object(Loc.stoneAtCorner), object(Loc.stoneAtSide)],
            itemIds: Object.keys(ORDER),
            walkTo: true,
            handler: placesBall,
        },
        { ...clicked, objectIds: object(Loc.equipmentRoomDoor), options: 'open', handler: opensEquipmentRoom },
        { ...clicked, objectIds: object(Loc.haroldsDoor), options: 'open', handler: opensHaroldsDoor },
        { ...clicked, objectIds: object(Loc.tenzingsDoor), options: 'open', handler: opensTenzingsDoor },
        { ...clicked, objectIds: object(Loc.tenzingsBackDoor), options: 'open', handler: opensTenzingsBackDoor },
        { ...clicked, objectIds: object(Loc.dangerSign), options: 'read', handler: readsDangerSign },
        { type: 'area_enter', areas: END_OF_THE_WAY, handler: seesThePlateau },
    ],
};

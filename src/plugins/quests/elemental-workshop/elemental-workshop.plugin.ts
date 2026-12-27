import type { ItemOnObjectActionHook } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionActionHook, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { setEquipRule } from '@engine/world/actor/player/equip-rules';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { BOOKCASE, cutsBook, readsBook, searchesBookcase } from './book';
import { FURNACE, TROUGHS, WORKBENCH, shieldRule, usesOnFurnace, usesOnTrough, usesOnWorkbench } from './forge';
import { WORKSHOP_JOURNAL } from './journal';
import { BELLOWS, Control, Lever, mendsBellows, pullsAirLever, pullsWaterLever, turnsControl } from './machines';
import { ROCK, minesRock } from './rocks';
import { BATTERED_BOOK, QUEST_ID, SHIELD, SLASHED_BOOK, workshopVarps } from './stages';
import {
    BOWL_BOXES,
    EMPTY_CRATES,
    HATCH,
    LEATHER_CRATE,
    NEEDLE_CRATE,
    STAIRS,
    Wall,
    goesDown,
    goesUp,
    isEmpty,
    searchesBoxes,
    searchesLeatherCrate,
    searchesNeedleCrate,
    triesHatch,
    triesWall,
    usesOnHatch,
    usesOnWall,
} from './way-in';

setEquipRule('elemental-workshop-shield', shieldRule);

const REWARD_XP = 5000;
const refs = (ids: number | number[]) => [ids].flat().map(id => `rs:object/${id}` as const);

const click = (ids: number | number[], options: string, handler: objectInteractionActionHandler): ObjectInteractionActionHook => ({
    type: 'object_interaction',
    objectIds: refs(ids),
    options,
    walkTo: true,
    handler,
});
const useOn = (ids: number | number[], handler: ItemOnObjectActionHook['handler']): ItemOnObjectActionHook => ({
    type: 'item_on_object',
    objectIds: refs(ids),
    walkTo: true,
    handler,
});

export default {
    pluginId: 'rs:elemental_workshop_i_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 58,
            name: 'Elemental Workshop I',
            points: 1,
            journalHandler: WORKSHOP_JOURNAL,
            varps: workshopVarps,
            onComplete: {
                /** As on the RuneScape wiki's picture of 1 October 2007. UNVERIFIED (MF-197): the jingle, which nobody has heard. */
                questCompleteWidget: {
                    title: 'You have completed the Elemental Workshop I Quest!',
                    pointsText: '1 Quest Point,',
                    rewardText: ['5000 Crafting XP,', '5000 Smithing XP,', 'The ability to make', 'elemental shields.'],
                    itemId: gameId(SHIELD),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => {
                    player.skills.addExp('crafting', REWARD_XP);
                    player.skills.addExp('smithing', REWARD_XP);
                },
            },
        }),
    ],
    hooks: [
        click(BOOKCASE, 'search', searchesBookcase),
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            itemIds: [BATTERED_BOOK, SLASHED_BOOK],
            options: 'read',
            handler: readsBook,
        },
        { type: 'item_on_item', items: [{ item1: BATTERED_BOOK }], handler: cutsBook },
        click([Wall.left, Wall.right], 'open', triesWall),
        useOn([Wall.left, Wall.right], usesOnWall),
        click(STAIRS.down, 'climb-down', goesDown),
        click(STAIRS.up, 'climb-up', goesUp),
        click(HATCH, 'open', triesHatch),
        useOn(HATCH, usesOnHatch),
        click(BOWL_BOXES, 'search', searchesBoxes),
        click(LEATHER_CRATE, 'search', searchesLeatherCrate),
        click(NEEDLE_CRATE, 'search', searchesNeedleCrate),
        click(EMPTY_CRATES, 'search', isEmpty),
        click(Object.values(Control), 'turn', turnsControl),
        click(Lever.water, 'pull', pullsWaterLever),
        click(Lever.air, 'pull', pullsAirLever),
        click(BELLOWS, 'fix', mendsBellows),
        useOn(TROUGHS, usesOnTrough),
        useOn(FURNACE, usesOnFurnace),
        useOn(WORKBENCH, usesOnWorkbench),
        { type: 'npc_interaction', npcs: ROCK, options: 'mine', walkTo: true, handler: minesRock },
    ],
};

import type { SpawnedItemInteractionAction } from '@engine/action/pipe/spawned-item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { handler as picksUp } from '@plugins/items/pickup-item.plugin';
import { BRANCH, BUSH, LOG, castsScroll, castsSickle, picks } from './bloom';
import { liftsBowl, looksAtTree, readsJournal, searchesTree } from './camp';
import { showsHim } from './filliman';
import { talkToUlizius } from './gate-guard';
import { GROTTO, dipsSickle, entersGrotto, leavesGrotto, searchesWater, talkToEither } from './grotto';
import { SPIRIT_JOURNAL } from './journal';
import { HARVESTS, SEEN_GHAST, fillsPouch, ghastFalls, mayStrikeGhast, usesOnPouch } from './pouch';
import { STONES, laysOnStone, searchesStone } from './ritual';
import {
    BLESSED_SICKLE,
    EMPTY_POUCH,
    FILLED_POUCH,
    FILLIMAN,
    JOURNAL,
    NATURE_SPIRIT,
    QUEST_ID,
    SICKLE,
    SPELL,
    spiritVarps,
} from './stages';

setAttackRule('nature-spirit', mayStrikeGhast);

const object = <const Id extends number>(objectId: Id) => `rs:object/${objectId}` as const;
const inPack = { type: 'item_interaction', widgets: widgets.inventory } as const;

/** Taken like anything else; what lies under it is the quest's. */
const takesBowl = async (action: SpawnedItemInteractionAction): Promise<void> => {
    const { player, worldItem } = action;
    const at = worldItem.position.copy();
    await picksUp(action);
    if (worldItem.removed) {
        liftsBowl(player, at);
    }
};

export default {
    pluginId: 'rs:nature_spirit_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 94,
            name: 'Nature Spirit',
            points: 2,
            journalHandler: SPIRIT_JOURNAL,
            varps: spiritVarps,
            onComplete: {
                /** The title and the order by a picture of 2006 that Lost City names (runeweb.net's, kept 29 December 2006); the sizes with CQ-113. */
                questCompleteWidget: {
                    title: "You have completed the 'Nature Spirit' Quest!",
                    rewardText: ['3,000 Crafting XP', '2,000 Hitpoints XP', '2,000 Defence XP'],
                    itemId: gameId(BLESSED_SICKLE),
                    modelZoom: 250,
                },
                giveRewards: (player: Player): void => {
                    player.skills.addExp('crafting', 3000);
                    player.skills.addExp('hitpoints', 2000);
                    player.skills.addExp('defence', 2000);
                },
            },
        }),
    ],
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:ulizius', options: 'talk-to', walkTo: true, handler: talkToUlizius },
        { type: 'npc_interaction', npcs: [FILLIMAN, NATURE_SPIRIT], options: 'talk-to', walkTo: true, handler: talkToEither },
        { type: 'item_on_npc', npcs: FILLIMAN, walkTo: true, handler: showsHim },
        { type: 'spawned_item_interaction', itemIds: 'rs:washing_bowl', options: 'pick-up', walkTo: true, handler: takesBowl },
        { type: 'object_interaction', objectIds: object(3517), options: 'look-at', walkTo: true, handler: looksAtTree },
        { type: 'object_interaction', objectIds: object(3517), options: 'search', walkTo: true, handler: searchesTree },
        { ...inPack, itemIds: JOURNAL, options: 'read', handler: readsJournal },
        {
            type: 'object_interaction',
            objectIds: Object.values(STONES).map(object),
            options: 'search',
            walkTo: true,
            handler: searchesStone,
        },
        { type: 'item_on_object', objectIds: [object(STONES.nature), object(STONES.spirit)], walkTo: true, handler: laysOnStone },
        { ...inPack, itemIds: SPELL, options: 'cast', handler: castsScroll },
        { ...inPack, itemIds: BLESSED_SICKLE, options: 'cast bloom', handler: castsSickle },
        {
            type: 'object_interaction',
            objectIds: [LOG, BUSH].map(({ blossoming }) => object(blossoming)),
            options: 'pick',
            walkTo: true,
            handler: picks,
        },
        { type: 'object_interaction', objectIds: object(BRANCH.blossoming), options: 'take-cutting', walkTo: true, handler: picks },
        { ...inPack, itemIds: [EMPTY_POUCH, FILLED_POUCH], options: 'fill', handler: fillsPouch },
        {
            type: 'item_on_item',
            items: [EMPTY_POUCH, FILLED_POUCH].flatMap(pouch => HARVESTS.map(harvest => ({ item1: harvest, item2: pouch }))),
            handler: usesOnPouch,
        },
        { type: 'npc_dying', npcs: SEEN_GHAST, handler: ghastFalls },
        { type: 'object_interaction', objectIds: object(GROTTO.enter), options: 'enter', walkTo: true, handler: entersGrotto },
        { type: 'object_interaction', objectIds: GROTTO.exits.map(object), options: 'exit', walkTo: true, handler: leavesGrotto },
        { type: 'object_interaction', objectIds: object(GROTTO.water), options: 'search', walkTo: true, handler: searchesWater },
        {
            type: 'item_on_object',
            objectIds: [object(GROTTO.water), object(GROTTO.altar)],
            itemIds: SICKLE,
            walkTo: true,
            handler: dipsSickle,
        },
    ],
};

import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { setDropRule } from '@plugins/items/item-rules';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { cookingSourceIds, sourceOf } from '@plugins/skills/cooking/cooking';
import { BURNTMEAT, talkToBurntmeat } from './burntmeat';
import { EADGARS_RUSE_JOURNAL } from './journal';
import { searchesBasket } from './laundry';
import { PETE, PINEAPPLE, VODKA, hidesParrot, parrotFlies, searchesRack, soaksPineapple, talkToPete, usesOnHatch } from './parrot';
import { Item, QUEST_ID, eadgarsRuseVarps } from './stages';
import { opensStoreroom, searchesGoutweed } from './storeroom';
import {
    THISTLE,
    UNFINISHED_RANARR,
    driedThistleInVial,
    driesThistle,
    mixesPotion,
    picksThistle,
    thistleInVial,
    thistleWithers,
} from './thistle';

setDropRule('eadgars-ruse parrot', parrotFlies);
setDropRule('eadgars-ruse thistle', thistleWithers);

const Loc = { hatch: 4043, rack: 3821, basket: 4039, goutweedCrate: 3822, storeroomDoor: 3810 } as const;
const object = <const Id extends number>(objectId: Id) => `rs:object/${objectId}` as const;
const clicked = { type: 'object_interaction', walkTo: true } as const;
const usedOn = { type: 'item_on_object', walkTo: true } as const;
const FIRES = cookingSourceIds()
    .filter(id => sourceOf(id) === 'fire')
    .map(object);

const HERBLORE_XP = 11_000;

export default {
    pluginId: 'rs:eadgars_ruse_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 57,
            name: "Eadgar's Ruse",
            points: 1,
            journalHandler: EADGARS_RUSE_JOURNAL,
            varps: eadgarsRuseVarps,
            onComplete: {
                /**
                 * As on the RuneScape wiki's picture of 20 November 2007, the herb's size too. UNVERIFIED (CB-115): the apostrophe, which one of October 2005 has not
                 * (runeweb.net, by Lost City's own note); and the jingle, which nobody has named. A film of 2006 settles both.
                 */
                questCompleteWidget: {
                    title: "You have completed Eadgar's Ruse!",
                    rewardText: ['11,000 Herblore XP', 'Trollheim Teleport'],
                    itemId: gameId(Item.goutweed),
                    modelZoom: 250,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => player.skills.herblore.addExp(HERBLORE_XP),
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(BURNTMEAT, QUEST_ID, talkToBurntmeat),
        { type: 'item_on_npc', npcs: BURNTMEAT, itemIds: Item.fakeMan, walkTo: true, handler: talkToBurntmeat },
        ...classicTalkHooks(PETE, QUEST_ID, talkToPete),
        { type: 'item_on_item', items: [{ item1: gameId(PINEAPPLE), item2: gameId(VODKA) }], handler: soaksPineapple },
        { ...usedOn, objectIds: object(Loc.hatch), itemIds: [Item.alcoChunks, PINEAPPLE, VODKA], handler: usesOnHatch },
        { ...clicked, objectIds: object(Loc.rack), options: 'search', handler: searchesRack },
        { ...usedOn, objectIds: object(Loc.rack), itemIds: Item.parrot, handler: hidesParrot },
        { ...clicked, objectIds: object(Loc.basket), options: 'search', handler: searchesBasket },
        { type: 'npc_interaction', npcs: THISTLE, options: 'pick', walkTo: true, handler: picksThistle },
        { ...usedOn, objectIds: FIRES, itemIds: Item.thistle, scriptArriveDelay: true, handler: driesThistle },
        ...(
            [
                [Item.thistle, thistleInVial],
                [Item.driedThistle, driedThistleInVial],
                [Item.groundThistle, mixesPotion],
            ] as const
        ).map(([thistle, handler]) => ({
            type: 'item_on_item',
            items: [{ item1: gameId(thistle), item2: gameId(UNFINISHED_RANARR) }],
            handler,
        })),
        { ...clicked, objectIds: object(Loc.storeroomDoor), options: 'open', handler: opensStoreroom },
        { ...usedOn, objectIds: object(Loc.storeroomDoor), itemIds: Item.key, handler: opensStoreroom },
        { ...clicked, objectIds: object(Loc.goutweedCrate), options: 'search', handler: searchesGoutweed },
    ],
};

import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { tells } from '@plugins/npcs/before-their-quests/tells';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { ALRENA, talkToAlrena } from './alrena';
import { opensBlackCross, opensCell, searchesBarrel, talkToPrisoner, usesKeyOnCell } from './black-cross';
import { opensBraveks, readsNote, talkToBravek, talkToClerk } from './civic-office';
import { talkToEdmond } from './edmond';
import { CUPBOARD, climbsIntoHole, digsPatch, opensCupboard, pours, searchesCupboard, shutsCupboard } from './garden';
import { talkToJethick } from './jethick';
import { PLAGUE_CITY_JOURNAL } from './journal';
import { climbsPipe, tiesRope, triesGrill } from './pipe';
import { opensRehnisons, talkToMilli, talkToParents } from './rehnisons';
import { readsScroll } from './scroll';
import { BRAVEK, EDMOND, ELENA_IN_CELL, Item, QUEST_ID, TED, isDone, notes, notesOf, plagueCityVarps } from './stages';

const Loc = {
    dugHole: 2532,
    grill: 11422,
    pipe: 2542,
    rehnisonsDoor: 2537,
    braveksDoor: 2528,
    blackCrossDoor: 2535,
    barrel: 2530,
} as const;
const object = <const Id extends number>(objectId: Id) => `rs:object/${objectId}` as const;
const clicked = { type: 'object_interaction', walkTo: true } as const;
const usedOn = { type: 'item_on_object', walkTo: true } as const;

const PATCHES = [object(2531), object(2532)];
const CELL = object(2526);
const ELENAS_HOUSE = { door: 2054, leaf: 2055 };
/** The sewer under the two cities, from the mud pile to the pipe. */
const SEWER = { x: 2500, y: 9728, w: 40, h: 50, level: 0 };

/** Edmond is up in his garden again once the player has left him down there after the end, so that he does not go before their eyes. UNVERIFIED (CB-119): when he goes no source says; a film would show it. */
const edmondIsUp = (player: Player): void => {
    if (notesOf(player).edmondIsBelow) {
        notes(player, { edmondIsBelow: undefined });
    }
};

const opensElenas: objectInteractionActionHandler = async ({ player, object }) => {
    const entering = onDoorAxis(player, object);
    if (entering && !isDone(player)) {
        player.sendMessage('The door is locked.');
        return;
    }
    await walkThroughDoor(player, object, ELENAS_HOUSE.leaf, entering);
};

export default {
    pluginId: 'rs:plague_city_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 97,
            name: 'Plague City',
            points: 1,
            journalHandler: PLAGUE_CITY_JOURNAL,
            varps: plagueCityVarps,
            onComplete: {
                /**
                 * As on both wikis' pictures (21 November 2007 and 15 March 2013), the mask's size too. UNVERIFIED (CB-120): the jingle, which nobody
                 * has named. A film with its sound settles it.
                 */
                questCompleteWidget: {
                    rewardText: ['Ardougne teleport spell', '2425 Mining XP'],
                    itemId: gameId(Item.mask),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => player.skills.mining.addExp(2425),
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(EDMOND, QUEST_ID, talkToEdmond),
        ...classicTalkHooks(ALRENA, QUEST_ID, talkToAlrena),
        ...classicTalkHooks('rs:jethick', QUEST_ID, talkToJethick),
        ...classicTalkHooks([TED, 'rs:martha_rehnison'], QUEST_ID, talkToParents),
        ...classicTalkHooks('rs:milli_rehnison', QUEST_ID, talkToMilli),
        tells('rs:billy_rehnison', `Billy isn't interested in talking.`),
        ...classicTalkHooks('rs:clerk', QUEST_ID, talkToClerk),
        ...classicTalkHooks(BRAVEK, QUEST_ID, talkToBravek),
        ...classicTalkHooks(ELENA_IN_CELL, QUEST_ID, talkToPrisoner),
        { type: 'item_on_npc', npcs: BRAVEK, itemIds: Item.cure, walkTo: true, handler: talkToBravek },

        { ...usedOn, objectIds: PATCHES, itemIds: Item.spade, handler: digsPatch },
        { ...usedOn, objectIds: PATCHES, itemIds: 'rs:bucket_of_water', handler: pours },
        { ...clicked, objectIds: object(Loc.dugHole), options: 'climb-down', handler: climbsIntoHole },
        { ...clicked, objectIds: object(CUPBOARD.shut), options: 'open', handler: opensCupboard },
        { ...clicked, objectIds: object(CUPBOARD.open), options: 'search', handler: searchesCupboard },
        { ...clicked, objectIds: object(CUPBOARD.open), options: 'close', handler: shutsCupboard },

        { ...clicked, objectIds: object(Loc.grill), options: 'open', handler: triesGrill },
        { ...usedOn, objectIds: [object(Loc.grill), object(Loc.pipe)], itemIds: Item.rope, handler: tiesRope },
        { ...clicked, objectIds: object(Loc.pipe), options: 'climb-up', handler: climbsPipe },
        { type: 'area_leave', areas: SEWER, handler: ({ player }: { player: Player }) => edmondIsUp(player) },
        { type: 'player_init', handler: ({ player }: { player: Player }) => edmondIsUp(player) },

        { ...clicked, objectIds: object(Loc.rehnisonsDoor), options: 'open', handler: opensRehnisons },
        { ...clicked, objectIds: object(Loc.braveksDoor), options: 'open', handler: opensBraveks },
        { ...clicked, objectIds: object(Loc.blackCrossDoor), options: 'open', handler: opensBlackCross },
        { ...clicked, objectIds: object(Loc.barrel), options: 'search', handler: searchesBarrel },
        { ...clicked, objectIds: CELL, options: 'open', handler: opensCell },
        { ...usedOn, objectIds: CELL, itemIds: Item.key, handler: usesKeyOnCell },
        { ...clicked, objectIds: object(ELENAS_HOUSE.door), options: 'open', handler: opensElenas },

        { type: 'item_interaction', widgets: widgets.inventory, itemIds: Item.note, options: 'read', handler: readsNote },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: Item.scroll, options: 'read', handler: readsScroll },
    ],
};

import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { setFragile } from '@plugins/items/teleports/crossing';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { talkToElena } from './elena';
import { meetsChancy, meetsDaVinci, meetsHops, talkToChancy, talkToDaVinci, talkToHops } from './errands';
import { opensBedroom, talkToGuidor, talkToWife } from './guidor';
import {
    opensGate,
    opensHeadquarters,
    opensUpstairs,
    searchesCrate,
    searchesForGown,
    sickMournerDies,
    spoilsStew,
    talkToIllMourner,
    talkToNurse,
    talkToSickMourner,
    triesTrapdoor,
    usesKeyOnGate,
} from './headquarters';
import { BIOHAZARD_JOURNAL } from './journal';
import { talkToLathas } from './king-lathas';
import { talkToKilron, talkToOmart } from './ladder';
import {
    FEED_CUPBOARD,
    GOWN_CUPBOARD,
    looksAtFence,
    opensCage,
    opensCupboard,
    searchesForFeed,
    shutsCupboard,
    talkToJerico,
    talkToTowerMourner,
    throwsFeed,
} from './pigeons';
import { breakInCrossing, breakInFight, isSearched, talkToChemist } from './samples';
import { ELENA, Item, JERICO, KILRON, OMART, QUEST_ID, SICK_MOURNER, WATCHTOWER_MOURNER, biohazardVarps } from './stages';

setFragile('biohazard samples', breakInCrossing);

const Loc = { mournersStew: 2043, headquartersDoor: 2036, upstairsDoor: 2034, crate: 2064, trapdoor: 8783, guidorsDoor: 2032 } as const;
const object = <const Id extends number>(objectId: Id) => `rs:object/${objectId}` as const;
const clicked = { type: 'object_interaction', walkTo: true } as const;
const usedOn = { type: 'item_on_object', walkTo: true } as const;
const FENCE = object(2067);
const QUARTERS_GATE = [object(2058), object(2060)];
/** The mourners in the watchtower stand behind its fence. UNVERIFIED (CB-121): from how far they are spoken to. A film would show it. */
const OVER_THE_FENCE = 3;
const VARROCK_GATE = [object(2050), object(2051)];

export default {
    pluginId: 'rs:biohazard_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 47,
            name: 'Biohazard',
            points: 3,
            journalHandler: BIOHAZARD_JOURNAL,
            varps: biohazardVarps,
            onComplete: {
                /**
                 * As on both wikis' pictures (18 November 2007 and 15 March 2013), the distillator's size too; Lost City has two lines more, which
                 * neither has. UNVERIFIED (CB-121): the jingle, which nobody has named. A film with its sound settles it.
                 */
                questCompleteWidget: {
                    rewardText: ['1250 Thieving XP'],
                    itemId: gameId(Item.distillator),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => player.skills.thieving.addExp(1250),
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(ELENA, QUEST_ID, talkToElena),
        ...classicTalkHooks(JERICO, QUEST_ID, talkToJerico),
        ...classicTalkHooks(OMART, QUEST_ID, talkToOmart),
        ...classicTalkHooks(KILRON, QUEST_ID, talkToKilron),
        ...classicTalkHooks(WATCHTOWER_MOURNER, QUEST_ID, talkToTowerMourner, { approachRange: OVER_THE_FENCE }),
        { ...clicked, objectIds: [object(FEED_CUPBOARD.shut), object(GOWN_CUPBOARD.shut)], options: 'open', handler: opensCupboard },
        { ...clicked, objectIds: [object(FEED_CUPBOARD.open), object(GOWN_CUPBOARD.open)], options: 'close', handler: shutsCupboard },
        { ...clicked, objectIds: object(FEED_CUPBOARD.open), options: 'search', handler: searchesForFeed },
        { ...clicked, objectIds: FENCE, options: 'investigate', handler: looksAtFence },
        { ...usedOn, objectIds: FENCE, itemIds: Item.feed, handler: throwsFeed },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: Item.pigeons, options: 'open', handler: opensCage },

        { ...usedOn, objectIds: object(Loc.mournersStew), itemIds: Item.apple, handler: spoilsStew },
        ...classicTalkHooks('rs:nurse_sarah', QUEST_ID, talkToNurse),
        { ...clicked, objectIds: object(GOWN_CUPBOARD.open), options: 'search', handler: searchesForGown },
        { ...clicked, objectIds: object(Loc.headquartersDoor), options: 'open', handler: opensHeadquarters },
        { ...clicked, objectIds: object(Loc.upstairsDoor), options: 'open', handler: opensUpstairs },
        { ...clicked, objectIds: QUARTERS_GATE, options: 'open', handler: opensGate },
        { ...usedOn, objectIds: QUARTERS_GATE, itemIds: Item.key, handler: usesKeyOnGate },
        { ...clicked, objectIds: object(Loc.crate), options: 'search', handler: searchesCrate },
        { ...clicked, objectIds: object(Loc.trapdoor), options: 'open', handler: triesTrapdoor },
        ...classicTalkHooks('rs:mourner:371', QUEST_ID, talkToIllMourner),
        ...classicTalkHooks(SICK_MOURNER, QUEST_ID, talkToSickMourner),
        { type: 'npc_death', npcs: SICK_MOURNER, handler: sickMournerDies },

        { type: 'combat_hit', handler: breakInFight },
        ...classicTalkHooks('rs:chemist', QUEST_ID, talkToChemist),
        ...classicTalkHooks('rs:chancy', QUEST_ID, talkToChancy),
        ...classicTalkHooks('rs:da_vinci', QUEST_ID, talkToDaVinci),
        ...classicTalkHooks('rs:hops', QUEST_ID, talkToHops),
        ...classicTalkHooks('rs:chancy:339', QUEST_ID, meetsChancy),
        ...classicTalkHooks('rs:da_vinci:337', QUEST_ID, meetsDaVinci),
        ...classicTalkHooks('rs:hops:341', QUEST_ID, meetsHops),
        { ...clicked, objectIds: VARROCK_GATE, options: 'open', priority: 10, mayPass: true, handler: isSearched },

        { ...clicked, objectIds: object(Loc.guidorsDoor), options: 'open', handler: opensBedroom },
        ...classicTalkHooks('rs:guidor_s_wife', QUEST_ID, talkToWife),
        ...classicTalkHooks('rs:guidor', QUEST_ID, talkToGuidor),
        ...classicTalkHooks('rs:king_lathas', QUEST_ID, talkToLathas),
    ],
};

import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { CANNON_JOURNAL } from './journal';
import { talkToLawgof } from './lawgof';
import { LOLLKS_CRATE, OTHER_CRATES, findsBase, searchesCrate, searchesLollksCrate, talkToLollk } from './lollk';
import { NULODIONS_DOOR, opensNulodionsDoor, talkToNulodion } from './nulodion';
import { hammersAt, inspectsBroken, inspectsWhole } from './railings';
import { CANNON, WINDOW, firesCannon, inspectsCannon, picksUpCannon, pressesPart, usesToolkit } from './repair';
import { HAMMER, LAWGOF, LOLLK, NULODION, QUEST_ID, RAILING, RAILINGS, TOOLKIT, cannonVarps } from './stages';
import { REMAINS_OBJECT, TOP_LADDER, climbsToTop, takesRemains } from './tower';

const refs = (ids: number | readonly number[]) => [ids].flat().map(id => `rs:object/${id}` as const);
const clicked = { type: 'object_interaction', walkTo: true } as const;
const Loc = { wholeRailing: 15601, goblinCave: 2 } as const;

export default {
    pluginId: 'rs:dwarf_cannon_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 56,
            name: 'Dwarf Cannon',
            points: 1,
            journalHandler: CANNON_JOURNAL,
            varps: cannonVarps,
            onComplete: {
                /** As on salmoneus.net's picture, on its page by 7 November 2006. UNVERIFIED (CQ-122): the jingle, which nobody has heard. */
                questCompleteWidget: {
                    title: 'You have completed the Dwarf Cannon Quest!',
                    rewardText: ['750 Crafting XP', 'Permission to purchase and', 'use the Dwarf Multicannon'],
                    itemId: gameId(TOOLKIT),
                    modelZoom: 250,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => player.skills.addExp('crafting', 750),
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(LAWGOF, QUEST_ID, talkToLawgof),
        ...classicTalkHooks(NULODION, QUEST_ID, talkToNulodion),
        ...classicTalkHooks(LOLLK, QUEST_ID, talkToLollk),
        // The stockade
        { ...clicked, objectIds: refs(RAILINGS), options: 'inspect', handler: inspectsBroken },
        { ...clicked, objectIds: refs(Loc.wholeRailing), options: 'inspect', handler: inspectsWhole },
        { type: 'item_on_object', objectIds: refs(RAILINGS), itemIds: RAILING, walkTo: true, handler: inspectsBroken },
        { type: 'item_on_object', objectIds: refs(Loc.wholeRailing), itemIds: RAILING, walkTo: true, handler: inspectsWhole },
        { type: 'item_on_object', objectIds: refs([...RAILINGS, Loc.wholeRailing]), itemIds: HAMMER, walkTo: true, handler: hammersAt },
        // The watch tower
        { ...clicked, objectIds: refs(TOP_LADDER), options: 'climb-up', scriptArriveDelay: true, handler: climbsToTop },
        { ...clicked, objectIds: refs(REMAINS_OBJECT), options: 'take', handler: takesRemains },
        // The goblins' cave
        {
            ...clicked,
            objectIds: refs(Loc.goblinCave),
            options: 'enter',
            arriveDelay: false,
            priority: 10,
            mayPass: true,
            handler: findsBase,
        },
        { ...clicked, objectIds: refs(LOLLKS_CRATE), options: 'search', handler: searchesLollksCrate },
        { ...clicked, objectIds: refs(OTHER_CRATES), options: 'search', handler: searchesCrate },
        // The cannon
        { ...clicked, objectIds: refs(CANNON), options: 'inspect', handler: inspectsCannon },
        { ...clicked, objectIds: refs(CANNON), options: 'fire', handler: firesCannon },
        { ...clicked, objectIds: refs(CANNON), options: 'pick-up', handler: picksUpCannon },
        { type: 'item_on_object', objectIds: refs(CANNON), itemIds: TOOLKIT, walkTo: true, handler: usesToolkit },
        {
            type: 'button',
            widgetId: WINDOW.widgetId,
            buttonIds: [...WINDOW.tools, ...Object.values(WINDOW.parts)],
            handler: pressesPart,
        },
        { ...clicked, objectIds: refs(NULODIONS_DOOR), options: 'open', handler: opensNulodionsDoor },
    ],
};

import { PASS, type npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { setPickupRule } from '@plugins/items/item-rules';
import { byItself } from '@plugins/npcs/by-itself';
import { GUARD, QUEST_ID, THREAD, isUnderWay, murderVarps } from './case';
import {
    DAGGER,
    EVIDENCE_POTS,
    FLOUR_ON_PUNGENT_POT,
    FLOUR_ON_THING,
    FLYPAPER_ON_THING,
    PRINT_ON_PRINT,
    PUNGENT_POT,
    SILVER,
    comparesPrints,
    flourOnPungentPot,
    flourOnThing,
    flypaperOnThing,
    leavesThread,
    looksAtGate,
    looksAtWindow,
    looksInSacks,
    potOnFlour,
    searchesBarrel,
    staysOnFloor,
    takesDagger,
    takesFlour,
    takesPot,
} from './evidence';
import { talkToGossip } from './gossip';
import { talkToGuard } from './guards';
import { MURDER_JOURNAL } from './journal';
import { SERVANT_KEYS, SUSPECT_KEYS, talkToServant, talkToSuspect } from './people';
import { PLACE_IDS, looksAtPlace } from './places';
import { talkToSalesman } from './salesman';

const object = (...ids: number[]) => ids.map(id => `rs:object/${id}` as const);
const clicked = { type: 'object_interaction', walkTo: true } as const;
const onFloor = { type: 'spawned_item_interaction', options: 'pick-up', walkTo: true } as const;

const FLOUR_BARREL = 'rs:object/2662';
const SACKS = 'rs:object/2663';
const GATE = ['rs:object/2664', 'rs:object/2665'];
const WINDOW = 'rs:object/2666';

/**
 * Talked to as in any classic quest (classicTalkHooks), but after what else the same person is asked for: Donovan for a clue (priority 2), the salesman by
 * whoever is on The Fremennik Trials (10).
 */
const talk = (npcs: string | string[], handler: npcInteractionActionHandler, underWay = 1) => {
    const asked = { type: 'npc_interaction', npcs, options: 'talk-to', walkTo: true, mayPass: true } as const;
    return [
        {
            ...asked,
            priority: underWay,
            handler: (action: Parameters<typeof handler>[0]) => (isUnderWay(action.player) ? handler(action) : PASS),
        },
        { ...asked, priority: -10, handler },
    ];
};

/** murder_mystery_guarddog's timer. UNVERIFIED (MT-89). */
const BARKS_AFTER = [1, 40] as const;

const REWARD = 2_000;

// Theirs is another way of taking them, below. Telekinetic Grab fetches them all the same: Lost City names what it does not, and these are not among it
setPickupRule('murder-mystery', (_player, itemId) => (staysOnFloor(itemId) ? [] : undefined));

export default {
    pluginId: 'rs:murder_mystery_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 93,
            name: 'Murder Mystery',
            points: 3,
            journalHandler: MURDER_JOURNAL,
            varps: murderVarps,
            onComplete: {
                /** As on the RuneScape wiki's picture of 9 May 2007, before the quest was remade. UNVERIFIED (MT-89): the jingle, which nobody has heard. */
                questCompleteWidget: {
                    title: 'You have completed the Murder Mystery Quest!',
                    rewardText: ['2000 coins', '1406 Crafting XP'],
                    itemId: gameId('rs:coins'),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => {
                    player.skills.addExp('crafting', 1406);
                    giveOrDrop(player, { itemId: gameId('rs:coins'), amount: REWARD });
                },
            },
        }),
    ],
    hooks: [
        ...talk(GUARD, talkToGuard),
        ...talk(SUSPECT_KEYS, talkToSuspect),
        ...talk(SERVANT_KEYS, talkToServant),
        ...talk('rs:gossip', talkToGossip),
        ...talk('rs:poison_salesman', talkToSalesman),
        { type: 'npc_init', npcs: 'rs:sinclair_guard_dog', handler: byItself(BARKS_AFTER, (dog: Npc) => dog.say('BARK')) },
        // What there is to see
        { ...clicked, objectIds: object(...Object.values(SILVER).map(({ barrel }) => barrel)), options: 'search', handler: searchesBarrel },
        { ...clicked, objectIds: object(...PLACE_IDS), options: 'investigate', handler: looksAtPlace },
        { ...clicked, objectIds: GATE, options: 'investigate', handler: looksAtGate },
        { ...clicked, objectIds: WINDOW, options: 'investigate', scriptArriveDelay: true, handler: looksAtWindow },
        { ...clicked, objectIds: SACKS, options: 'investigate', handler: looksInSacks },
        { ...clicked, objectIds: FLOUR_BARREL, options: 'take from', handler: takesFlour },
        {
            type: 'item_on_object',
            objectIds: FLOUR_BARREL,
            itemIds: ['rs:pot', ...EVIDENCE_POTS],
            walkTo: true,
            handler: potOnFlour,
        },
        { ...onFloor, itemIds: DAGGER, handler: takesDagger },
        { ...onFloor, itemIds: PUNGENT_POT, handler: takesPot },
        { ...onFloor, itemIds: Object.values(THREAD), handler: leavesThread },
        // Finger prints
        { type: 'item_on_item', items: FLOUR_ON_THING, handler: flourOnThing },
        { type: 'item_on_item', items: FLOUR_ON_PUNGENT_POT, handler: flourOnPungentPot },
        { type: 'item_on_item', items: FLYPAPER_ON_THING, handler: flypaperOnThing },
        { type: 'item_on_item', items: PRINT_ON_PRINT, handler: comparesPrints },
    ],
};

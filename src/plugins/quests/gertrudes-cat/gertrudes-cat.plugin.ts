import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { SHILOP, WILOUGH, talkToBoy } from './boys';
import {
    FLUFFS,
    MEWING_CRATE,
    givenToFluffs,
    mews,
    pickUpFluffs,
    searchEmpty,
    searchMewingCrate,
    seasons,
    strokeFluffs,
    talkToFluffs,
} from './fluffs';
import { talkToGertrude } from './gertrude';
import { GERTRUDES_CAT_JOURNAL } from './journal';
import { QUEST_ID, catVarps } from './stages';

const REWARD_XP = 1525;
/** npc_gertrudescat_head */
const CAT_HEAD = 6435;
const npc = (npcs: string | string[], options: string, handler: unknown) => ({
    type: 'npc_interaction',
    npcs,
    options,
    walkTo: true,
    priority: -10,
    mayPass: true,
    handler,
});

export default {
    pluginId: 'rs:gertrudes_cat',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 68,
            name: "Gertrude's Cat",
            points: 1,
            journalHandler: GERTRUDES_CAT_JOURNAL,
            varps: catVarps,
            onComplete: {
                questCompleteWidget: {
                    // Old School's of May and June 2013 (the OSRS wiki's first pictures of it), stop and all
                    title: "You have completed the Gertrude's Cat Quest!",
                    rewardText: ['A kitten!', '1525 Cooking XP', 'A chocolate cake', 'A bowl of stew.', 'Raise cats.'],
                    // A cat's head, as there
                    modelId: CAT_HEAD,
                    // UNVERIFIED (GC-11): how large. Measured against that picture it will be settled
                    modelZoom: 260,
                    // UNVERIFIED (GC-11): nobody has heard which of the three it is. A film of the scroll would settle it
                    // UNVERIFIED (GC-39): nobody has heard which of the three it is. A film of the scroll with its sound would settle it
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => player.skills.addExp('cooking', REWARD_XP),
            },
        }),
    ],
    hooks: [
        npc('rs:gertrude', 'talk-to', talkToGertrude),
        npc([SHILOP, WILOUGH], 'talk-to', talkToBoy),
        npc(FLUFFS, 'pick-up', pickUpFluffs),
        npc(FLUFFS, 'stroke', strokeFluffs),
        npc(FLUFFS, 'talk-to', talkToFluffs),
        { type: 'item_on_npc', npcs: FLUFFS, walkTo: true, handler: givenToFluffs },
        npc(MEWING_CRATE, 'search', searchMewingCrate),
        { type: 'npc_init', npcs: MEWING_CRATE, handler: ({ npc: crate }: { npc: Npc }) => void mews(crate) },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/2619',
            options: 'search',
            walkTo: true,
            priority: -10,
            mayPass: true,
            handler: searchEmpty('barrel'),
        },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/2620',
            options: 'search',
            walkTo: true,
            priority: -10,
            mayPass: true,
            handler: searchEmpty('crate'),
        },
        {
            type: 'item_on_item',
            items: [{ item1: 'rs:doogle_leaves', item2: 'rs:raw_sardine' }],
            handler: ({ player }: { player: Player }) => seasons(player),
        },
    ],
};

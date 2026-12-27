import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { talkToAnita } from './anita';
import { STRONGHOLD_GATE, opensStrongholdGate, talkToFemi } from './femi';
import { talkToErrdo } from './flight';
import { foremanIsKilled, talkToForeman } from './foreman';
import { talkToGlough } from './glough';
import { talkToHazelmere } from './hazelmere';
import {
    CHEST,
    CUPBOARD,
    PILLARS,
    TRAPDOOR as TOWER_TRAPDOOR,
    TREE,
    climbsDownTree,
    climbsTree,
    opensCupboard,
    opensTrapdoor as opensTowerTrapdoor,
    putsOnPillar,
    searchesCupboard,
    shutsCupboard,
    triesChest,
    unlocksChest,
} from './house';
import { TREE_JOURNAL } from './journal';
import { talkToKing } from './king';
import { readsOrder, readsPlans, readsScroll } from './papers';
import { TOP_OF_TREE, seesCharlie, talkToCharlie } from './prison';
import { MINE_ROOTS, ROOTS, TRAPDOOR, opensTrapdoor, pushesRoots, searchesRoot } from './roots';
import { GATE, WORKERS, opensGate, talkToWorker } from './shipyard';
import {
    ANITA,
    CHARLIE,
    DEMON,
    ERRDO,
    FEMI,
    FOREMAN,
    GLOUGH,
    GLOUGHS_KEY,
    HAZELMERE,
    HAZELMERES_SCROLL,
    KING,
    ORDER,
    PLANS,
    QUEST_ID,
    ROCK,
    treeVarps,
} from './stages';
import { demonIsKilled, isNotAfterYou } from './trap';

setAttackRule('the-grand-tree', isNotAfterYou);

const object = <const Id extends number>(objectId: Id) => `rs:object/${objectId}` as const;
const clicked = { type: 'object_interaction', walkTo: true } as const;
const inPack = { type: 'item_interaction', widgets: widgets.inventory, options: 'read' } as const;
/** Lost City's "no range": from as far as one is seen, for he is behind bars. */
const THROUGH_BARS = 10;

const sees = ({ player }: { player: Player }): void => void seesCharlie(player);

export default {
    pluginId: 'rs:the_grand_tree_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 72,
            name: 'The Grand Tree',
            points: 5,
            journalHandler: TREE_JOURNAL,
            varps: treeVarps,
            onComplete: {
                /** As on salmoneus.net's picture, kept on 4 February 2007. UNVERIFIED (CQ-119): the jingle, which nobody has heard. */
                questCompleteWidget: {
                    title: 'You have completed the Grand Tree Quest!',
                    rewardText: ['7900 Agility XP', '18,400 Attack XP', '2150 Magic XP'],
                    itemId: gameId(ROCK),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => {
                    player.skills.addExp('agility', 7900);
                    player.skills.addExp('attack', 18_400);
                    player.skills.addExp('magic', 2150);
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(KING, QUEST_ID, talkToKing),
        ...classicTalkHooks(HAZELMERE, QUEST_ID, talkToHazelmere),
        ...classicTalkHooks(GLOUGH, QUEST_ID, talkToGlough),
        ...classicTalkHooks(CHARLIE, QUEST_ID, talkToCharlie, { approachRange: THROUGH_BARS }),
        ...classicTalkHooks(ANITA, QUEST_ID, talkToAnita),
        ...classicTalkHooks(FOREMAN, QUEST_ID, talkToForeman),
        ...classicTalkHooks(FEMI, QUEST_ID, talkToFemi),
        ...classicTalkHooks(WORKERS, QUEST_ID, talkToWorker),
        { type: 'npc_interaction', npcs: ERRDO, options: 'talk-to', walkTo: true, priority: 10, mayPass: true, handler: talkToErrdo },
        { type: 'npc_death', npcs: FOREMAN, handler: foremanIsKilled },
        { type: 'npc_death', npcs: DEMON, handler: demonIsKilled },
        { type: 'area_enter', areas: TOP_OF_TREE, handler: sees },
        { type: 'player_init', handler: sees },
        { ...clicked, objectIds: object(STRONGHOLD_GATE), options: 'open', arriveDelay: false, first: true, handler: opensStrongholdGate },
        { ...clicked, objectIds: [object(GATE.left), object(GATE.right)], options: 'open', handler: opensGate },
        { ...clicked, objectIds: object(CUPBOARD.shut), options: 'open', scriptArriveDelay: true, handler: opensCupboard },
        { ...clicked, objectIds: object(CUPBOARD.open), options: 'search', handler: searchesCupboard },
        { ...clicked, objectIds: object(CUPBOARD.open), options: 'close', scriptArriveDelay: true, handler: shutsCupboard },
        { ...clicked, objectIds: object(CHEST.shut), options: 'open', handler: triesChest },
        {
            type: 'item_on_object',
            objectIds: object(CHEST.shut),
            itemIds: GLOUGHS_KEY,
            walkTo: true,
            scriptArriveDelay: true,
            handler: unlocksChest,
        },
        { ...clicked, objectIds: object(TREE.up), options: 'climb-up', scriptArriveDelay: true, handler: climbsTree },
        { ...clicked, objectIds: object(TREE.down), options: 'climb-down', scriptArriveDelay: true, handler: climbsDownTree },
        { type: 'item_on_object', objectIds: PILLARS.map(object), walkTo: true, handler: putsOnPillar },
        { ...clicked, objectIds: object(TOWER_TRAPDOOR.shut), options: 'open', handler: opensTowerTrapdoor },
        { ...clicked, objectIds: object(TRAPDOOR.id), options: 'open', handler: opensTrapdoor },
        { ...clicked, objectIds: ROOTS.map(object), options: 'search', scriptArriveDelay: true, handler: searchesRoot },
        { ...clicked, objectIds: object(MINE_ROOTS), options: 'push', handler: pushesRoots },
        { ...inPack, itemIds: HAZELMERES_SCROLL, handler: readsScroll },
        { ...inPack, itemIds: ORDER, handler: readsOrder },
        { ...inPack, itemIds: PLANS, handler: readsPlans },
    ],
};

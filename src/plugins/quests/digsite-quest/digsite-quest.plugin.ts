import type { ItemInteractionActionHook, itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnNpcActionHook } from '@engine/action/pipe/item-on-npc.action';
import type { ItemOnObjectActionHook } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionActionHook, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { CURATOR } from '@plugins/quests/shield-of-arrav/stages';
import { BRICKS, TABLET_PLACE, searchesBricks, showsDroppedTablet, takesTablet, usesOnBricks } from './cavern';
import { MIXTURES, explodesWhenDropped, grindsCharcoal, mixes } from './chemistry';
import { ON_CURATOR, usesOnCurator } from './curator';
import { SOIL, SPECIMEN_TRAY, searchesTray, usesOnSoil } from './dig';
import { CERTIFICATES, looksAtCertificate, talkToExaminer, usesLetterOnExaminer } from './exams';
import { ON_EXPERT, readsInvitation, talkToExpert, usesOnExpert } from './expert';
import { DIGSITE_JOURNAL } from './journal';
import { PANNING_POINT, pans, searchesPan, talkToGuide } from './panning';
import { DOUG, EXAMINER, EXPERT, GUIDE, WORKMAN } from './people';
import {
    BARREL,
    BOOKCASE,
    BUSHES,
    Chest,
    Cupboard,
    ON_BARREL,
    ROCK_CHEST,
    SACKS,
    SKELETON,
    findsNothingIn,
    findsNothingInBush,
    isLocked,
    opensCupboard,
    opensRockChest,
    searchesBarrel,
    searchesBookcase,
    searchesChest,
    searchesCupboard,
    searchesJarSacks,
    searchesRockChest,
    searchesTeddysBush,
    shutsChest,
    shutsCupboard,
    triesLid,
    unlocksChest,
    usesOnBarrel,
} from './places';
import { SHAFTS, climbsUp, operatesWinch, readsTablet, showsInvitation, talkAfterFind, talkToDoug, usesRopeOnWinch } from './shafts';
import {
    CHEST_KEY,
    EMPTY_TRAY,
    GOLD_TRAY,
    INVITATION,
    LETTER,
    MUD_TRAY,
    QUEST_ID,
    ROPE,
    STAMPED_LETTER,
    TABLET,
    digsiteVarps,
} from './stages';
import { ON_STUDENTS, STUDENTS, talkToStudent, usesOnStudent } from './students';

explodesWhenDropped();
showsDroppedTablet();

const MINING_XP = 15300;
const HERBLORE_XP = 2000;
const GOLD_BARS = 2;
/** Rock pick, brush and trowel side by side, which nobody holds: qip_digsite_objects. */
const TOOLS = 'rs:unnamed_9628';

const refs = (ids: number | readonly number[]) => [ids].flat().map(id => `rs:object/${id}` as const);
const click = (ids: number | readonly number[], options: string, handler: objectInteractionActionHandler): ObjectInteractionActionHook => ({
    type: 'object_interaction',
    objectIds: refs(ids),
    options,
    walkTo: true,
    handler,
});
const useOn = (
    ids: number | readonly number[],
    handler: ItemOnObjectActionHook['handler'],
    itemIds?: string | string[],
): ItemOnObjectActionHook => ({
    type: 'item_on_object',
    objectIds: refs(ids),
    ...(itemIds ? { itemIds } : {}),
    walkTo: true,
    handler,
});
const holdOut = (npcs: string | string[], itemIds: string | string[], handler: ItemOnNpcActionHook['handler']): ItemOnNpcActionHook => ({
    type: 'item_on_npc',
    npcs,
    itemIds,
    walkTo: true,
    handler,
});
const inPack = (itemIds: string | string[], options: string, handler: itemInteractionActionHandler): ItemInteractionActionHook => ({
    type: 'item_interaction',
    widgets: widgets.inventory,
    itemIds,
    options,
    handler,
});
const CUPBOARDS = Object.values(Cupboard);

export default {
    pluginId: 'rs:digsite_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 54,
            name: 'Digsite Quest',
            points: 2,
            journalHandler: DIGSITE_JOURNAL,
            varps: digsiteVarps,
            onComplete: {
                /**
                 * As on the RuneScape wiki's picture of 18 November 2007, and Old School's of 15 March 2013: the tools are one item, and their size within a
                 * pixel of the picture's. UNVERIFIED (MF-200): the jingle, which nobody has heard. A film of the end would settle it.
                 */
                questCompleteWidget: {
                    title: 'You have completed Digsite Quest!',
                    rewardText: ['15,300 Mining XP', '2,000 Herblore XP', '2 Gold Bars'],
                    itemId: gameId(TOOLS),
                    modelZoom: 190,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => {
                    player.skills.addExp('mining', MINING_XP);
                    player.skills.addExp('herblore', HERBLORE_XP);
                    for (let given = 0; given < GOLD_BARS; given++) {
                        giveOrDrop(player, { itemId: gameId('rs:gold_bar'), amount: 1 });
                    }
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(EXAMINER, QUEST_ID, talkToExaminer),
        ...classicTalkHooks(Object.values(STUDENTS), QUEST_ID, talkToStudent),
        ...classicTalkHooks(EXPERT, QUEST_ID, talkToExpert),
        ...classicTalkHooks(GUIDE, QUEST_ID, talkToGuide),
        ...classicTalkHooks(DOUG, QUEST_ID, talkToDoug),
        {
            type: 'npc_interaction',
            npcs: WORKMAN,
            options: 'talk-to',
            walkTo: true,
            mayPass: true,
            questRequirement: { questId: QUEST_ID, stage: 'complete' },
            handler: talkAfterFind,
        },
        holdOut(EXAMINER, [LETTER, STAMPED_LETTER], usesLetterOnExaminer),
        holdOut(Object.values(STUDENTS), ON_STUDENTS, usesOnStudent),
        holdOut(EXPERT, ON_EXPERT, usesOnExpert),
        holdOut(CURATOR, ON_CURATOR, usesOnCurator),
        holdOut(WORKMAN, INVITATION, showsInvitation),

        useOn(SOIL, usesOnSoil),
        click(SPECIMEN_TRAY, 'search', searchesTray),
        click(PANNING_POINT, 'pan', pans),
        useOn(PANNING_POINT, pans, EMPTY_TRAY),
        inPack([MUD_TRAY, GOLD_TRAY], 'search', searchesPan),

        click(
            CUPBOARDS.map(({ shut }) => shut),
            'open',
            opensCupboard,
        ),
        click(
            CUPBOARDS.map(({ open }) => open),
            'close',
            shutsCupboard,
        ),
        click(
            CUPBOARDS.map(({ open }) => open),
            'search',
            searchesCupboard,
        ),
        click(ROCK_CHEST, 'search', searchesRockChest),
        click(ROCK_CHEST, 'open', opensRockChest),
        click(BOOKCASE, 'search', searchesBookcase),
        inPack(Object.keys(CERTIFICATES), 'look-at', looksAtCertificate),

        click(BUSHES.plain, 'search', findsNothingInBush),
        click(BUSHES.teddys, 'search', searchesTeddysBush),
        click(SACKS.plain, 'search', findsNothingIn('sacks')),
        click(SACKS.jars, 'search', searchesJarSacks),
        click(SKELETON, 'search', findsNothingIn('skeleton')),
        click(Chest.shut, 'open', isLocked),
        useOn(Chest.shut, unlocksChest, CHEST_KEY),
        click(Chest.open, 'search', searchesChest),
        click(Chest.open, 'close', shutsChest),
        click(BARREL, 'open', triesLid),
        click(BARREL, 'search', searchesBarrel),
        useOn(BARREL, usesOnBarrel, ON_BARREL),

        {
            type: 'item_on_item',
            items: MIXTURES.map(({ of: [item1, item2] }) => ({ item1, item2 })),
            handler: mixes,
        },
        { type: 'item_on_item', items: [{ item1: 'rs:pestle_and_mortar', item2: 'rs:charcoal' }], handler: grindsCharcoal },

        click(
            SHAFTS.map(({ winch }) => winch),
            'operate',
            operatesWinch,
        ),
        useOn(
            SHAFTS.map(({ winch }) => winch),
            usesRopeOnWinch,
            ROPE,
        ),
        click(
            SHAFTS.map(({ rope }) => rope),
            'climb-up',
            climbsUp,
        ),
        inPack(INVITATION, 'read', readsInvitation),
        click(BRICKS, 'search', searchesBricks),
        useOn(BRICKS, usesOnBricks),
        click(TABLET_PLACE, 'take', takesTablet),
        inPack(TABLET, 'read', readsTablet),
    ],
};

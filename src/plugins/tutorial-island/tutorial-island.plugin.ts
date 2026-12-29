import { PASS } from '@engine/action/hook/action-hook';
import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { ACROSS_THE_BOOTH } from '@plugins/objects/bank/bank.plugin';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { ANVIL_WIDGET, anvilIds, screenContainers, smithables } from '@plugins/skills/smithing/forging-constants';
import { serverConfig } from '@server/game/game-server';
import { startsOnTutorialIsland } from '@server/game/game-server-config';
import { BANKER, BOOTH, talkToFinancialAdvisor, talkToIslandBanker, useIslandBooth } from './bank-and-advisor';
import { talkToBrotherBrace } from './brother-brace';
import { DOUGH, EMOTE_BUTTONS, RUN_BUTTON, bakeBread, makeDough, pressRun, tryEmote, useRange } from './chef-tasks';
import { talkToCombatInstructor } from './combat-instructor';
import {
    LADDER_FROM_BANK,
    LADDER_TO_BANK,
    PIT_GATE_LEFT,
    PIT_GATE_RIGHT,
    STATS_BUTTON,
    attackRat,
    leaveCaves,
    onWield,
    openStats,
    pitGate,
    ratKilled,
    returnToCaves,
    spareTheLast,
    wieldOnIsland,
} from './combat-tasks';
import { CHICKEN, RAT, goToTutorialStep, openProgressBar, showAllTabs, showTutorialStep, showTutorialTabs } from './instructions';
import { climbUp } from './ladders';
import { HOME_TELEPORT_BUTTON, attackChicken, homeTeleport, talkToMagicInstructor, teachCasting } from './magic-instructor';
import { FLOUR, WATER, talkToMasterChef } from './master-chef';
import { talkToMiningInstructor } from './mining-instructor';
import {
    BAR,
    FURNACE,
    MINE_GATE_LEFT,
    MINE_GATE_RIGHT,
    ORES,
    ROCKS,
    mineGate,
    mineRock,
    prospectRock,
    smeltOre,
    smithOnIsland,
    useAnvil,
    useFurnace,
} from './mining-tasks';
import { Step, inTutorial, limitExperience, saveTutorialStep, tutorialStep } from './progress';
import { LADDER_DOWN, LADDER_UP, ladderToCaves, talkToQuestGuide } from './quest-guide';
import { talkToRunescapeGuide } from './runescape-guide';
import { AXE, NET, TINDERBOX, talkToSurvivalExpert } from './survival-expert';
import {
    FIRE,
    GATE_LEFT,
    GATE_RIGHT,
    LOGS,
    OAK,
    RANGE,
    RAW_SHRIMPS,
    TREES,
    catchShrimp,
    chopOak,
    chopTree,
    cookShrimp,
    lightDroppedLogs,
    lightLogs,
    survivalGate,
} from './survival-tasks';

/**
 * Tutorial Island as it was from October 2006 on: its texts from videos of the time (research/TUTORIAL-2006.md), its
 * workings from Lost City 377's scripts/tutorial, the order of it all from RuneVillage's and RuneHQ's guides of 2005 and
 * the RuneScape Wiki's page of 18 Nov 2006 (plans: server/review/tutorial-island.md). A character made while
 * `newPlayerStart` is `tutorial` starts here with nothing (player.ts), and is in the tutorial until they leave.
 */
/** The leaf the doors swing open to, of their own look; Lost City hangs another (newbie_door1's next_loc_stage). */
const DOOR_LEAF = 1532;

const designCharacter = async (player: Player): Promise<void> => {
    player.interfaceState.openWidget(widgets.characterDesign, { slot: 'screen' });
    await player.interfaceState.widgetClosed('screen');
    goToTutorialStep(player, Step.designedCharacter);
};

const onLogin: playerInitActionHandler = ({ player }) => {
    if (player.newAccount && startsOnTutorialIsland(serverConfig)) {
        saveTutorialStep(player, Step.start);
    }
    if (!inTutorial(player)) {
        showAllTabs(player);
        return;
    }
    limitExperience(player);
    showTutorialTabs(player);
    openProgressBar(player);
    showTutorialStep(player);
    if (tutorialStep(player) === Step.start) {
        void designCharacter(player);
    }
};

const acceptDesign: buttonActionHandler = ({ player }) => player.interfaceState.closeAllSlots();

/** A door that opens for anyone not in the tutorial, and for a player in it from step `from` on, whom it moves on to `to`. */
const door =
    (from: number, to: number, refusal?: string): objectInteractionActionHandler =>
    async ({ player, object }) => {
        const step = tutorialStep(player);
        if (refusal && step !== undefined && step < from) {
            await dialogue([player], [text => refusal]);
            return;
        }
        await walkThroughDoor(player, object, DOOR_LEAF, onDoorAxis(player, object));
        if (step === from) {
            goToTutorialStep(player, to);
        }
    };

/**
 * The Quest Guide's door has no refusal: nobody on any video tries it before running, and Lost City made its own up.
 *
 * UNVERIFIED (MF-71): the words of the other doors, gates and ladders for a player who comes too early are on no video. They are
 * Lost City's, from before the tutorial was rewritten in October 2006. A video of someone trying one would settle them.
 */
const DOORS: Record<number, objectInteractionActionHandler> = {
    3014: door(
        Step.interactWithScenery,
        Step.movingAround,
        `You need to talk to the 'RuneScape Guide' before you are allowed to proceed through this door.`,
    ),
    3017: door(Step.findChef, Step.talkToChef),
    3018: door(Step.musicOpened, Step.openEmotes, `You need to finish the Cooking Guide's tasks first.`),
    3019: door(Step.runToGuide, Step.findQuestGuide),
    3024: door(Step.bankOpened, Step.findAdvisor, `You need to open your bank first.`),
    3025: door(
        Step.adviceHeard,
        Step.findChapel,
        `You need to talk to the Financial Advisor before you are allowed to proceed through this door.`,
    ),
    3026: door(
        Step.chapelDone,
        Step.findMagicInstructor,
        `You need to finish Brother Brace's tasks before you are allowed to proceed through this door.`,
    ),
};

/** Talk stands behind any quest that speaks through the same person, as everywhere (talk-gives-way.test.ts). */
const TALK = { type: 'npc_interaction', options: 'talk-to', walkTo: true, priority: -20, mayPass: true } as const;

/** The instructors speak to those who are in the tutorial, and have nothing to say to anyone else. */
const instructor = (npcs: string, talk: npcInteractionActionHandler) => ({
    ...TALK,
    npcs,
    handler: (details => (inTutorial(details.player) ? talk(details) : PASS)) as npcInteractionActionHandler,
});

const nothingHere = ({ player }: { player: Player }): void => player.outgoingPackets.chatboxMessage('Nothing interesting happens.');

/** Above the same object's or item's hook for everyone: the island's own comes first, and passes on who is not in it. */
const FIRST = { priority: 10, mayPass: true };
const objects = (ids: (string | number)[]) => ids.map(id => `rs:object/${id}`);

/** The ladders between the Quest Guide's house and the caves, whose scripts wait the arrive delay (p_arrivedelay). */
const ladder = (id: number, option: string, handler: objectInteractionActionHandler) => ({
    type: 'object_interaction',
    objectIds: `rs:object/${id}`,
    options: option,
    walkTo: true,
    scriptArriveDelay: true,
    handler,
});

export default {
    pluginId: 'rs:tutorial_island',
    hooks: [
        // Before whoever takes one of them away, or has another in its place: the Ancient book, a monkey's
        { type: 'player_init', priority: 90, handler: onLogin },
        { type: 'button', widgetId: widgets.characterDesign, handler: acceptDesign },
        instructor('rs:runescape_guide', talkToRunescapeGuide),
        ...Object.entries(DOORS).map(([id, handler]) => ({
            type: 'object_interaction',
            objectIds: `rs:object/${id}`,
            options: 'open',
            walkTo: true,
            priority: 10,
            handler,
        })),
        instructor('rs:survival_expert', talkToSurvivalExpert),
        {
            type: 'object_interaction',
            objectIds: objects(Object.keys(TREES)),
            options: 'chop down',
            walkTo: true,
            ...FIRST,
            handler: chopTree,
        },
        { type: 'item_on_object', objectIds: objects(Object.keys(TREES)), itemIds: AXE, walkTo: true, ...FIRST, handler: chopTree },
        { type: 'object_interaction', objectIds: objects([OAK]), options: 'chop down', walkTo: true, ...FIRST, handler: chopOak },
        { type: 'item_on_item', items: [{ item1: gameId(TINDERBOX), item2: gameId(LOGS) }], handler: lightLogs },
        {
            type: 'item_on_world_item',
            items: [{ item: TINDERBOX, worldItem: LOGS }],
            walkTo: true,
            handler: ({ player, usedWithItem }) => lightDroppedLogs(player, usedWithItem),
        },
        {
            type: 'spawned_item_interaction',
            itemIds: LOGS,
            options: 'light',
            walkTo: true,
            handler: ({ player, worldItem }) => lightDroppedLogs(player, worldItem),
        },
        { type: 'npc_interaction', npcs: 'rs:fishing_spot:952', options: 'net', walkTo: true, ...FIRST, handler: catchShrimp },
        { type: 'item_on_npc', npcs: 'rs:fishing_spot:952', itemIds: NET, walkTo: true, ...FIRST, handler: catchShrimp },
        {
            type: 'item_on_object',
            objectIds: objects([FIRE]),
            itemIds: RAW_SHRIMPS,
            walkTo: true,
            scriptArriveDelay: true,
            ...FIRST,
            handler: cookShrimp,
        },
        {
            type: 'object_interaction',
            objectIds: objects([GATE_LEFT, GATE_RIGHT]),
            options: 'open',
            walkTo: true,
            priority: 10,
            handler: survivalGate,
        },
        instructor('rs:master_chef', talkToMasterChef),
        { type: 'item_on_item', items: [{ item1: gameId(WATER), item2: gameId(FLOUR) }], handler: makeDough },
        { type: 'item_on_object', objectIds: objects([RANGE]), itemIds: DOUGH, walkTo: true, ...FIRST, handler: bakeBread },
        { type: 'item_on_object', objectIds: objects([RANGE]), itemIds: RAW_SHRIMPS, walkTo: true, ...FIRST, handler: cookShrimp },
        { type: 'object_interaction', objectIds: objects([RANGE]), options: 'use', walkTo: true, ...FIRST, handler: useRange },
        instructor('rs:quest_guide', talkToQuestGuide),
        ladder(LADDER_DOWN, 'climb-down', ladderToCaves),
        ladder(LADDER_UP, 'climb-up', ({ player }) => climbUp(player)),
        instructor('rs:combat_instructor', talkToCombatInstructor),
        { type: 'item_interaction', widgets: widgets.inventory, options: 'equip', ...FIRST, handler: wieldOnIsland },
        { type: 'equipment_change', eventType: 'equip', multi: true, handler: onWield },
        { type: 'button', widgetId: widgets.equipment.widgetId, buttonIds: STATS_BUTTON, priority: 10, handler: openStats },
        { type: 'npc_interaction', npcs: RAT, options: 'attack', ...FIRST, handler: attackRat },
        { type: 'npc_death', npcs: RAT, handler: ratKilled },
        { type: 'combat_modifier', stages: 'damage', handler: spareTheLast },
        {
            type: 'object_interaction',
            objectIds: objects([PIT_GATE_LEFT, PIT_GATE_RIGHT]),
            options: 'open',
            walkTo: true,
            priority: 10,
            handler: pitGate,
        },
        { type: 'object_interaction', objectIds: objects([BOOTH]), options: 'use', walkTo: true, handler: useIslandBooth },
        { ...TALK, npcs: BANKER, approachRange: ACROSS_THE_BOOTH, handler: talkToIslandBanker },
        instructor('rs:financial_advisor', talkToFinancialAdvisor),
        instructor('rs:brother_brace', talkToBrotherBrace),
        instructor('rs:magic_instructor', talkToMagicInstructor),
        { type: 'npc_interaction', npcs: CHICKEN, options: 'attack', ...FIRST, handler: attackChicken },
        { type: 'combat_modifier', stages: 'accuracy', combatTypes: 'magic', handler: teachCasting },
        {
            type: 'button',
            widgetId: widgets.standardSpellbookTab,
            buttonIds: HOME_TELEPORT_BUTTON,
            ...FIRST,
            handler: homeTeleport,
        },
        // Scenery that only the tutorial has a use for, clicked by someone who is not in it
        {
            type: 'object_interaction',
            objectIds: ['rs:object/3036', ...objects([OAK, RANGE, FURNACE, ...Object.keys(ROCKS)])],
            options: ['chop down', 'use', 'mine', 'prospect'],
            walkTo: true,
            priority: -10,
            handler: nothingHere,
        },
        { type: 'item_on_object', objectIds: objects([FURNACE]), itemIds: ORES, walkTo: true, priority: -10, handler: nothingHere },
        ladder(LADDER_TO_BANK, 'climb-up', leaveCaves),
        ladder(LADDER_FROM_BANK, 'climb-down', returnToCaves),
        instructor('rs:mining_instructor', talkToMiningInstructor),
        {
            type: 'object_interaction',
            objectIds: objects(Object.keys(ROCKS)),
            options: 'prospect',
            walkTo: true,
            ...FIRST,
            handler: prospectRock,
        },
        { type: 'object_interaction', objectIds: objects(Object.keys(ROCKS)), options: 'mine', walkTo: true, ...FIRST, handler: mineRock },
        { type: 'object_interaction', objectIds: objects([FURNACE]), options: 'use', walkTo: true, ...FIRST, handler: useFurnace },
        {
            type: 'item_on_object',
            objectIds: objects([FURNACE]),
            itemIds: ORES,
            walkTo: true,
            scriptArriveDelay: true,
            ...FIRST,
            handler: smeltOre,
        },
        { type: 'item_on_object', objectIds: anvilIds, itemIds: BAR, walkTo: true, ...FIRST, handler: useAnvil },
        {
            type: 'item_interaction',
            widgets: screenContainers.map(({ containerId }) => ({ widgetId: ANVIL_WIDGET, containerId })),
            itemIds: [...smithables.keys()],
            cancelOtherActions: true,
            ...FIRST,
            handler: smithOnIsland,
        },
        {
            type: 'object_interaction',
            objectIds: objects([MINE_GATE_LEFT, MINE_GATE_RIGHT]),
            options: 'open',
            walkTo: true,
            priority: 10,
            handler: mineGate,
        },
        { type: 'button', widgetId: widgets.emotesTab, buttonIds: EMOTE_BUTTONS, priority: 10, handler: tryEmote },
        { type: 'button', widgetId: widgets.settingsTab, buttonIds: RUN_BUTTON, priority: 10, handler: pressRun },
    ],
};

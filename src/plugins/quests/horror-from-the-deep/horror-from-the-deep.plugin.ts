import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { setPickupRule } from '@plugins/items/item-rules';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { Mood } from '@plugins/quests/mesanim';
import { isFoeOf } from '@plugins/quests/own-foe';
import { logger } from '@runejs/common';
import { MOTHER, YOUNG_ONE, goesFrom, harmsByColour, isInCave, motherAttacks } from './dagannoths';
import { GUNNJORN, talkToGunnjorn } from './gunnjorn';
import { CASKET, JOSSIK, ofTheYoungOne, talkToHurtJossik, talkToJossik } from './jossik';
import { HORROR_JOURNAL } from './journal';
import { LARRISSA, talkToLarrissa, talkToLarrissaInside } from './larrissa';
import {
    BOOKCASE,
    BROKEN_LIGHT,
    LADDERS,
    MENDED_WITH,
    STAIRS,
    climbsDown,
    climbsFromCave,
    climbsToCave,
    climbsUp,
    downFromTheLamp,
    mendsLight,
    searchesBookcase,
    upToTheLamp,
    whichWay,
} from './lighthouse';
import { DAMAGED, PAGES, UNBLESSED, WHOLE, addsPage, blessesSymbol, checksBook } from './prayer-books';
import { QUEST_ID, Stage, horrorVarps, reaches, stageOf } from './stages';
import { PANES, WAY_IN, WAY_OUT, goesIn, goesOut, putsIntoWall, studiesWall } from './strange-wall';

/** Jagex's manual (1731, 2 November 2006): the same for each. */
const EXPERIENCE = 4662.5;
const REWARDED = ['magic', 'strength', 'ranged'] as const;

const youngOneFalls: npcDeathActionHandler = ({ npc, killer }) => {
    const player = killer && isPlayer(killer) && isFoeOf(npc, killer) ? killer : undefined;
    if (!player || stageOf(player) !== Stage.repaired) {
        return;
    }
    reaches(player, Stage.beatenYoung);
    const [jossik] = activeWorld.findNpcsByKey(JOSSIK.hurt, npc.instance.instanceId);
    if (isInCave(player.position)) {
        // Not waited for: until this is done the fallen one lies there
        ofTheYoungOne(player, jossik).catch(error => logger.error('Error after the fall of the young dagannoth', error));
    }
};

/** On the ledge before the strange wall, out of reach of what is left down there. */
const BEFORE_THE_WALL = new Position(2515, 10001, 1);
const motherFalls: npcDeathActionHandler = ({ npc, killer }) => {
    const player = killer && isPlayer(killer) && isFoeOf(npc, killer) ? killer : undefined;
    if (!player || stageOf(player) !== Stage.beatenYoung || !isInCave(player.position)) {
        return;
    }
    const [jossik] = activeWorld.findNpcsByKey(JOSSIK.hurt, npc.instance.instanceId);
    // Without room for it Jossik has it
    player.giveItem(CASKET);
    player.setQuestProgress(QUEST_ID, 'complete');
    player.teleport(BEFORE_THE_WALL.copy());
    void player.showWhenFree(
        () =>
            void dialogue(
                [player, ...(jossik ? [{ npc: jossik, key: 'jossik' }] : [])],
                [
                    player => [Mood.neutral, `Okay, it's dead! Let's get out of here!`],
                    ...(jossik
                        ? [
                              jossik => [Mood.happy, `Yes, quickly, the mother might be dead, but it's children are not!`],
                              jossik => [Mood.neutral, `Follow me upstairs, I might be able to help you with that casket you found.`],
                              jossik => [Mood.neutral, `Bring it to my library, it looks familiar somehow...`],
                          ]
                        : []),
                ],
            ),
        { wait: 1 },
    );
};

setPickupRule('horror casket', (_player, itemId) => (itemId === gameId(CASKET) ? ['It is too old and fragile to pick up.'] : undefined));

const clicked = (objectIds: string | string[], options: string, handler: objectInteractionActionHandler, more = {}) =>
    ({ type: 'object_interaction', objectIds, options, walkTo: true, scriptArriveDelay: true, handler, ...more }) as const;
const withStairs = { questRequirement: { questId: QUEST_ID, stages: [...STAIRS.whileAt] } };

export default {
    pluginId: 'rs:horror_from_the_deep_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 78,
            name: 'Horror from the Deep',
            points: 2,
            journalHandler: HORROR_JOURNAL,
            varps: horrorVarps,
            onComplete: {
                /** As on pictures of 14 December 2008 and 18 March 2013, the casket's size and place too. UNVERIFIED (HD-10): that it was so in 2006, and the jingle, which nobody has heard. */
                questCompleteWidget: {
                    title: 'You have survived the Horror From The Deep!',
                    rewardText: ['4662 XP in each of: Ranged,', 'Magic, Strength'],
                    itemId: gameId(CASKET),
                    modelZoom: 220,
                    modelDown: 20,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => {
                    for (const skill of REWARDED) {
                        player.skills.addExp(skill, EXPERIENCE);
                    }
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(LARRISSA.outside, QUEST_ID, talkToLarrissa),
        ...classicTalkHooks(LARRISSA.inside, QUEST_ID, talkToLarrissaInside),
        ...classicTalkHooks(GUNNJORN, QUEST_ID, talkToGunnjorn),
        ...classicTalkHooks(JOSSIK.hurt, QUEST_ID, talkToHurtJossik),
        ...classicTalkHooks(JOSSIK.home, QUEST_ID, talkToJossik),
        // The lighthouse
        { type: 'item_on_object', objectIds: BROKEN_LIGHT, itemIds: MENDED_WITH, walkTo: true, handler: mendsLight },
        clicked(BOOKCASE, 'search', searchesBookcase),
        clicked(STAIRS.middle.object, 'climb-up', upToTheLamp, { at: STAIRS.middle.at, ...withStairs }),
        clicked(STAIRS.middle.object, 'climb', whichWay, { at: STAIRS.middle.at, ...withStairs }),
        clicked(STAIRS.top.object, 'climb-down', downFromTheLamp, { at: STAIRS.top.at, ...withStairs }),
        clicked(LADDERS.down, 'climb', climbsDown),
        clicked(LADDERS.up, 'climb', climbsUp),
        clicked(LADDERS.toCave, 'climb', climbsToCave),
        clicked(LADDERS.fromCave, 'climb', async action => {
            goesFrom(action.player);
            await climbsFromCave(action);
        }),
        // The strange wall
        clicked(PANES, 'study', studiesWall),
        { type: 'item_on_object', objectIds: PANES, walkTo: true, handler: putsIntoWall },
        clicked(WAY_IN, 'open', goesIn),
        clicked(WAY_OUT, 'open', goesOut),
        // What comes out of the water
        { type: 'npc_death', npcs: YOUNG_ONE, handler: youngOneFalls },
        { type: 'npc_death', npcs: MOTHER, handler: motherFalls },
        { type: 'npc_attack', npcs: MOTHER, handler: motherAttacks },
        { type: 'combat_modifier', stages: 'maxHit', handler: harmsByColour },
        // The prayer books
        { type: 'item_on_item', items: DAMAGED.concat(WHOLE).flatMap(item1 => PAGES.map(item2 => ({ item1, item2 }))), handler: addsPage },
        {
            type: 'item_on_item',
            items: DAMAGED.concat(WHOLE).flatMap(item1 => UNBLESSED.map(item2 => ({ item1, item2 }))),
            handler: blessesSymbol,
        },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: DAMAGED, options: 'check', handler: checksBook },
    ],
};

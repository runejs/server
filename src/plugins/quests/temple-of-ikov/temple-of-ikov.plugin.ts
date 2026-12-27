import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { isNpc } from '@engine/world/actor/util';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { setPickupRule } from '@plugins/items/item-rules';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { bridgeHooks } from './bridge';
import {
    Loc,
    climbsOutOfTrap,
    fitsLever,
    opensChest,
    opensGateOfFear,
    opensLeverDoor,
    opensLuciensDoor,
    opensShinyKeyDoor,
    opensSouthGate,
    pullsLever,
    pullsTrapLever,
    searchesChest,
    searchesTrapLever,
    shutsChest,
    triesTrapdoor,
} from './dungeon';
import { guardsTheStaff, talkToGuardian } from './guardians';
import { IKOV_JOURNAL } from './journal';
import { isBeaten, mayAttackLucien, refusesFight, talkAtHouse, talkAtInn } from './lucien';
import { GUARDIANS, LEVER, LUCIEN, QUEST_ID, SHINY_KEY, WARRIOR, WINELDA, hasServedLucien, ikovVarps } from './stages';
import { WARRIORS_DOOR, laughsAtWeapon, mayAttackWarrior, opensWarriorsDoor, talkToWarrior, warriorIsKilled } from './warrior';
import { talkToWinelda } from './winelda';

setPickupRule('temple-of-ikov staff', guardsTheStaff);
/** Refused in a talk box, and so without a line: an empty one. Asked at every swing, as the pendant and the arrows may come off in the fight. */
setAttackRule(
    'temple-of-ikov',
    (player, target, means, moment) => {
        if (!isNpc(target)) {
            return undefined;
        }
        const refuses =
            target.key === LUCIEN.atHouse && !mayAttackLucien(player)
                ? refusesFight
                : target.key === WARRIOR && !mayAttackWarrior(player, means)
                  ? laughsAtWeapon
                  : null;
        if (!refuses) {
            return undefined;
        }
        if (moment !== 'unasked') {
            void refuses(player, target);
        }
        return '';
    },
    { everySwing: true },
);

const object = <const Id extends number>(objectId: Id) => `rs:object/${objectId}` as const;
const clicked = { type: 'object_interaction', walkTo: true } as const;

export default {
    pluginId: 'rs:temple_of_ikov_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 119,
            name: 'Temple of Ikov',
            points: 1,
            journalHandler: IKOV_JOURNAL,
            varps: ikovVarps,
            onComplete: {
                /**
                 * As on salmoneus.net's picture, kept on 11 November 2007, of whoever did it for Armadyl. UNVERIFIED (CQ-117): Lucien's title, made
                 * like it, and the jingle, which nobody has heard.
                 */
                questCompleteWidget: {
                    title: player => `Temple of Ikov Quest completed for ${hasServedLucien(player) ? 'Lucien' : 'Armadyl'}!`,
                    rewardText: ['10,500 Ranged XP', '8,000 Fletching XP'],
                    itemId: gameId('rs:yew_longbow'),
                    modelZoom: 250,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => {
                    player.skills.addExp('ranged', 10_500);
                    player.skills.addExp('fletching', 8000);
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(LUCIEN.atInn, QUEST_ID, talkAtInn),
        ...classicTalkHooks(LUCIEN.atHouse, QUEST_ID, talkAtHouse),
        ...classicTalkHooks(WINELDA, QUEST_ID, talkToWinelda),
        ...classicTalkHooks(GUARDIANS, QUEST_ID, talkToGuardian),
        ...classicTalkHooks(WARRIOR, QUEST_ID, talkToWarrior),
        { type: 'npc_defeat', npcs: LUCIEN.atHouse, handler: isBeaten },
        { type: 'npc_death', npcs: WARRIOR, handler: warriorIsKilled },
        { ...clicked, objectIds: [object(Loc.fearLeft), object(Loc.fearRight)], options: 'open', handler: opensGateOfFear },
        { ...clicked, objectIds: [object(Loc.southLeft), object(Loc.southRight)], options: 'open', handler: opensSouthGate },
        { type: 'item_on_object', objectIds: object(Loc.bracket), itemIds: LEVER, walkTo: true, handler: fitsLever },
        { ...clicked, objectIds: object(Loc.leverInBracket), options: 'pull', scriptArriveDelay: true, handler: pullsLever },
        { ...clicked, objectIds: object(Loc.trapLever), options: 'pull', scriptArriveDelay: true, handler: pullsTrapLever },
        { ...clicked, objectIds: object(Loc.trapLever), options: 'search for traps', scriptArriveDelay: true, handler: searchesTrapLever },
        { ...clicked, objectIds: object(Loc.trapdoor), options: 'open', handler: triesTrapdoor },
        { ...clicked, objectIds: object(Loc.trapLadder), options: 'climb-up', handler: climbsOutOfTrap },
        { ...clicked, objectIds: object(Loc.leverDoor), options: 'open', handler: opensLeverDoor },
        { ...clicked, objectIds: object(WARRIORS_DOOR), options: 'open', scriptArriveDelay: true, handler: opensWarriorsDoor },
        { ...clicked, objectIds: object(Loc.shinyKeyDoor), options: 'open', handler: opensShinyKeyDoor },
        { type: 'item_on_object', objectIds: object(Loc.shinyKeyDoor), itemIds: SHINY_KEY, walkTo: true, handler: opensShinyKeyDoor },
        { ...clicked, objectIds: object(Loc.luciensDoor), options: 'open', handler: opensLuciensDoor },
        { ...clicked, objectIds: object(Loc.chestShut), options: 'open', scriptArriveDelay: true, handler: opensChest },
        { ...clicked, objectIds: object(Loc.chestOpen), options: 'search', handler: searchesChest },
        { ...clicked, objectIds: object(Loc.chestOpen), options: 'shut', scriptArriveDelay: true, handler: shutsChest },
        ...bridgeHooks,
    ],
};

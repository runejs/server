import { questProgressOf } from '@engine/action/hook/hook-filters';
import { gameId } from '@engine/config/item-keys';
import type { QuestVarps } from '@engine/config/quest-config';
import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Tree Gnome Village. What must be so, line by line, and whose word each is: plans/server/review/treegnomevillage-should-be-so.md.
 *
 * Lost City 377 (quest_tree and area_gnome) has the ballista from before Jagex changed it, on 5 July 2005. The 435 cache has the later one, by
 * its names for the trackers and by varbits 598 to 602; the guides of 2006 play it, and its words are Old School's transcript.
 *
 * UNVERIFIED (CQ-120): the talk, the faces, the journal and the ticks, but where a source is named. A film of 2006 or 2007 would settle them.
 */
export const QUEST_ID = 'rs:tree_gnome_village';

/** Lost City's %treequest, varp 111. */
export const Stage = {
    notStarted: 0,
    started: 1,
    heardMontai: 2,
    gaveLogs: 3,
    seeksTrackers: 4,
    firedBallista: 5,
    foundOrb: 6,
    returnedOrb: 7,
    beatWarlord: 8,
} as const;
export const COMPLETE = 9;

export const stageOf = (player: Player): number => {
    const progress = questProgressOf(player, QUEST_ID);
    return progress === 'complete' ? COMPLETE : Number(progress);
};
export const isFriendOfGnomes = (player: Player): boolean => stageOf(player) === COMPLETE;
/** From one stage to another, for whoever stands at the one; nothing for anybody else. */
export const goesFrom = (player: Player, from: number, to: number): void => {
    if (stageOf(player) === from) {
        player.setQuestProgress(QUEST_ID, to);
    }
};

/** What of the stronghold's place each tracker found out: the height, y, and a riddle about x. */
export const COORDINATES = ['height', 'y', 'x'] as const;
export type Coordinate = (typeof COORDINATES)[number];
/** The trackers they have heard, by what each found out. */
export const heard = (player: Player): Coordinate[] => (player.getQuest(QUEST_ID).metadata.coordinates as Coordinate[] | undefined) ?? [];
export const hears = (player: Player, coordinate: Coordinate): void => {
    player.getQuest(QUEST_ID).metadata.coordinates = [...new Set([...heard(player), coordinate])];
    player.sendQuestVarps(QUEST_ID);
};
export const heardAllTrackers = (player: Player): boolean => COORDINATES.every(each => heard(player).includes(each));

/** The numbers the ballista offers for x. "Random for everyone" (salmoneus.net, 7 November 2006): drawn for each player once, as they set out. */
export const NUMBERS = ['0001', '0002', '0003', '0004'] as const;
export const drawsX = (player: Player): void => {
    player.getQuest(QUEST_ID).metadata.x = randomBetween(0, NUMBERS.length - 1);
};
/** Which of the four is right for this player. */
export const xOf = (player: Player): number => Number(player.getQuest(QUEST_ID).metadata.x ?? 0);

/** The orbs are back in the tree, and the King has yet to thank them: kept, so that whoever leaves in the midst of it is thanked when they come back. */
export const orbsAreBack = (player: Player): boolean => player.getQuest(QUEST_ID).metadata.orbsAreBack === true;
export const putsOrbsBack = (player: Player): void => {
    loses(player, ORBS);
    player.getQuest(QUEST_ID).metadata.orbsAreBack = true;
    player.sendQuestVarps(QUEST_ID);
};

/** Jagex's bolren_got_orbs, gnometracker_h, _y and _x, and ballista. */
const Varbit = { orbsReturned: 598, trackers: { height: 599, y: 600, x: 601 }, ballista: 602 } as const;
export const villageVarps: QuestVarps = (quest, player) => {
    const stage = quest.complete ? COMPLETE : Number(quest.progress);
    const orbsReturned = stage === COMPLETE || quest.metadata.orbsAreBack ? 2 : stage >= Stage.returnedOrb ? 1 : 0;
    return [
        { varp: 111, value: stage },
        { varbit: Varbit.orbsReturned, value: orbsReturned },
        ...COORDINATES.map(each => ({ varbit: Varbit.trackers[each], value: heard(player).includes(each) ? 1 : 0 })),
        { varbit: Varbit.ballista, value: xOf(player) },
    ];
};

export const ORB = 'rs:orb_of_protection';
export const ORBS = 'rs:orbs_of_protection';
export const AMULET = 'rs:gnome_amulet';
export const LOGS = 'rs:logs';

export const BOLREN = 'rs:king_bolren';
export const MONTAI = 'rs:commander_montai';
export const REMSAI = 'rs:remsai';
export const BOLKOY = 'rs:bolkoy';
export const KALRON = 'rs:kalron';
export const LOCAL_GNOME = 'rs:local_gnome:485';
export const TRACKERS = { first: 'rs:tracker_gnome_1', second: 'rs:tracker_gnome_2', third: 'rs:tracker_gnome_3' } as const;
export const COMMANDER = 'rs:khazard_commander';
export const WARLORD = 'rs:khazard_warlord';

export const owns = (player: Player, key: string): boolean =>
    player.inventory.has(key) || player.bank.has(key) || player.isItemEquipped(key);
export const loses = (player: Player, key: string): void => {
    player.removeFirstItem(gameId(key));
};

import { gameId } from '@engine/config/item-keys';
import type { PlayerQuest, QuestVarpValue, QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';

/**
 * Ernest the Chicken as reworked on 20 February 2006: Veronica outside Draynor Manor, Professor Oddenstein and his
 * machine on the top floor, and the three parts the gremlins took. The dialogue is 2009scape's (VeronicaDialogue,
 * ProfessorOddensteinPlugin, ErnestDialogue) with the OSRS wiki's transcript where 2009scape folds branches together;
 * the logic, moods and the lever maze's truth table are 2004scape's quest_haunted.
 *
 * The stages are 2004scape's `haunted` varp (quest_haunted.constant); the 435 cache's Jagex names call varp 32
 * `haunted` too, but nothing in this cache's configs reads it, so it is not sent.
 */
export const QUEST_ID = 'rs:ernest_the_chicken';

export const Stage = {
    notStarted: 0,
    started: 1,
    spokenToOddenstein: 2,
} as const;

export const PRESSURE_GAUGE = 'rs:pressure_gauge';
export const FISH_FOOD = 'rs:fish_food';
export const POISON = 'rs:poison';
export const POISONED_FISH_FOOD = 'rs:poisoned_fish_food';
/** The closet key: the cache names it plain "Key", like every other. */
export const CLOSET_KEY = 'rs:key';
export const RUBBER_TUBE = 'rs:rubber_tube';
export const OIL_CAN = 'rs:oil_can';
export const SPADE = 'rs:spade';
export const COINS = 'rs:coins';

export const VERONICA = 'rs:veronica';
export const ODDENSTEIN = 'rs:professor_oddenstein';
export const ERNEST = 'rs:ernest';
export const CHICKEN = 'rs:chicken:288';

/** The three machine parts, in the order the journal lists them (2009scape). */
export const PARTS = [OIL_CAN, PRESSURE_GAUGE, RUBBER_TUBE] as const;

export const stageOf = (player: Player): number | 'complete' => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? 'complete' : quest.progress;
};

/**
 * The basement's levers, A to F, by bit: 2004scape's `ernestlever` (bit set = the lever is down). The 435 cache shows
 * each with a multiloc on varbits 1788-1793, bits 1-6 of varp 33 (Jagex's `ernestlever`): one bit higher than
 * 2004scape's.
 */
export const LEVERS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;
export type Lever = (typeof LEVERS)[number];
export const LEVER_IDS = [146, 147, 148, 149, 150, 151];
const LEVER_VARBIT = 1788;

/**
 * The maze's nine doors, by object id, with 2004scape's names for them (the rooms each joins) and whether the levers
 * down (a bitmask) open it: 2004scape's `[oploc1,_haunted_door]`, word for word. The 435 cache shows each door with
 * a multiloc on varbits 1794-1802, bits 0-8 of varp 668 (Jagex's `ernestdoors`), in id order: 11449 shut, 11450 open.
 */
export const DOORS: { id: number; name: string; opens: (down: (lever: Lever) => boolean) => boolean }[] = [
    { id: 137, name: '1to2', opens: d => !d('A') && !d('B') && d('D') && d('E') && d('F') },
    { id: 138, name: '2to3', opens: d => !d('B') && d('D') && d('F') },
    { id: 139, name: '4to5', opens: d => d('A') && d('B') && d('D') },
    { id: 140, name: '5to6', opens: d => d('D') },
    { id: 141, name: '8to9', opens: d => !d('E') && d('F') },
    { id: 142, name: '2to5', opens: d => !d('A') && !d('B') && d('C') && d('D') && !d('E') && d('F') },
    { id: 143, name: '3to6', opens: d => !d('B') && d('D') && !d('F') },
    { id: 144, name: '4to7', opens: d => d('A') && d('B') && !d('C') && !d('D') && !d('E') && !d('F') },
    {
        id: 145,
        name: '5to8',
        opens: d => (!d('C') && d('D')) || (!d('A') && !d('B') && d('C') && d('D') && !d('E') && d('F')),
    },
];
export const DOOR_IDS = DOORS.map(door => door.id);
const DOOR_VARBIT = 1794;

export const isDown = (levers: number, lever: Lever): boolean => (levers & (1 << LEVERS.indexOf(lever))) !== 0;

/** Whether a maze door opens with these levers down. */
export const doorOpens = (doorId: number, levers: number): boolean =>
    DOORS.find(door => door.id === doorId)?.opens(lever => isDown(levers, lever)) ?? false;

/** The bitmask of the levers named, down. */
export const leversDown = (...down: Lever[]): number => down.reduce((mask, lever) => mask | (1 << LEVERS.indexOf(lever)), 0);

export const leversOf = (quest: PlayerQuest): number => quest.metadata.levers ?? 0;

export const setLevers = (player: Player, levers: number): void => {
    player.getQuest(QUEST_ID).metadata.levers = levers;
    player.sendQuestVarps(QUEST_ID);
};

/** Whether the fountain's piranhas are poisoned (2004scape's `haunted_manor_fountain_poisoned`). */
export const fountainPoisoned = (player: Player): boolean => player.getQuest(QUEST_ID).metadata.fountainPoisoned === true;

/** Draynor Manor's interdimensional rift (11355, 11354 when set). */
const RIFT_VARBIT = 1766;
/** Each lever up or down (varp 33), each maze door shut or open by them (varp 668), and the rift. */
export const ernestVarps: QuestVarps = quest => {
    const levers = leversOf(quest);
    const values: QuestVarpValue[] = LEVERS.map((lever, bit) => ({ varbit: LEVER_VARBIT + bit, value: isDown(levers, lever) ? 1 : 0 }));
    for (const [bit, door] of DOORS.entries()) {
        values.push({ varbit: DOOR_VARBIT + bit, value: doorOpens(door.id, levers) ? 1 : 0 });
    }
    // The rift in his portal machine, seen and entered once Ernest is himself again (2009scape sets it with the quest)
    values.push({ varbit: RIFT_VARBIT, value: quest.complete ? 1 : 0 });
    return values;
};

/** How long an item that did not fit the inventory lies on the ground for its owner. */
const DROPPED_TICKS = 300;

/** Gives an item, or puts it on the ground at `where` for the player when the inventory is full (2009scape's). */
export const giveOrDrop = (player: Player, itemKey: string, where: Position, amount = 1): void => {
    const given = amount === 1 ? player.giveItem(itemKey) : player.giveItem({ itemId: gameId(itemKey), amount });
    if (!given) {
        player.instance.spawnWorldItem({ itemId: gameId(itemKey), amount }, where.copy(), { owner: player, expires: DROPPED_TICKS });
    }
};

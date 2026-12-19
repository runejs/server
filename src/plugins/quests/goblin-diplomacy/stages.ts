import type { QuestVarps } from '@engine/config/quest-config';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';

/**
 * Goblin Diplomacy as reworked on 17 July 2006: the generals start it, three crates in the village hold goblin mail,
 * and Grubfoot tries each colour on behind the changing curtain. The dialogue is 2009scape's (GoblinGeneralDialogue,
 * GrubfootDialogue, GDiplomacyCutscene), with the OSRS wiki's transcript where 2009scape garbles a line; 2004scape's
 * quest_gobdip predates the rework and gives only moods and logic.
 *
 * The stages are the value of varp 62 (`goblinquest`) that the 435 cache reads: its Grubfoot (NPC 4495) is a
 * multi-NPC on varbit 2378, bits 0-5 of varp 62, wearing brown at 0 to 3 and 6, orange at 4 and blue at 5. So the
 * rework counts 4 once the orange armour is tried on and 5 once the blue is, and 6 when done. 2004scape's
 * pre-rework numbering (2 orange wanted, 3 blue, 4 brown) does not fit it.
 */
export const QUEST_ID = 'rs:goblin_diplomacy';

export const Stage = {
    notStarted: 0,
    /**
     * The generals want orange armour. Any of 1 to 3 dresses Grubfoot in brown; 2009scape sends 1. 3 is the step
     * before the cache's 4.
     */
    wantsOrange: 3,
    /** Grubfoot has tried on the orange armour, and the generals want blue. */
    wantsBlue: 4,
    /** Grubfoot has tried on the blue armour, and the generals want brown. */
    wantsBrown: 5,
} as const;

/** The value of varbit 2378 once the quest is complete (2004scape's ^gobdip_complete). */
const COMPLETE_VARBIT_VALUE = 6;

export const GOBLIN_MAIL = 'rs:goblin_mail';
export const ORANGE_GOBLIN_MAIL = 'rs:orange_goblin_mail';
export const BLUE_GOBLIN_MAIL = 'rs:blue_goblin_mail';
export const GOBLIN_MAILS = [GOBLIN_MAIL, ORANGE_GOBLIN_MAIL, BLUE_GOBLIN_MAIL];
export const GOLD_BAR = 'rs:gold_bar';

/** Both pairs of generals: the 2004 ones the world spawns today, and the rework's, with the new goblin models. */
export const GENERALS = {
    old: { bentnoze: 'rs:general_bentnoze', wartface: 'rs:general_wartface' },
    rework: { bentnoze: 'rs:general_bentnoze:4493', wartface: 'rs:general_wartface:4494' },
} as const;

export const ALL_GENERALS = [GENERALS.old.bentnoze, GENERALS.old.wartface, GENERALS.rework.bentnoze, GENERALS.rework.wartface];

/** Grubfoot in each colour, and the multi-NPC that shows the one the player's stage dresses him in. */
export const GRUBFOOT = {
    brown: 'rs:grubfoot',
    orange: 'rs:grubfoot:4497',
    blue: 'rs:grubfoot:4498',
    multi: 'rs:unnamed_4495',
} as const;

export type Colour = 'orange' | 'blue' | 'brown';

/** What the generals want at a stage: the colour, the goblin mail that is it, and the stage after it is tried on. */
export interface Wanted {
    colour: Colour;
    mail: string;
    next: number | 'complete';
}

export const WANTED: { [stage: number]: Wanted } = {
    [Stage.wantsOrange]: { colour: 'orange', mail: ORANGE_GOBLIN_MAIL, next: Stage.wantsBlue },
    [Stage.wantsBlue]: { colour: 'blue', mail: BLUE_GOBLIN_MAIL, next: Stage.wantsBrown },
    [Stage.wantsBrown]: { colour: 'brown', mail: GOBLIN_MAIL, next: 'complete' },
};

export const stageOf = (player: Player): number | 'complete' => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? 'complete' : quest.progress;
};

export const wantedAt = (stage: number | 'complete'): Wanted | undefined => (stage === 'complete' ? undefined : WANTED[stage]);

/** The Grubfoot a player sees: the colour he last tried on (the cache's multi-NPC children). */
export const grubfootFor = (stage: number | 'complete'): string =>
    stage === Stage.wantsBlue ? GRUBFOOT.orange : stage === Stage.wantsBrown ? GRUBFOOT.blue : GRUBFOOT.brown;

/** The three crates with goblin mail, each with the bit of varp 62 the cache keeps for it (gobdip_crateN_searched). */
export const CRATES: { id: number; varbit: number }[] = [
    { id: 16559, varbit: 2379 },
    { id: 16560, varbit: 2380 },
    { id: 16561, varbit: 2381 },
];

/** The crates this player has taken goblin mail from, by object id, kept in the quest's metadata. */
export const searchedCrates = (player: Player): number[] => player.getQuest(QUEST_ID).metadata.searchedCrates ?? [];

/** Varp 62: the stage (varbit 2378), which dresses Grubfoot, and the crates searched (varbits 2379 to 2381). */
export const goblinDiplomacyVarps: QuestVarps = quest => {
    const searched: number[] = quest.metadata.searchedCrates ?? [];
    const stage = quest.complete ? COMPLETE_VARBIT_VALUE : typeof quest.progress === 'number' ? quest.progress : 0;
    return [{ varbit: 2378, value: stage }, ...CRATES.map(crate => ({ varbit: crate.varbit, value: searched.includes(crate.id) ? 1 : 0 }))];
};

/** How long an item that did not fit the inventory lies on the ground for its owner. */
const DROPPED_TICKS = 300;

/** Gives an item, or puts it on the ground at `where` for the player when the inventory is full (2009scape's). */
export const giveOrDrop = (player: Player, itemKey: string, where: Position): void => {
    if (!player.giveItem(itemKey)) {
        player.instance.spawnWorldItem(gameId(itemKey), where.copy(), { owner: player, expires: DROPPED_TICKS });
    }
};

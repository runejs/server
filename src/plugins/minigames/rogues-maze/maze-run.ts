import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { type Area, areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { setRestoringRule } from '@plugins/combat/core/regeneration';
import { Mood } from '@plugins/quests/mesanim';

/**
 * One go at the Rogues' Den's maze: what it has cost so far, and what it pays. "Think of your total agility and thieving levels as
 * points to spend", which do not come back in there; one who runs out, sets off a trap or gives up is put out by the way in (Jagex's
 * Knowledge Base, article 1985). Each level spent is worth 12 experience at the end, and a part of it to one who does not get that far
 * (the OSRS wiki's Rogues' Den; on film "You gained: 132 Thieving Experience. 492 Agility Experience.", 3gz1D3Zgywc, 1 September
 * 2006). It is kept with the player, so a logout costs nothing. What Brian says, and to whom, is the wiki's Transcript:Brian
 * O'Richard; "the prize" is for whoever holds four things or more, and so the film's winner, with three, does not hear of it.
 *
 * UNVERIFIED (CW-87): what part, for which the wiki has only "a fraction ... depending on distance": here as much of it as the levels
 * spent are of what the whole way took on film. A film or a recording of one put out, with the experience shown, would settle it.
 */
export type MazeSkill = 'agility' | 'thieving';
interface Run {
    agility: number;
    thieving: number;
    /** Whether they have come past the first pendulum: nobody is paid who has not. */
    far?: boolean;
}

export const MAZE: Area[] = [{ x: 2944, y: 4992, w: 128, h: 128, level: 1 }];
/** The eight safes' room, in the middle of it all. */
const SAFES: Area = { x: 3010, y: 5042, w: 12, h: 12, level: 1 };
export const LOBBY = new Position(3056, 4990, 1);
export const JEWEL = 'rs:mystic_jewel';
const LEFT_BEHIND = [JEWEL, 'rs:flash_powder', 'rs:tile:5568', 'rs:tiles', 'rs:tiles:5570', 'rs:tiles:5571'];
const BRIAN = 'rs:brian_o_richard';

const XP_A_LEVEL = 12;
/** What it took one to get there on film: 41 levels of Agility and 11 of Thieving (3gz1D3Zgywc, 1 September 2006). */
const WHOLE_WAY = 52;
const RUN = 'roguesMaze';

export const isInMaze = ({ position }: Player): boolean => MAZE.some(area => areaContains(area, position));

export const runOf = (player: Player): Run | undefined => player.savedMetadata[RUN];

const setLevel = (player: Player, skill: Skill, level: number): void => {
    player.skills.setLevel(skill, level);
    player.outgoingPackets.updateSkill(skill, level, player.skills.get(skill).exp);
};
const skillOf = { agility: Skill.AGILITY, thieving: Skill.THIEVING } as const;

const wholeAgain = (player: Player): void => {
    for (const skill of Object.values(skillOf)) {
        setLevel(player, skill, player.skills.getLevelForExp(player.skills.get(skill).exp));
    }
};

export const beginRun = (player: Player): void => {
    player.savedMetadata[RUN] = { agility: 0, thieving: 0 } satisfies Run;
    wholeAgain(player);
    setLevel(player, Skill.PRAYER, 0);
};

/** Takes levels off a skill for an obstacle; false, and nothing taken, when there are not so many left. */
export const spend = (player: Player, skill: MazeSkill, levels: number): boolean => {
    const run = runOf(player);
    const left = player.skills.getLevel(skill);
    if (!run || left < levels) {
        return false;
    }
    run[skill] += levels;
    setLevel(player, skillOf[skill], left - levels);
    return true;
};

/** Forgets the run and what belongs to it, for one who has left the maze whatever way they went, or given up in it. */
export const endRun = (player: Player, keeps: string[] = []): Run | undefined => {
    const run = runOf(player);
    if (!run) {
        return undefined;
    }
    delete player.savedMetadata[RUN];
    for (const key of LEFT_BEHIND.filter(key => !keeps.includes(key))) {
        const itemId = gameId(key);
        player.inventory.items.forEach((item, slot) => {
            if (item?.itemId === itemId) {
                player.inventory.set(slot, null);
            }
        });
    }
    wholeAgain(player);
    setLevel(player, Skill.PRAYER, player.skills.getLevelForExp(player.skills.get(Skill.PRAYER).exp));
    return run;
};

const ENOUGH_FOR_A_PRIZE = 4;
const howTheyDid = (player: Player, run: Run): string => {
    if (areaContains(SAFES, player.position)) {
        return player.inventory.items.filter(Boolean).length >= ENOUGH_FOR_A_PRIZE
            ? 'Wow you even managed to get the prize, well done!'
            : 'Amazing, you made it so far!';
    }
    return run.far
        ? "Well you didn't do too badly, but you didn't make it nearly as far as others have."
        : "Oh dear, you really didn't get very far did you?";
};

/** Puts the player out by the way in, pays them, and has Brian say how they did. */
export const putOut = async (player: Player): Promise<void> => {
    // The spring's fall, the gas and the blast hold their last picture, on which the player is gone from sight, until somebody ends them
    player.stopAnimation();
    const run = runOf(player);
    if (!run) {
        // Up in the viewing gallery, with no run left to pay for
        player.teleport(LOBBY.copy());
        return;
    }
    const line = howTheyDid(player, run);
    const madeIt = areaContains(SAFES, player.position);
    endRun(player);
    player.interfaceState.closeAllSlots();
    player.teleport(LOBBY.copy());
    const brian = { npc: BRIAN, key: 'brian' };
    if (!madeIt && !run.far) {
        await dialogue([player, brian], [brian => [Mood.neutral, line]]);
        return;
    }
    const share = madeIt ? 1 : Math.min(1, (run.thieving + run.agility) / WHOLE_WAY);
    const [thieving, agility] = [run.thieving, run.agility].map(levels => Math.floor(levels * XP_A_LEVEL * share));
    player.skills.addExp('thieving', thieving);
    player.skills.addExp('agility', agility);
    await dialogue(
        [player, brian],
        [brian => [Mood.neutral, line], text => `You gained:\n${thieving} Thieving Experience.\n${agility} Agility Experience.`],
    );
};

setRestoringRule('rogues-maze', player => !runOf(player));

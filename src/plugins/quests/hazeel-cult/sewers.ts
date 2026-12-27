import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { darken, lighten } from '@engine/interface/fade';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { Sound, onObstacle, tick } from '@plugins/skills/agility/obstacles';
import { QUEST_ID } from './stages';

/** The cave, the raft and the five valves above it, which send it farther the more of them are right: quest_hazeelcult.rs2. UNVERIFIED (CQ-118). */
export const CAVE = 2852;
export const CAVE_STAIRS = 2853;
export const RAFT = 2849;
/** From west to east, as they count, and which way each has to be turned: as the amulet has it. */
export const VALVES = { 2844: 'right', 2845: 'right', 2846: 'left', 2847: 'right', 2848: 'right' } as const;
type Valve = keyof typeof VALVES;
type Way = (typeof VALVES)[Valve];

/** The ones that stand right, none to begin with. */
const rightValves = (player: Player): number[] => (player.getQuest(QUEST_ID).metadata.valves as number[] | undefined) ?? [];

export const turnsValve =
    (way: Way) =>
    async ({ player, object }: ObjectInteractionAction): Promise<void> => {
        const others = rightValves(player).filter(valve => valve !== object.objectId);
        const isRight = VALVES[object.objectId as Valve] === way;
        player.getQuest(QUEST_ID).metadata.valves = isRight ? [...others, object.objectId] : others;
        await dialogue(
            [player],
            [
                text =>
                    `You turn the large metal valve to the ${way}. Beneath your feet you can hear the sudden sound of rushing water from the sewer.`,
            ],
        );
    };

/** How many are right from the west on: the first wrong one ends it. */
export const valvesInARow = (player: Player): number => {
    const right = rightValves(player);
    const wrong = Object.keys(VALVES).findIndex(valve => !right.includes(Number(valve)));
    return wrong === -1 ? Object.keys(VALVES).length : wrong;
};

const AT_CLIVETS = { x: 2567, y: 9679 };
const BACK_AT_CLIVETS = new Position(2567, 9680, 0);
const ISLANDS = [
    { nth: 'first', at: new Position(2578, 9687, 0) },
    { nth: 'second', at: new Position(2593, 9694, 0) },
    { nth: 'third', at: new Position(2599, 9712, 0) },
    { nth: 'fourth', at: new Position(2616, 9725, 0) },
];
const HIDEOUT = new Position(2606, 9692, 0);

const DRAIN = 'rs:sound/drain';
const RIDES_IN_TICKS = 3;
/**
 * The line with nothing to click, the drain and the dark in one tick, the player put there three on, and a tick later the light and the line
 * again to click away: OSRS recording 1694, twice (t6569 to t6573, t6876 to t6880), where Lost City 377 rides at once and unheard.
 * UNVERIFIED (CQ-118): that it was so in 2006, for that raft goes for Secrets of the North, and that the islands and the way back go as the way
 * to the hideout, the only one recorded. A film of 2006 or 2007 of a ride would settle both.
 */
const washesUp = async (player: Player, at: Position, says: string): Promise<void> => {
    const line: DialogueTree = [text => says];
    await onObstacle(player, async () => {
        await dialogue([player], line, { held: true });
        player.playSound(DRAIN, 1, 30);
        void darken(player);
        await activeWorld.ticks(RIDES_IN_TICKS);
        player.teleport(at.copy());
        await tick();
    });
    if (!activeWorld.playerOnline(player)) {
        return;
    }
    void lighten(player);
    await dialogue([player], line);
};

export const boardsRaft = async ({ player, position }: ObjectInteractionAction): Promise<void> => {
    if (position.x !== AT_CLIVETS.x || position.y !== AT_CLIVETS.y) {
        await washesUp(player, BACK_AT_CLIVETS, `The raft flows with the current back to the cave entrance.`);
        return;
    }
    const right = valvesInARow(player);
    if (right === 0) {
        player.sendMessage('The current is flowing against the raft. It will not move.');
        return;
    }
    const island = ISLANDS[right - 1];
    if (!island) {
        await washesUp(player, HIDEOUT, `The raft washes up the sewer, past the islands until it reaches the end of the sewer passage.`);
        return;
    }
    await washesUp(
        player,
        island.at,
        `The raft washes up the sewer, and stops at the ${island.nth} island. You need to find the right combination of the five sewer valves above to get further.`,
    );
};

const IN_CAVE = new Position(2570, 9682, 0);
const OUT_OF_CAVE = new Position(2587, 3237, 0);
/** human_longcrawl. */
const CRAWL = 2796;
/**
 * On all fours, two ticks after getting there, and in a tick later: OSRS recording 1694, twice (t6561 to t6564, t6868 to t6871), where Lost
 * City has no movement. The line is Lost City's and on the film NqgES3kGOHI (4 March 2007); the recording is without it. UNVERIFIED (CQ-118):
 * that it comes with the crawl.
 */
export const entersCave = ({ player }: ObjectInteractionAction): Promise<void> =>
    onObstacle(player, async () => {
        player.sendMessage('You enter the cave.');
        player.playAnimation(CRAWL);
        player.playSound(Sound.CLIMBING_LOOP, 2, 4);
        await tick();
        player.stopAnimation();
        player.teleport(IN_CAVE.copy());
    });
export const leavesCave = ({ player }: ObjectInteractionAction): void => {
    player.sendMessage('You climb up the stairs.');
    player.teleport(OUT_OF_CAVE.copy());
};

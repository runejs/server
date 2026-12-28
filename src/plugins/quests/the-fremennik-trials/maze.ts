import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { climb, walkOver } from '@plugins/skills/agility/obstacles';
import { isFremennik, isUnderWay, trialOf, wins } from './stages';
import { SWENSEN } from './swensen';

/**
 * The maze under Swensen's house, of eight rooms: one portal in each of seven leads on, every other to one of twenty places by chance, and by
 * the ropes one is out of it. viking_hallifred.rs2.
 */
/** As far as he strolls from where any of the ways out sets one down: Lost City looks five tiles for him, and has nobody hear of it from farther. */
const HEARS = 9;
const at = (x: number, y: number): Position => new Position(x, y, 0);
const IN_THE_MAZE = at(2631, 10004);
const UP_THE_LADDER = at(2644, 3658);
const UP_THE_ROPE = at(2647, 3658);
const OUT_OF_THE_MAZE = at(2649, 3661);

interface Way {
    to: readonly [x: number, y: number];
    /** The tile they then walk on to, from the one they come out at. */
    step: readonly [x: number, y: number];
}
export const WAYS_ON: Record<string, Way> = {
    'rs:object/4150': { to: [2642, 10018], step: [0, -1] },
    'rs:object/4151': { to: [2650, 10004], step: [1, 0] },
    'rs:object/4152': { to: [2668, 10015], step: [-1, 0] },
    'rs:object/4153': { to: [2630, 10029], step: [0, -1] },
    'rs:object/4154': { to: [2653, 10034], step: [0, 1] },
    'rs:object/4155': { to: [2669, 10026], step: [-1, 0] },
    'rs:object/4156': { to: [2665, 10038], step: [0, 0] },
};
const ASTRAY: Way[] = [
    { to: [2633, 10037], step: [-1, 0] },
    { to: [2642, 10036], step: [0, 1] },
    { to: [2631, 10018], step: [0, -1] },
    { to: [2631, 10012], step: [0, 1] },
    { to: [2656, 10015], step: [-1, 0] },
    { to: [2661, 10004], step: [1, 0] },
    { to: [2631, 10002], step: [0, 1] },
    { to: [2645, 10039], step: [-1, 0] },
    { to: [2627, 10037], step: [1, 0] },
    { to: [2653, 10018], step: [0, -1] },
    { to: [2657, 10026], step: [-1, 0] },
    { to: [2667, 10004], step: [-1, 0] },
    { to: [2627, 10037], step: [1, 0] },
    { to: [2642, 10029], step: [0, -1] },
    { to: [2651, 10026], step: [1, 0] },
    { to: [2642, 10023], step: [0, 1] },
    { to: [2639, 10005], step: [1, 0] },
    { to: [2628, 10015], step: [1, 0] },
    { to: [2645, 10005], step: [-1, 0] },
    { to: [2650, 10015], step: [1, 0] },
];

const says = async (player: Player, tree: DialogueTree): Promise<void> => {
    const swensen = npcNear(player, SWENSEN, HEARS);
    if (swensen) {
        await dialogue([player, { npc: swensen, key: 'swensen' }], tree);
    }
};

export const goesDown: objectInteractionActionHandler = async ({ player }) => {
    const state = trialOf(player, 'swensen');
    if (isFremennik(player) || state === 'won') {
        await dialogue([player], [player => [Mood.angry, `No way am I doing that maze again!`]]);
    } else if (!isUnderWay(player)) {
        await says(player, [
            swensen => [Mood.angry, `Hey! Outerlander! Do you normally just barge into someones home and wander around as you please?`],
            player => [Mood.confused, `Erm.... Well, yes actually.`],
            swensen => [Mood.angry, `Well not here you don't.`],
        ]);
    } else if (!state) {
        await says(player, [
            swensen => [Mood.angry, `Have you no manners outerlander? This is my home, you will show me the due respect!`],
            player => [Mood.confused, `Erm.... sorry I guess.`],
        ]);
    } else {
        await climb(player, 0, IN_THE_MAZE);
    }
};

export const climbsBack: objectInteractionActionHandler = async ({ player }) => {
    await climb(player, 0, UP_THE_LADDER);
    if (await waitsThere(player, 0)) {
        await says(player, [
            swensen => [Mood.happy, `Decided you could not solve my labyrinth after all, did you outerlander? Too tricky for you?`],
            player => [Mood.neutral, `I just changed my mind. I'll do it later on.`],
        ]);
    }
};

export const climbsRope: objectInteractionActionHandler = async ({ player }) => {
    await climb(player, 0, UP_THE_ROPE);
    if (await waitsThere(player, 0)) {
        await says(player, [
            swensen => [Mood.happy, `Decided you could not solve my labyrinth after all, did you outerlander? Too tricky for you?`],
            player => [Mood.confused, `Yeah, it is really confusing down there...`],
            swensen => [Mood.happy, `Hahaha! Don't worry outerlander, you are not the first to fail its puzzle!`],
        ]);
    }
};

export const climbsOut: objectInteractionActionHandler = async ({ player }) => {
    await climb(player, 0, OUT_OF_THE_MAZE);
    wins(player, 'swensen');
    if (await waitsThere(player, 0)) {
        await says(player, [
            swensen => [Mood.neutral, `Outerlander! You have finished my maze! I am genuinely impressed!`],
            player => [Mood.quiz, `So does that mean I can rely on your vote at the council of elders to allow me into your village?`],
            swensen => [Mood.happy, `Of course outerlander! I am nothing if not a man of my word!`],
            swensen => [Mood.happy, `Thanks!`],
        ]);
    }
};

const goesThrough = async (player: Player, { to: [x, y], step: [east, north] }: Way): Promise<void> => {
    player.teleport(at(x, y));
    if ((east || north) && (await waitsThere(player, 0))) {
        await walkOver(player, east, north);
    }
};

export const throughPortal = ({ player, object }: ObjectInteractionAction): Promise<void> =>
    goesThrough(player, WAYS_ON[`rs:object/${object.objectId}`] ?? ASTRAY[randomBetween(0, ASTRAY.length - 1)]);

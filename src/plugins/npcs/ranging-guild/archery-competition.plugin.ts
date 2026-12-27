import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { projectileOf, spendAmmunition } from '@plugins/combat/core/ammunition';
import { ARROW, flightCycles } from '@plugins/combat/core/projectiles';
import { playerRangedRoll } from '@plugins/combat/core/rolls';
import { wieldedWeapon } from '@plugins/combat/core/weapons';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';

/**
 * The Ranging Guild's archery competition: 200 coins for ten bronze arrows and ten shots at the targets, a ticket for every
 * ten points, and half the points in experience (Jagex's manual, article 1983, 2 November 2006). Anybody's bronze arrows do,
 * once the judge is paid (there, and the RuneScape wiki of 28 October 2006). As Lost City 377 has it (game_ranging/scripts/target.rs2 and competition_judge.rs2), whose varps and window the
 * 435 cache still has. The judge's words are the OSRS wiki's Transcript:Competition Judge (rev 15255762); those it lacks, for
 * a player out of arrows and for the better scores, are Lost City's, as are the moods.
 */
const JUDGE = 'rs:competition_judge';
const TARGET = 'rs:object/2513';
const BRONZE_ARROW = 'rs:bronze_arrow';
const TICKET = 'rs:archery_ticket';

const ENTRY_FEE = 200;
const ARROWS_FEE = 100;
const SHOTS = 10;
/** 1 as the player enters and one more for every shot, so this is all ten fired. */
const ALL_FIRED = SHOTS + 1;

/** An ap-op's range: a player shoots from where they stand within it. */
const TARGET_RANGE = 10;
/** Nearer than this, the player has walked round the hay bales. */
const BALES_DISTANCE = 5;
/** How near the player the judge must be to answer for his targets. */
const JUDGE_REACH = 5;

const BOW_ANIMATION = 426;
const BOW_SOUND = 'rs:sound/arrowlaunch2';
const LAUNCH_HEIGHT = 96;
/** RuneScript's p_delay(2): the arrow's flight, before the target is shown. */
const FLIGHT = 2;
const VIEW = 32;

/** The target's window, and the line that says where the arrow struck. */
const TARGET_WINDOW = 325;
const STRUCK_LINE = 123;
/** What the window draws the arrows left, the score and the arrow in the target from. */
const Varp = { COUNT: 156, SCORE: 157, HIT: 158 } as const;

/** The rings from the edge in: the roll to reach each, its points, and the arrow marks the window has in it. */
const RINGS: { defence: number; points: number; marks: [number, number]; line: string }[] = [
    { defence: 1000, points: 10, marks: [9, 10], line: 'Hit Black!' },
    { defence: 2000, points: 20, marks: [5, 8], line: 'Hit Blue!' },
    { defence: 3000, points: 30, marks: [2, 4], line: 'Hit Red!' },
    { defence: 4000, points: 50, marks: [1, 1], line: 'Hit Yellow!' },
    { defence: 7000, points: 100, marks: [0, 0], line: 'Bulls-Eye!' },
];
const MISSED: (typeof RINGS)[number] = { defence: 0, points: 0, marks: [11, 11], line: 'Missed!' };

const ENTRY = 'archeryCompetition';

interface Entry {
    count: number;
    score: number;
}

const entryOf = (player: Player): Entry => (player.savedMetadata[ENTRY] as Entry | undefined) ?? { count: 0, score: 0 };

/**
 * The ring a shot reaches: each in turn from the edge, until the shot fails one.
 *
 * UNVERIFIED (MT-24): the rolls are the OSRS wiki's (Module:Chart data/ranging guild target region chance), which Lost City
 * uses too. Points noted from a video of 2006, with the archer's levels and bow in view, would test them.
 */
const ringStruck = (attackRoll: number): (typeof RINGS)[number] => {
    let struck = MISSED;
    for (const ring of RINGS) {
        if (randomBetween(0, attackRoll) <= randomBetween(0, ring.defence)) {
            break;
        }
        struck = ring;
    }
    return struck;
};

const judgeNear = (player: Player): Npc | undefined =>
    activeWorld
        .findNpcsByKey(JUDGE, player.instance.instanceId)
        .find(judge => judge.position.level === player.position.level && judge.position.distanceBetween(player.position) <= JUDGE_REACH);

/** The judge says why not, when he is near enough to see it; otherwise the player is told. */
const refuse = async (player: Player, judges: string, otherwise: string): Promise<void> => {
    const npc = judgeNear(player);
    if (npc) {
        await dialogue([player, { npc, key: 'judge' }], [judge => [Mood.neutral, judges]]);
    } else {
        player.sendMessage(otherwise);
    }
};

const showArrow = (player: Player, target: Position, distance: number, travel: number): void => {
    const { x, y } = player.position;
    for (const viewer of activeWorld.findNearbyPlayers(player.position, VIEW, player.instance.instanceId)) {
        viewer.outgoingPackets.sendProjectile(
            player.position,
            target.x - x,
            target.y - y,
            travel,
            ARROW.startHeight,
            ARROW.endHeight,
            flightCycles(ARROW, distance),
            0,
            ARROW.delay,
            ARROW.slope as number,
            ARROW.offset,
        );
    }
};

const fireAt: objectInteractionActionHandler = async ({ player, position }) => {
    const { count } = entryOf(player);
    if (count === 0) {
        return refuse(
            player,
            `Sorry, you may only use the targets for the competition, not for practicing.`,
            'Maybe you should ask before using those.',
        );
    }
    if (count === ALL_FIRED) {
        const npc = judgeNear(player);
        if (npc) {
            return reward(player, npc);
        }
        player.sendMessage("You've fired all your arrows, maybe you should talk to the Judge.");
        return;
    }
    if (wieldedWeapon(player)?.equipmentData?.weaponInfo?.style !== 'bow') {
        return refuse(player, `You need a bow to take part in the competition.`, 'A bow might help here...');
    }
    const arrow = findItem(BRONZE_ARROW)!;
    if (player.getEquippedItem('quiver')?.itemId !== arrow.gameId) {
        return refuse(player, `I suggest you use the 10 bronze arrows I gave you.`, "You'll be needing those bronze arrows...");
    }
    const distance = Math.max(Math.abs(player.position.x - position.x), Math.abs(player.position.y - position.y));
    if (distance < BALES_DISTANCE) {
        player.sendMessage('You should probably be behind the hay bales.');
        return;
    }

    player.interfaceState.closeAllSlots();
    player.face(position);
    player.sendMessage('You carefully aim at the target...');
    const { launch, travel } = projectileOf(arrow);
    player.playAnimation(BOW_ANIMATION);
    player.playSound(BOW_SOUND);
    if (launch !== undefined) {
        player.playGraphics({ id: launch, delay: 0, height: LAUNCH_HEIGHT });
    }
    // The roll reads the worn bonuses, so it comes before the last arrow leaves the quiver
    const ring = ringStruck(playerRangedRoll(player).attackRoll);
    spendAmmunition(player, arrow);
    showArrow(player, position, distance, travel);
    // The shot is fired: it counts, though the player leaves before it lands
    const { score } = entryOf(player);
    const now: Entry = { count: count + 1, score: score + ring.points };
    player.savedMetadata[ENTRY] = now;
    try {
        await player.delayManager.scriptDelay(FLIGHT);
    } catch {
        // Logged out meanwhile: the shot has counted
        return;
    }

    if (ring.points > 0) {
        player.skills.addExp('ranged', ring.points / 2);
    }
    player.outgoingPackets.updateClientConfig(Varp.COUNT, now.count);
    player.outgoingPackets.updateClientConfig(Varp.SCORE, now.score);
    player.outgoingPackets.updateClientConfig(Varp.HIT, randomBetween(...ring.marks));
    player.outgoingPackets.updateWidgetString(TARGET_WINDOW, STRUCK_LINE, ring.line);
    player.interfaceState.openWidget(TARGET_WINDOW, { slot: 'screen' });
};

const RULES = `You're given 10 shots at the targets, for each hit you will receive points. At the end you'll be awarded 1 ticket for every 10 points.`;

/** The player takes the judge up on it: the fee, the arrows, and the ten shots begin. `broke` is said by one short of the fee. */
const takePart = async (player: Player, npc: Npc, broke: () => Promise<unknown>): Promise<void> => {
    const agreed = await dialogue(
        [player, { npc, key: 'judge' }],
        [player => [Mood.happy, `Sure, I'll give it a go.`], judge => [Mood.happy, `Great! That will be 200 coins then please.`]],
    );
    if (!agreed) {
        return;
    }
    if (coinsHeld(player) < ENTRY_FEE) {
        await broke();
        return;
    }
    payCoins(player, ENTRY_FEE);
    giveOrDrop(player, { itemId: gameId(BRONZE_ARROW), amount: SHOTS });
    player.savedMetadata[ENTRY] = { count: 1, score: 0 };
    await dialogue([player], [text => 'You pay the judge and he gives you 10 bronze arrows.']);
};

const tooPoor = (player: Player, npc: Npc) => () =>
    dialogue(
        [player, { npc, key: 'judge' }],
        [
            player => [Mood.sad, `Oops, I don't have enough coins on me...`],
            judge => [Mood.neutral, `Never mind, come back when you've got enough.`],
        ],
    );

const offer = async (player: Player, npc: Npc): Promise<void> => {
    let takesPart = false;
    await dialogue(
        [player, { npc, key: 'judge' }],
        [
            judge => [Mood.happy, `Hello there, would you like to take part in the archery competition? It only costs 200 coins to enter.`],
            options => [
                `Sure, I'll give it a go.`,
                [execute(() => (takesPart = true))],
                `What are the rules?`,
                [
                    player => [Mood.quiz, `What are the rules?`],
                    judge => [Mood.happy, `The rules are very simple:`],
                    judge => [Mood.neutral, RULES],
                    judge => [
                        Mood.neutral,
                        `The tickets can be exchanged for goods from our stores. Do you want to give it a go? Only 200 coins.`,
                    ],
                    options => [
                        `Sure, I'll give it a go.`,
                        [execute(() => (takesPart = true))],
                        `No thanks.`,
                        [player => [Mood.neutral, `No thanks.`]],
                    ],
                ],
                `No thanks.`,
                [player => [Mood.neutral, `No thanks.`]],
            ],
        ],
    );
    if (takesPart) {
        await takePart(player, npc, tooPoor(player, npc));
    }
};

/**
 * What the judge thinks of the score, by its average over the shots fired.
 *
 * UNVERIFIED (MT-25): Lost City's bounds, for which it says the wiki's (up to 80 and from 90, whatever the shots) are wrong; its
 * own leave out an average of just 50, put with the 20s to 40s here. The two best lines are only in Lost City.
 */
const encouragement = ({ count, score }: Entry): string => {
    const fired = count - 1;
    if (fired === 0) {
        return `You haven't started yet.`;
    }
    const average = Math.floor(score / fired);
    if (average === 100) {
        return `Amazing, don't falter now.`;
    }
    if (average > 50) {
        return `You're doing very well.`;
    }
    return average > 20 ? `You're pretty good, keep it up.` : `Not bad, keep going.`;
};

const sellArrows = async (player: Player, npc: Npc): Promise<void> => {
    let buys = false;
    const answered = await dialogue(
        [player, { npc, key: 'judge' }],
        [
            judge => [Mood.happy, `Hello again, do you need reminding of the rules?`],
            player => [Mood.neutral, `Well, I actually don't have any more arrows. Could I get some?`],
            judge => [Mood.neutral, `Ok, but it'll cost you 100 coins.`],
            options => [
                `Sure, i'll take some.`,
                [player => [Mood.happy, `Sure, i'll take some.`], execute(() => (buys = true))],
                `No thanks.`,
                [player => [Mood.neutral, `No thanks.`]],
            ],
        ],
    );
    if (!answered || !buys) {
        return;
    }
    if (coinsHeld(player) < ARROWS_FEE) {
        await tooPoor(player, npc)();
        return;
    }
    payCoins(player, ARROWS_FEE);
    giveOrDrop(player, { itemId: gameId(BRONZE_ARROW), amount: SHOTS });
    player.sendMessage('You pay the judge and he gives you 10 bronze arrows.');
};

const remind = async (player: Player, npc: Npc): Promise<void> => {
    const entry = entryOf(player);
    await dialogue(
        [player, { npc, key: 'judge' }],
        [
            judge => [Mood.happy, `Hello again, do you need reminding of the rules?`],
            options => [
                `Yes please.`,
                [
                    player => [Mood.neutral, `Yes please.`],
                    judge => [Mood.happy, `The rules are very simple:`],
                    judge => [Mood.neutral, RULES],
                    judge => [Mood.neutral, `The tickets can be exchanged for goods from our stores. Good luck!`],
                ],
                `No thanks, I've got it.`,
                [player => [Mood.neutral, `No thanks, I've got it.`], judge => [Mood.happy, `Glad to hear it, good luck!`]],
                `How am I doing so far?`,
                [
                    player => [Mood.quiz, `How am I doing so far?`],
                    judge => [Mood.happy, `So far your score is: ${entry.score}. ${encouragement(entry)}`],
                ],
            ],
        ],
    );
};

/** All ten fired: the tickets, and another go. */
const reward = async (player: Player, npc: Npc): Promise<void> => {
    const { score } = entryOf(player);
    const tickets = score / 10;
    delete player.savedMetadata[ENTRY];
    if (tickets > 0) {
        giveOrDrop(player, { itemId: gameId(TICKET), amount: tickets });
    }
    let again = false;
    await dialogue(
        [player, { npc, key: 'judge' }],
        [
            judge => [
                Mood.happy,
                `Well done. Your score is: ${score}. For that score you will receive ${tickets} Archery tickets. Would you like to try again for another 200 coins?`,
            ],
            options => [
                `Sure, I'll give it a go.`,
                [execute(() => (again = true))],
                `No thanks.`,
                [player => [Mood.neutral, `No thanks.`]],
            ],
        ],
    );
    if (again) {
        await takePart(player, npc, () => dialogue([player], [player => [Mood.sad, `I haven't got the money.`]]));
    }
};

const hasArrows = (player: Player): boolean =>
    player.inventory.has(gameId(BRONZE_ARROW)) || player.getEquippedItem('quiver')?.itemId === gameId(BRONZE_ARROW);

const talkToJudge: npcInteractionActionHandler = async ({ player, npc }) => {
    const { count } = entryOf(player);
    if (count === 0) {
        return offer(player, npc);
    }
    if (count === ALL_FIRED) {
        return reward(player, npc);
    }
    return hasArrows(player) ? remind(player, npc) : sellArrows(player, npc);
};

export default {
    pluginId: 'rs:ranging_guild_archery_competition',
    hooks: [
        { type: 'npc_interaction', npcs: JUDGE, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talkToJudge },
        {
            type: 'object_interaction',
            objectIds: TARGET,
            options: 'fire-at',
            walkTo: true,
            approachRange: TARGET_RANGE,
            arriveDelay: false,
            handler: fireAt,
        },
    ],
};

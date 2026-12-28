import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { getVarbitMorphIndex, setVarbit } from '@engine/util/varbits';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { animationIds } from '@engine/world/config/animation-ids';
import { soundIds } from '@engine/world/config/sound-ids';
import { Position } from '@engine/world/position';
import { onObstacle, walkOverTo } from '@plugins/skills/agility/obstacles';
import { MINING_SOUNDS } from '@plugins/skills/mining/mining.constants';
import { bestPickaxe } from '@plugins/skills/mining/pickaxes';
import { bestAxe } from '@plugins/skills/woodcutting/axes';
import { WOODCUTTING_SOUNDS } from '@plugins/skills/woodcutting/woodcutting.constants';

/**
 * The Abyss's outer ring: twelve places round it, each shown to a player as an obstacle by their layout (varbit 625,
 * 0 to 11; the 435's objects 7142-7153, which name the obstacle for every layout). Past one, the player is on the inner
 * ring. An attempt succeeds level + 1 times in a hundred and a pass gives 25 experience in its skill; the rock takes a
 * pickaxe, the tendrils an axe and the boil a tinderbox; the passage is free and the blockage never opens (OSRS wiki:
 * Abyss). The varbit's values 12 to 19 are the rock, tendrils, boil and eyes giving way, two steps each.
 *
 * The gap is as OSRS recording 1636 has it, tick by tick, and the rock as two videos of 2006 and 2007 have it. The tools are swung as their skills swing them. With no source,
 * and so left out: the player's movement at the eyes, what a player without the tool is told, and the lines the two
 * community servers word differently (plans/server/review/operator-rulings.md, RC-19 to RC-21).
 */
const LAYOUT = 625;

/**
 * Where each obstacle leads. 7151's is recorded (OSRS 1636).
 * UNVERIFIED (RC-26): the others are the inner ring's tile nearest the obstacle on the 435's map; a recording or a video
 * of each would settle them.
 */
const INNER_TILES: Record<string, Position> = {
    'rs:object/7142': new Position(3040, 4817, 0),
    'rs:object/7143': new Position(3031, 4820, 0),
    'rs:object/7144': new Position(3026, 4826, 0),
    'rs:object/7145': new Position(3024, 4834, 0),
    'rs:object/7146': new Position(3027, 4840, 0),
    'rs:object/7147': new Position(3032, 4844, 0),
    'rs:object/7148': new Position(3038, 4846, 0),
    'rs:object/7149': new Position(3047, 4844, 0),
    'rs:object/7150': new Position(3052, 4838, 0),
    'rs:object/7151': new Position(3052, 4831, 0),
    'rs:object/7152': new Position(3052, 4825, 0),
    'rs:object/7153': new Position(3047, 4820, 0),
};

/**
 * The tile outside each obstacle that a player steps to as it gives way: at the rock, both videos show the step, to the
 * middle of its side.
 * UNVERIFIED (RC-22): the tiles themselves are Lost City 377's, which has the step too; a video of each would settle them.
 */
const OUTER_TILES: Record<string, Position> = {
    'rs:object/7142': new Position(3042, 4810, 0),
    'rs:object/7143': new Position(3027, 4812, 0),
    'rs:object/7144': new Position(3017, 4822, 0),
    'rs:object/7145': new Position(3017, 4834, 0),
    'rs:object/7146': new Position(3020, 4843, 0),
    'rs:object/7147': new Position(3029, 4851, 0),
    'rs:object/7148': new Position(3039, 4855, 0),
    'rs:object/7149': new Position(3050, 4851, 0),
    'rs:object/7150': new Position(3060, 4840, 0),
    'rs:object/7151': new Position(3062, 4831, 0),
    'rs:object/7152': new Position(3059, 4822, 0),
    'rs:object/7153': new Position(3050, 4812, 0),
};

/** From an obstacle's second stage, when the player steps, to the line that they are past it. */
const AFTER_STEP = 2;

const PASS_EXPERIENCE = 25;
/** The creatures do a player no damage while they are getting past (OSRS wiki: Abyss): none attacks, and no missile lands. */
const UNHURT = { unhurt: true };
// UNVERIFIED (MT-64), heard in no recording and on no film: boil_burst by Lost City 377 alone.
/** The Abyss's own sound by Jagex's name for it (gamevals 2327); that it plays as the boil goes is what the name says. */
const BOIL_BURSTS = 'rs:sound/boil_burst';

interface Obstacle {
    skill: Skill;
    /** The attempt as it is seen and heard, or false when the player lacks the tool for it. */
    attempt?: (player: Player) => boolean;
    /** The layout values that show it giving way, in order. */
    opening: [number, number];
    /** The ticks between the line beside the obstacle, or where it would be, and the move; none at the eyes. */
    movesAfter?: number;
    opens?: string;
    /** What the player is told as they try, as they get past (beside it still, or once inside), and as they fail. */
    says: { tries?: string; pastOutside?: string; pastInside?: string; fails?: string };
}

// The eyes' two lines are on a film of 22 October 2006 (Zv7Wh3TIDOc, 1:09 and 1:15).
// UNVERIFIED (RC-19): the tendrils' and the boil's are the ones Lost City 377 and 2009scape both have, word for word, with no source given.
// Where a recording or a video can check the two (the gap, the rock, the eyes) they are right. A video of either from 2005-07 would settle them.
const SAYS = {
    tendrils: { tries: 'You attempt to chop your way through...', fails: '...but fail to cut through the tendrils.' },
    boil: { pastOutside: '...and manage to burn it down and get past.' },
    eyes: { tries: 'You use your thieving skills to misdirect the eyes...', pastInside: "...and sneak past while they're not looking." },
};

const OBSTACLES: Record<string, Obstacle> = {
    chop: {
        skill: Skill.WOODCUTTING,
        attempt: player => {
            const axe = bestAxe(player);
            if (axe) {
                player.playAnimation(axe.animationId);
                player.playSound(WOODCUTTING_SOUNDS.CHOP);
            }
            return axe !== null;
        },
        opening: [14, 15],
        movesAfter: 1,
        says: SAYS.tendrils,
    },
    'burn-down': {
        skill: Skill.FIREMAKING,
        attempt: player => {
            const tinderbox = player.inventory.has('rs:tinderbox');
            if (tinderbox) {
                player.playAnimation(animationIds.lightingFire);
                player.playSound(soundIds.lightingFire);
            }
            return tinderbox;
        },
        opening: [16, 17],
        movesAfter: 1,
        opens: BOIL_BURSTS,
        says: SAYS.boil,
    },
    distract: { skill: Skill.THIEVING, opening: [18, 19], says: SAYS.eyes },
};

/** Whether an attempt at this level gets past: level + 1 times in a hundred, so always from 99. */
export const succeeds = (level: number): boolean => randomBetween(1, 100) <= level + 1;

const tell = (player: Player, line: string | undefined): void => {
    if (line) {
        player.sendMessage(line);
    }
};

// UNVERIFIED (RC-22): an attempt here takes one tick, and the first stage of the obstacle giving way another. Only the
// gap's timing is recorded, and the rock's filmed; a video of the others would settle them.
// UNVERIFIED (RC-22b): the step to the middle of its side, the waits after it, and that the boil's line comes before the
// move are Lost City 377's. For the rock its step and those waits are as filmed; its order of line and move there is not.
const getPast = async (player: Player, obstacle: Obstacle, inner: Position, outer: Position): Promise<void> => {
    tell(player, obstacle.says.tries);
    await player.delayManager.applyDelay(1);
    if (!succeeds(player.skills.getLevel(obstacle.skill))) {
        player.stopAnimation();
        tell(player, obstacle.says.fails);
        return;
    }

    // The layout is the player's for the whole visit: it is shown giving way, then put back as it was
    const layout = getVarbitMorphIndex(LAYOUT, player.metadata.configs);
    if (obstacle.opens) {
        player.playSound(obstacle.opens);
    }
    const [first, second] = obstacle.opening;
    setVarbit(player, LAYOUT, first);
    await activeWorld.ticks(1);
    setVarbit(player, LAYOUT, second);
    player.stopAnimation();
    await Promise.all([walkOverTo(player, outer), activeWorld.ticks(AFTER_STEP)]);
    tell(player, obstacle.says.pastOutside);
    if (obstacle.movesAfter) {
        await activeWorld.ticks(obstacle.movesAfter);
    }
    setVarbit(player, LAYOUT, layout);
    player.teleport(inner);
    tell(player, obstacle.says.pastInside);
    player.skills.addExp(obstacle.skill, PASS_EXPERIENCE);
};

/** From the attempt to its failure: 6, 6, 6 and 7 seconds in the video of 2007. */
const MINES_FOR = 10;
/** Between the rock's two stages. */
const ROCK_STAGE = 2;
const ROCK_STAGES = [12, 13];

/**
 * The rock, as two videos have it: YouTube i6M9tXO5u9o of 19 June 2006 (the first two lines, one success) and 0W8hPDaWAso
 * of 22 December 2007 (four timed failures and their line, one success). The player mines until the rock gives way or does
 * not. It breaks up in two stages, two ticks apart; at the second they step to the middle of its side; two ticks later comes
 * the line, and a tick after it they are in the inner ring.
 *
 * UNVERIFIED (RC-22): the wait before the first stage. It is about 8 ticks in one video and 12 in the other; a failure's 10
 * is used. That the experience comes with the move, and the pickaxe's sound and rhythm, which are Mining's own. A recording
 * would settle them.
 */
const breakThrough = async (player: Player, inner: Position, outer: Position): Promise<void> => {
    const pickaxe = bestPickaxe(player);
    if (!pickaxe) {
        return;
    }
    player.sendMessage('You attempt to mine your way through...');
    for (let mined = 0; mined < MINES_FOR; mined++) {
        if (mined % pickaxe.ticksPerRoll === 0) {
            player.playAnimation(pickaxe.animation);
        }
        player.playSound(MINING_SOUNDS.SWING);
        await player.delayManager.applyDelay(1);
    }
    if (!succeeds(player.skills.getLevel(Skill.MINING))) {
        player.stopAnimation();
        player.sendMessage('...but fail to break-up the rock.');
        return;
    }

    // The layout is the player's for the whole visit: it is shown giving way, then put back as it was
    const layout = getVarbitMorphIndex(LAYOUT, player.metadata.configs);
    const [cracks, crumbles] = ROCK_STAGES;
    setVarbit(player, LAYOUT, cracks);
    await activeWorld.ticks(ROCK_STAGE);
    setVarbit(player, LAYOUT, crumbles);
    player.stopAnimation();
    await Promise.all([walkOverTo(player, outer), activeWorld.ticks(AFTER_STEP)]);
    player.sendMessage('...and manage to break through the rock.');
    await activeWorld.ticks(1);
    setVarbit(player, LAYOUT, layout);
    player.teleport(inner);
    player.skills.addExp(Skill.MINING, PASS_EXPERIENCE);
};

/** `viking_drop_to_knee` before the gap, `viking_drop_to_knee_and_backtoready` from there up again, and `human_crawling` out of it. */
const KNEELS = 1331;
const GETS_UP = 1332;
const CRAWLS = 844;
const SQUEEZES_THROUGH = 'rs:sound/abyssal_squeezethrough';

/**
 * The gap, as OSRS recording 1636 has it: the line, the kneel four ticks on, and four more later the player is through,
 * crawling, with the second line and the sound four times over; the experience a tick after that, and they can walk
 * four ticks later. The recording's camera swing over the gap is left out: it never shows the camera let go. A failure
 * is recorded of another player (t6892 to t6905, twice over): four ticks after the kneel they get up on the same side, and may try again at the next.
 * What they are told only they could see: nothing is said here.
 */
const squeezeThrough = async (player: Player, inner: Position): Promise<void> => {
    player.sendMessage('You attempt to squeeze through the narrow gap...');
    await player.delayManager.applyDelay(4);
    player.playAnimation(KNEELS);
    await player.delayManager.applyDelay(4);
    if (!succeeds(player.skills.getLevel(Skill.AGILITY))) {
        player.playAnimation(GETS_UP);
        return;
    }
    player.sendMessage('...and you manage to crawl through.');
    player.teleport(inner);
    player.playAnimation(CRAWLS);
    player.playSound(SQUEEZES_THROUGH, 4);
    await player.delayManager.applyDelay(1);
    player.skills.addExp(Skill.AGILITY, PASS_EXPERIENCE);
    await player.delayManager.applyDelay(4);
};

const tryObstacle: objectInteractionActionHandler = async ({ player, object, option }) => {
    const place = `rs:object/${object.objectId}`;
    const obstacle = OBSTACLES[option];
    if (!obstacle || (obstacle.attempt && !obstacle.attempt(player))) {
        return;
    }
    await onObstacle(player, () => getPast(player, obstacle, INNER_TILES[place], OUTER_TILES[place]), UNHURT);
};

const tryRock: objectInteractionActionHandler = ({ player, object }) => {
    const place = `rs:object/${object.objectId}`;
    return onObstacle(player, () => breakThrough(player, INNER_TILES[place], OUTER_TILES[place]), UNHURT);
};

const tryGap: objectInteractionActionHandler = ({ player, object }) =>
    onObstacle(player, () => squeezeThrough(player, INNER_TILES[`rs:object/${object.objectId}`]), UNHURT);

const goThrough: objectInteractionActionHandler = ({ player, object }) => player.teleport(INNER_TILES[`rs:object/${object.objectId}`]);

const PLACES = Object.keys(INNER_TILES);

export default {
    pluginId: 'rs:abyss_obstacles',
    hooks: [
        { type: 'object_interaction', objectIds: PLACES, options: Object.keys(OBSTACLES), walkTo: true, handler: tryObstacle },
        { type: 'object_interaction', objectIds: PLACES, options: 'mine', walkTo: true, handler: tryRock },
        { type: 'object_interaction', objectIds: PLACES, options: 'squeeze-through', walkTo: true, handler: tryGap },
        { type: 'object_interaction', objectIds: PLACES, options: 'go-through', walkTo: true, handler: goThrough },
    ],
};

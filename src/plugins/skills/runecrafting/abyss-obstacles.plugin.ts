import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { animationIds } from '@engine/world/config/animation-ids';
import { soundIds } from '@engine/world/config/sound-ids';
import { Position } from '@engine/world/position';
import { randomBetween } from '@engine/util/rng';
import { getVarbitMorphIndex, setVarbit } from '@engine/util/varbits';
import { onObstacle } from '@plugins/skills/agility/obstacles';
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
 * The gap is as OSRS recording 1636 has it, tick by tick. The tools are swung as their skills swing them. With no source,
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

const PASS_EXPERIENCE = 25;
/** The creatures do a player no damage while they are getting past (OSRS wiki: Abyss): none attacks, and no missile lands. */
const UNHURT = { unhurt: true };
/** The Abyss's own sound by Jagex's name for it (gamevals 2327); that it plays as the boil goes is what the name says. */
const BOIL_BURSTS = 'rs:sound/boil_burst';

interface Obstacle {
    skill: Skill;
    /** The attempt as it is seen and heard, or false when the player lacks the tool for it. */
    attempt?: (player: Player) => boolean;
    /** The layout values that show it giving way, in order. */
    opening: number[];
    opens?: string;
    /** What the player is told as they try, as they get past, and as they fail. */
    says: { tries?: string; past?: string; fails?: string };
}

// UNVERIFIED (RC-19): these lines are the ones Lost City 377 and 2009scape both have, word for word, with no source given.
// Where a recording can check the two (the gap) they are right. A video of the Abyss from 2005-07 would settle them.
const SAYS = {
    rock: {
        tries: 'You attempt to mine your way through...',
        past: '...and manage to break through the rock.',
        fails: '...but fail to break-up the rock.',
    },
    tendrils: { tries: 'You attempt to chop your way through...', fails: '...but fail to cut through the tendrils.' },
    boil: { past: '...and manage to burn it down and get past.' },
    eyes: { tries: 'You use your thieving skills to misdirect the eyes...', past: "...and sneak past while they're not looking." },
};

const OBSTACLES: Record<string, Obstacle> = {
    mine: {
        skill: Skill.MINING,
        attempt: player => {
            const pickaxe = bestPickaxe(player);
            if (pickaxe) {
                player.playAnimation(pickaxe.animation);
                player.playSound(MINING_SOUNDS.SWING);
            }
            return pickaxe !== null;
        },
        opening: [12, 13],
        says: SAYS.rock,
    },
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

// UNVERIFIED (RC-22): an attempt here takes one tick, and each step of the obstacle giving way another. Only the gap's
// timing is recorded; a video of the others would settle them.
const getPast = async (player: Player, obstacle: Obstacle, inner: Position): Promise<void> => {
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
    for (const step of obstacle.opening) {
        setVarbit(player, LAYOUT, step);
        await player.delayManager.applyDelay(1);
    }
    player.stopAnimation();
    setVarbit(player, LAYOUT, layout);
    player.teleport(inner);
    tell(player, obstacle.says.past);
    player.skills.addExp(obstacle.skill, PASS_EXPERIENCE);
};

/** `viking_drop_to_knee` before the gap, and `human_crawling` out of it. */
const KNEELS = 1331;
const CRAWLS = 844;
const SQUEEZES_THROUGH = 'rs:sound/abyssal_squeezethrough';

/**
 * The gap, as OSRS recording 1636 has it: the line, the kneel four ticks on, and four more later the player is through,
 * crawling, with the second line and the sound four times over; the experience a tick after that, and they can walk
 * four ticks later. The recording's camera swing over the gap is left out: it never shows the camera let go. A failure
 * is not recorded, so nothing is said and the player gets up.
 */
const squeezeThrough = async (player: Player, inner: Position): Promise<void> => {
    player.sendMessage('You attempt to squeeze through the narrow gap...');
    await player.delayManager.applyDelay(4);
    player.playAnimation(KNEELS);
    await player.delayManager.applyDelay(4);
    if (!succeeds(player.skills.getLevel(Skill.AGILITY))) {
        player.stopAnimation();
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
    const inner = INNER_TILES[`rs:object/${object.objectId}`];
    const obstacle = OBSTACLES[option];
    if (!obstacle || (obstacle.attempt && !obstacle.attempt(player))) {
        return;
    }
    await onObstacle(player, () => getPast(player, obstacle, inner), UNHURT);
};

const tryGap: objectInteractionActionHandler = ({ player, object }) =>
    onObstacle(player, () => squeezeThrough(player, INNER_TILES[`rs:object/${object.objectId}`]), UNHURT);

const goThrough: objectInteractionActionHandler = ({ player, object }) => player.teleport(INNER_TILES[`rs:object/${object.objectId}`]);

const PLACES = Object.keys(INNER_TILES);

export default {
    pluginId: 'rs:abyss_obstacles',
    hooks: [
        { type: 'object_interaction', objectIds: PLACES, options: Object.keys(OBSTACLES), walkTo: true, handler: tryObstacle },
        { type: 'object_interaction', objectIds: PLACES, options: 'squeeze-through', walkTo: true, handler: tryGap },
        { type: 'object_interaction', objectIds: PLACES, options: 'go-through', walkTo: true, handler: goThrough },
    ],
};

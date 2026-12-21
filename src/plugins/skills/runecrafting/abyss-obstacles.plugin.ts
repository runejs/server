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
 * NEEDS-SOURCE (plans/server/review/operator-rulings.md): every line of text (an attempt, a pass, a failure, a tool
 * missing), so nothing is said; the animations for the eyes and the gap, so there is none; and how long an attempt
 * takes, where each step here is given a single tick. The tools are swung as their skills swing them.
 */
const LAYOUT = 625;

/** The inner ring's tile nearest each obstacle on the 435's map: which tile the game itself uses is not known. */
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
    'rs:object/7151': new Position(3054, 4831, 0),
    'rs:object/7152': new Position(3052, 4825, 0),
    'rs:object/7153': new Position(3047, 4820, 0),
};

const PASS_EXPERIENCE = 25;
/** The Abyss's own sounds by Jagex's names for them (gamevals 2327): `boil_burst` and `abyssal_squeezethrough`. */
const BOIL_BURSTS = 'rs:sound/boil_burst';
const SQUEEZES_THROUGH = 'rs:sound/abyssal_squeezethrough';

interface Obstacle {
    skill: Skill;
    /** The attempt as it is seen and heard, or false when the player lacks the tool for it. */
    attempt?: (player: Player) => boolean;
    /** The layout values that show it giving way, in order. */
    opening: number[];
    opens?: string;
}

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
    },
    distract: { skill: Skill.THIEVING, opening: [18, 19] },
    'squeeze-through': { skill: Skill.AGILITY, opening: [], opens: SQUEEZES_THROUGH },
};

/** Whether an attempt at this level gets past: level + 1 times in a hundred, so always from 99. */
export const succeeds = (level: number): boolean => randomBetween(1, 100) <= level + 1;

const getPast = async (player: Player, obstacle: Obstacle, inner: Position): Promise<void> => {
    await player.delayManager.applyDelay(1);
    if (!succeeds(player.skills.getLevel(obstacle.skill))) {
        player.stopAnimation();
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
    player.skills.addExp(obstacle.skill, PASS_EXPERIENCE);
};

const tryObstacle: objectInteractionActionHandler = async ({ player, object, option }) => {
    const inner = INNER_TILES[`rs:object/${object.objectId}`];
    const obstacle = OBSTACLES[option];
    if (!obstacle || (obstacle.attempt && !obstacle.attempt(player))) {
        return;
    }
    // Nothing hurts a player while they are getting past (OSRS wiki: Abyss), so nothing may attack them until it is over
    await onObstacle(player, () => getPast(player, obstacle, inner));
};

const goThrough: objectInteractionActionHandler = ({ player, object }) => player.teleport(INNER_TILES[`rs:object/${object.objectId}`]);

const PLACES = Object.keys(INNER_TILES);

export default {
    pluginId: 'rs:abyss_obstacles',
    hooks: [
        { type: 'object_interaction', objectIds: PLACES, options: Object.keys(OBSTACLES), walkTo: true, handler: tryObstacle },
        { type: 'object_interaction', objectIds: PLACES, options: 'go-through', walkTo: true, handler: goThrough },
    ],
};

import { randomBetween } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { type Area, areaContains } from '@engine/world/map/area';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { isDying } from '@plugins/combat/core/combat-state';
import { ARROW, CYCLES_PER_TICK, fireProjectile, flightDistance } from '@plugins/combat/core/projectiles';
import { BIRD } from '@plugins/minigames/chompy-hunt/hunt';
import { byItself } from '@plugins/npcs/by-itself';
import { foesNear, ownerOf } from '@plugins/quests/own-foe';
import { Stage, goesFrom, stageOf } from './stages';

/** Rantz, who goes for whatever bird the player has brought down, and never hits one: rantz.rs2's ai_timer and its two queues. */
const HIS_SQUARE: Area = { x: 2624, y: 2944, w: 64, h: 64, level: 0 };
const LOOKS_OVER = new Position(2635, 2966, 0);
const SEES = 12;
/** UNVERIFIED (MT-90): of the ticks he stands idle, one in twenty. Lost City's. */
const LOOKS_UP_ONE_IN = 20;

const Seq = { SHOOTS: 1025 };
const Shot = { launch: 243, travel: 242, height: 50 };
/** npc_queue(11, 0, 2). */
const TAKES_AIM = 3;

/** The bird he had a go at last: he does not shoot at it again. */
const lastShotAt = new WeakMap<Npc, Npc>();
const wantsHisShot = (player: Player): boolean => {
    const stage = stageOf(player);
    return stage >= Stage.birdHasEaten && stage < Stage.hasBow && player.inWorld && areaContains(HIS_SQUARE, player.position);
};

const says = (player: Player, rantz: Npc, line: string): void => {
    player.sendMessage(`Rantz: ${line}`);
    rantz.say(line);
};

const looksUp = async (rantz: Npc): Promise<void> => {
    if (randomBetween(1, LOOKS_UP_ONE_IN) !== 1) {
        return;
    }
    const bird = foesNear(rantz.instance, LOOKS_OVER, SEES, [BIRD]).find(
        each => lastShotAt.get(rantz) !== each && hasLineOfSight(rantz.position, each.position, 2, 1, rantz.instance),
    );
    const player = bird && ownerOf(bird);
    if (!bird || !player || !wantsHisShot(player)) {
        return;
    }
    lastShotAt.set(rantz, bird);
    says(player, rantz, `Hey, dere's da chompy, I's gonna shoot it.`);
    rantz.haltRandomMovement();
    rantz.walkingQueue.clear();
    rantz.face(bird.position, false);
    try {
        await schedule(TAKES_AIM);
        if (!bird.exists || isDying(bird)) {
            return;
        }
        rantz.playAnimation(Seq.SHOOTS);
        rantz.playGraphics({ id: Shot.launch, height: Shot.height, delay: 0 });
        const cycles = fireProjectile(rantz, bird, Shot.travel, flightDistance(rantz, bird), ARROW);
        await schedule(Math.floor(cycles / CYCLES_PER_TICK) + 2);
        if (player.inWorld && bird.exists) {
            goesFrom(player, [Stage.birdHasEaten], Stage.rantzHasMissed);
            player.sendMessage('Rantz keeps missing the chompy bird...');
            says(player, rantz, `Grrr...de'ese arrows are rubbish.`);
        }
    } finally {
        rantz.resumeWandering();
    }
};
export const looksForBirds = byItself([1, 1], looksUp);

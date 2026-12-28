import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { GOALS_TO_WIN, gameOf, holdsBall, isOnPitch, setBall } from './pitch';
import { throwBall } from './throw';

/**
 * A shot at the gnomes' goal: the camera goes behind it, the ball flies, and a goal has the two cheerleaders shout. The words, the
 * camera's two places and their times are on film (6 June 2006, YouTube 1ITDFFB7aiI at 2:38 and 7:33) and recorded (a miss: OSRS
 * 3275, t10457 to t10461); the odds and the XP Lost City 377's gnomeball_shoot.rs2, tried a hundred times there at Ranged 1 and 95.
 */
// UNVERIFIED (MT-55): the XP. The OSRS wiki gives Agility and Ranged alike, 4 to 7 a goal and 25 more for winning, Lost City
// Ranged alone for a goal, 4 to 7, and 30 in both for the fifth: the wiki's skills and those numbers are used. And that `score`
// (1575) is heard with a goal: its name is Jagex's, no goal is recorded. A film of the skills before and after would settle the first.
const THROWS = 783;
const FLIGHT = { startHeight: 40, endHeight: 2, delay: 41, slope: 15, length: 0 };
const THROW_SOUND = 'rs:sound/throw';
const SCORE_SOUND = 'rs:sound/score';
const CYCLES_A_TICK = 30;
const [GOES, HIGH] = [
    { height: 300, speed: { base: 100, scale: 100 } },
    { height: 250, speed: { base: 100, scale: 100 } },
];
const GLIDE = { base: 10, scale: 20 };
/** Where the camera stands, from the goal, and looks for a shot and for the cheerleaders. */
const BEHIND_THE_GOAL = 3;
const TO_THE_CHEERLEADERS = { stands: [-5, 2], looks: [-7, 5] };
const CHEERLEADER = 'rs:cheerleader';
const WINNING_XP = 30;

const landsIn = (player: Player, goal: Position): Position => {
    const distance = Math.max(Math.abs(goal.x - player.position.x), Math.abs(goal.y - player.position.y));
    if (statRandom(player.skills.getLevel(Skill.RANGED), 25, 300 - 5 * distance)) {
        return goal;
    }
    const wide = (): number => (randomBetween(0, 1) ? 1 : -1) * randomBetween(1, 2);
    return new Position(goal.x + wide(), goal.y + wide(), goal.level);
};

/**
 * "Gnomeball GOAL!", of 14 October 2004 as the game is; 3 by its notes, which are those of Lost City 377's "gnomeball goal".
 *
 * UNVERIFIED (MT-91): the number, by the notes alone, and that `score` is heard with it. Nobody recorded a goal.
 */
const GOAL_JINGLE = 'rs:jingle_3';

const scores = (player: Player, goal: Position): void => {
    const game = gameOf(player);
    const score = (game.score ?? 0) + 1;
    const wins = score === GOALS_TO_WIN;
    player.sendMessage('... and score!');
    if (wins) {
        player.sendMessage('You win!');
        game.owed = true;
    }
    const experience = wins ? WINNING_XP : score + 3;
    player.skills.addExp(Skill.RANGED, experience);
    player.skills.addExp(Skill.AGILITY, experience);
    game.score = wins ? 0 : score;
    showScore(player);
    player.playSound(SCORE_SOUND);
    player.music.jingle(GOAL_JINGLE);
    const { stands, looks } = TO_THE_CHEERLEADERS;
    player.camera.moveTo({ x: goal.x + stands[0], y: goal.y + stands[1], height: GOES.height }, GLIDE);
    player.camera.lookAt({ x: goal.x + looks[0], y: goal.y + looks[1], height: HIGH.height }, GLIDE);
    for (const cheerleader of activeWorld.findNpcsByKey(CHEERLEADER, player.instance.instanceId)) {
        cheerleader.say(wins ? `${player.displayName} Wins` : 'GOAL');
    }
};

/** The score panel reads the score from the client's setting 143 by itself. */
const SCORE_VARP = 143;
export const showScore = (player: Player): void => player.outgoingPackets.updateClientConfig(SCORE_VARP, gameOf(player).score ?? 0);

export const shoot = async ({ player, position: goal }: ObjectInteractionAction): Promise<void> => {
    if (!isOnPitch(player.position)) {
        player.sendMessage('You may only score while on the pitch.');
        return;
    }
    if (!holdsBall(player)) {
        player.sendMessage('You need a ball in your hand to throw.');
        return;
    }
    if (player.position.x >= goal.x) {
        player.sendMessage('You must be in front of the goal.');
        return;
    }
    player.sendMessage('You throw the ball at the goal...');
    player.camera.moveTo({ x: goal.x + BEHIND_THE_GOAL, y: goal.y, height: GOES.height }, GOES.speed);
    player.camera.lookAt({ x: player.position.x, y: player.position.y, height: HIGH.height }, HIGH.speed);
    try {
        await player.delayManager.scriptDelay(0);
        player.face(goal);
        player.playAnimation(THROWS);
        activeWorld.playLocationSound(player.position, player.instance.instanceId, THROW_SOUND, 1, 10, 5, 10);
        const at = landsIn(player, goal);
        const lands = throwBall(player, at, FLIGHT);
        setBall(player, false);
        await player.delayManager.scriptDelay(Math.floor(lands / CYCLES_A_TICK));
        if (at.equals(goal)) {
            scores(player, goal);
        } else {
            player.sendMessage('... and miss.');
        }
        await player.delayManager.scriptDelay(3);
    } finally {
        player.camera.reset();
    }
};

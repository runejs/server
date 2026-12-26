import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { npcDyingActionHandler } from '@engine/action/pipe/npc-dying.action';
import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import { SPELL, fireProjectile, flightDistance } from '@plugins/combat/core/projectiles';
import { turnOn } from '@plugins/combat/core/turn-on';
import { update as updateGolem } from '@plugins/quests/the-golem/stages';
import { choosesSkill } from './reward';
import { type Room, onFloor, roomOf } from './room';
import { AGRITH_NAAR, CIRCLE, COMES_OR_GOES } from './scenes';
import { songOfTheStorm } from './song';
import { DARKLIGHT, GolemsClay, Stage, setStage, stageOf } from './stages';

/**
 * Agrith-Naar: rune-js-combat's page plans/server/review/quest-shadow-of-the-storm-fights.md, tick by tick from 572 (t1363 to 1424) and
 * 3333 (t2458 to 2495). His blow and his Fire Blast are in his config; what is here is how he comes, how he pulls whoever keeps away from
 * him to his side, and his end.
 *
 * UNVERIFIED (CQ-110 h): 14 as the most his Fire Blast does, one greatest hit for all he does in Old School's table of 2021, where his blows by
 * the formula do 10 at most; all six recorded blasts splashed. And that he has all his hitpoints again, with nothing said, when another weapon
 * than Silverlight strikes the last blow: tip.it (12 October 2006) says only that it must be Silverlight. A film of his fight would settle both.
 *
 * UNVERIFIED (CQ-110 n): that he minds no protection prayer. One edit in the RuneScape wiki, of 1 February 2007, has him use "the attack that
 * you don't protect from"; nobody else says so, and neither recording has a prayer on in the fight (not built: coordinator, 26 December 2026).
 * A film of the fight with one on would settle it.
 */
const COMES = 4623;

export const risesInRoom = async (room: Room): Promise<Npc> => {
    const demon = await activeWorld.spawnNpc(AGRITH_NAAR, onFloor(CIRCLE.at), 'NORTHWEST', 0, room.arena.instance, { respawn: false });
    demon.playAnimation(COMES);
    demon.playGraphics({ id: COMES_OR_GOES, height: 0, delay: 0 });
    room.demon = demon;
    return demon;
};

export const fightsDemon = (room: Room): void => {
    const { demon, player } = room;
    if (!demon?.exists) {
        return;
    }
    for (const [, npc] of room.everybody) {
        npc.face(demon, false);
    }
    room.strollAgain();
    turnOn(demon, player);
};

const PULL = {
    animation: 69,
    graphic: 143,
    sound: 'rs:sound/telegrab_cast_and_fire',
    soundAtPlayer: { sound: 'rs:sound/telegrab_hit', delay: 3 },
    heard: 10,
    arrives: 3,
    arrivesWith: { graphic: 409, sound: 'rs:sound/golem_teleport' },
    /** Until his next turn, two later than usual. */
    speed: 6,
} as const;
/** From his south-western tile: the player is put under him, and he steps off them (572 t1388 to 1390). */
const PULLED_TO = { x: 0, y: 1 };

const gap = (from: number, size: number, to: number): number => Math.max(from - to, to - (from + size - 1), 0);
const isBeside = (demon: Npc, { position }: Actor): boolean =>
    Math.max(gap(demon.position.x, demon.size, position.x), gap(demon.position.y, demon.size, position.y)) <= 1;

const pulls = async (demon: Npc, player: Player): Promise<void> => {
    const sounds = (at: Position, sound: string, delay = 0): void =>
        activeWorld.playLocationSound(at, demon.instance.instanceId, sound, 1, PULL.heard, PULL.heard, delay);
    demon.face(player);
    demon.playAnimation(PULL.animation);
    fireProjectile(demon, player, PULL.graphic, flightDistance(demon, player), SPELL);
    sounds(demon.position, PULL.sound);
    sounds(player.position, PULL.soundAtPlayer.sound, PULL.soundAtPlayer.delay);
    await activeWorld.ticks(PULL.arrives);
    if (!demon.exists || isDying(demon) || isDying(player) || player.instance !== demon.instance) {
        return;
    }
    const { x, y, level } = demon.position;
    player.walkingQueue.clear();
    // Within the room: his doing, and no way out of it
    player.teleport(new Position(x + PULLED_TO.x, y + PULLED_TO.y, level), false, true);
    player.playGraphics({ id: PULL.arrivesWith.graphic, height: 0, delay: 0 });
    // From where he stands (572 t1388)
    sounds(demon.position, PULL.arrivesWith.sound);
};

/**
 * UNVERIFIED (CQ-110 h): that he pulls each time one is out of his reach as his turn comes. Seen once, at his first turn; tip.it (22 September
 * 2006) says it in general: "if you try to get away from him he will teleport you back next to him".
 */
export const demonsTurn: npcAttackActionHandler = ({ npc, target, replace }) => {
    if (isPlayer(target) && !isBeside(npc, target)) {
        replace(() => pulls(npc, target), { speed: PULL.speed });
    }
};

const MAIN_HAND = equipmentIndex('main_hand');

/** In the tick of the last blow, which only Silverlight can strike (his config's death_requires). */
export const demonDies: npcDyingActionHandler = ({ npc, killer }) => {
    if (!killer || !isPlayer(killer) || roomOf(killer)?.demon !== npc || stageOf(killer) !== Stage.demonHere) {
        return;
    }
    killer.equipment.set(MAIN_HAND, { itemId: gameId(DARKLIGHT), amount: 1 });
    setStage(killer, Stage.demonDead);
    updateGolem(killer, { clay: GolemsClay.inRuins });
    songOfTheStorm(killer);
    // On the player's own queue, behind a blow he struck in the turn he falls in: that lands in the player's, and would shut the box
    killer.tickQueue.requestTicks({ ticks: 0 }).then(
        () => choosesSkill(killer),
        () => undefined,
    );
};

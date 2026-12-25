import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import { findItem } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import { isNpc } from '@engine/world/actor/util';
import { hasLineOfSight, standable } from '@engine/world/map/line-of-sight';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { onFightStart } from '@plugins/combat/core/combat-loop';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';

/**
 * Melzar the Mad, as Lost City 377's melzar_the_mad.rs2 has him beside a player: one tick in five he shouts one of his lines,
 * whether he strikes on it or not; and 20 turns in 128 he conjures a cabbage onto the ground somewhere near him, with a puff of smoke,
 * and does nothing else for five ticks. His other turns (his kick, Weaken, Curse and Fire Strike) are his combat config's.
 *
 * UNVERIFIED (SQ-4): one tick in five. The client shows an NPC's words for 100 cycles, so he has some over him half the time; on a video
 * of 28 February 2007 (tmPf68hogzw) he has in 21 of 29 stills two seconds apart, which one tick in three or four would fit better. A
 * second film of the fight, or that one at ten stills a second, would settle it.
 *
 * UNVERIFIED (MR-97): that he sets upon a player of any level, and not only one of no more than twice his 43, is Lost City 377's alone. A film or
 * a recording of a strong player at his door would settle it.
 */

const MELZAR = 'rs:melzar_the_mad';

// melzar_the_mad_say_random_message: random(20), its first four a line each
const LINES = [
    'Feel the wrath of my feet!',
    'Let me drink my tea in peace!',
    'By the power of custard!',
    'Leave me alone, I need to feed my pet rock!',
];
const LINE_ROLL = 20;

// Of random(128) beside the player, 60 to 80 is the cabbage
const CABBAGE_SHARE = 20;
const ATTACK_ROLL = 128;

// npc_cabbage_attack: Entangle's cast and its graphic over him, the cabbage on a tile 1 to 7 away that he can see
// (the script is unsure whether line of sight or of walk), lying for half a drop's time, smoke where it lands
const CAST_ENTANGLE = 710;
const ENTANGLE_CASTING = 177;
const CAST_HEIGHT = 92;
const SMOKEPUFF = 86;
const SMOKE_HEIGHT = 124;
const CABBAGE_TICKS = 100;
const CABBAGE_DELAY_TICKS = 5;
const NEAREST = 1;
const FARTHEST = 7;

/**
 * The tiles a cabbage may land on: 1 to 7 tiles from him, that can be stood on and that he can see.
 */
const cabbageTiles = (npc: Npc): Position[] => {
    const tiles: Position[] = [];
    const { x, y, level } = npc.position;
    for (let dx = -FARTHEST; dx <= FARTHEST; dx++) {
        for (let dy = -FARTHEST; dy <= FARTHEST; dy++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) < NEAREST) continue;
            const at = new Position(x + dx, y + dy, level);
            if (standable(at, npc.instance) && hasLineOfSight(npc.position, at, npc.size, 1, npc.instance)) {
                tiles.push(at);
            }
        }
    }
    return tiles;
};

const conjureCabbage = (npc: Npc): void => {
    npc.playAnimation(CAST_ENTANGLE);
    npc.playGraphics({ id: ENTANGLE_CASTING, height: CAST_HEIGHT });
    const tiles = cabbageTiles(npc);
    const cabbage = findItem('rs:cabbage');
    if (tiles.length === 0 || !cabbage) {
        return;
    }
    const at = tiles[Math.floor(random() * tiles.length)];
    npc.instance.spawnWorldItem({ itemId: cabbage.gameId, amount: 1 }, at, { expires: CABBAGE_TICKS });
    npc.instance.playGraphic(at, SMOKEPUFF, SMOKE_HEIGHT);
};

const raving = new WeakSet<Npc>();

/** Shouts, rolled every tick for as long as he has somebody to fight. */
const rave = async (melzar: Npc): Promise<void> => {
    if (raving.has(melzar)) {
        return;
    }
    raving.add(melzar);
    while (melzar.exists && !isDying(melzar) && combatStateOf(melzar).target) {
        const line = Math.floor(random() * LINE_ROLL);
        if (line < LINES.length) {
            melzar.say(LINES[line]);
        }
        await schedule(1);
    }
    raving.delete(melzar);
};

onFightStart('melzar', attacker => {
    if (isNpc(attacker) && attacker.key === MELZAR) {
        void rave(attacker);
    }
});

const melzarTurn: npcAttackActionHandler = ({ npc, replace }) => {
    if (Math.floor(random() * ATTACK_ROLL) < CABBAGE_SHARE) {
        replace(() => conjureCabbage(npc), { speed: CABBAGE_DELAY_TICKS });
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:melzar',
    hooks: [{ type: 'npc_attack', npcs: MELZAR, handler: melzarTurn }],
};

export default plugin;

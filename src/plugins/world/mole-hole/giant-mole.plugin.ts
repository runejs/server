import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random, randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { combatStateOf, hitpointsOf, isDying, maxHitpointsOf } from '@plugins/combat/core/combat-state';
import { putOut } from '@plugins/items/light-sources';
import { lightChanged } from '@plugins/world/darkness/darkness';

/**
 * The Giant Mole digs: "At half health, the Giant Mole starts digging around the cavern to escape" (the RuneScape wiki, May
 * 2007). She goes down where she is (3314, with the hole 572 and dust 571), comes up somewhere else in the Mole Hole (3315,
 * 573), and leaves whoever fought her to find her again. OSRS has kept her from it at ten hitpoints or fewer only since 18
 * February 2016 (the OSRS wiki), so here she may dig at any.
 *
 * UNVERIFIED (NS-64): the chance, the twelve places, the timing and which graphic shows when are 2009scape's; the sequences,
 * graphics and sounds are hers by Jagex's names. A 2006-07 video of a fight would settle them.
 *
 * As she goes down she may throw mud: over the screen of whoever is near, and it puts out their bare flames ("be aware that the mole can
 * put out your light": Jagex's Knowledge Base, article 2749). On film (_mZcjlupZI4, 12 September 2006, 1:55 and 2:56) the mud on the
 * screen (226) is gone after two ticks, and each candle goes out with a line of its own.
 *
 * UNVERIFIED (CW-86): how often, how near and the clods' flight are 2009scape's; the same film would settle them.
 */
const MOLE = 'rs:giant_mole';
const DIG_CHANCE = 0.24;
/** Where she may come up, by her south-west tile; the eighth is a tile west of 2009scape's, where she would stand in rock. */
export const PLACES = [
    [1760, 5183],
    [1736, 5223],
    [1777, 5235],
    [1739, 5150],
    [1769, 5148],
    [1750, 5195],
    [1778, 5207],
    [1771, 5199],
    [1774, 5173],
    [1760, 5162],
    [1753, 5151],
    [1739, 5152],
].map(([x, y]) => new Position(x, y));
/** She comes up out of sight of where she went down. */
const OUT_OF_SIGHT = 15;

const DIG_DOWN = { animation: 3314, graphic: 572, sound: 1641 };
const DIG_UP = { animation: 3315, graphic: 573, sound: 1644 };
const DUST = 571;
const MUD_AT = 1;
const MOVES_AT = 3;
const UP_AT = 4;
const HEARD_WITHIN = 10;
const MUD_CHANCE = 0.5;
const MUD_WITHIN = 3;
const MUD_ON_SCREEN = 226;
const MUD_TICKS = 2;
const CLOD = 570;
const CLOD_FLIGHT = { startHeight: 0, endHeight: 5, delay: 45, duration: 70, slope: 5, offset: 11 };
/** How far a clod flies, each way, and the most of them. */
const CLOD_REACH = 4;
const MOST_CLODS = 3;
const VIEW_SIDE = 31;

/** Moles under way: neither fighting nor to be attacked. */
const digging = new WeakSet<Npc>();

const distance = (a: Position, b: Position): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/** The tile so far from the middle one of her three by three. */
const besideMiddle = (npc: Npc, dx: number, dy: number): Position =>
    new Position(npc.position.x + 1 + dx, npc.position.y + 1 + dy, npc.position.level);

const show = (npc: Npc, { animation, graphic, sound }: typeof DIG_DOWN, hole: Position): void => {
    npc.playAnimation(animation);
    for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
            npc.instance.playGraphic(new Position(hole.x + dx, hole.y + dy, hole.level), dx === 0 && dy === 0 ? graphic : DUST);
        }
    }
    activeWorld.playLocationSound(hole, npc.instance.instanceId, sound, 1, HEARD_WITHIN, HEARD_WITHIN);
};

const muddy = async (player: Player): Promise<void> => {
    for (const { called } of putOut(player, ({ open }) => open)) {
        player.sendMessage(`Your ${called} seems to have been extinguished by the mud.`);
    }
    lightChanged(player);
    player.interfaceState.coverScreen(MUD_ON_SCREEN);
    await schedule(MUD_TICKS);
    player.interfaceState.uncoverScreen();
};

const throwMud = (npc: Npc, hole: Position): void => {
    const { instanceId } = npc.instance;
    for (const player of activeWorld.findNearbyPlayers(besideMiddle(npc, 0, 0), MUD_WITHIN * 2 + 1, instanceId)) {
        void muddy(player);
    }
    const viewers = activeWorld.findNearbyPlayers(hole, VIEW_SIDE, instanceId);
    const { startHeight, endHeight, delay, duration, slope, offset } = CLOD_FLIGHT;
    for (let clods = randomBetween(1, MOST_CLODS); clods > 0; clods--) {
        const [dx, dy] = [randomBetween(-CLOD_REACH, CLOD_REACH), randomBetween(-CLOD_REACH, CLOD_REACH)];
        for (const viewer of viewers) {
            viewer.outgoingPackets.sendProjectile(hole, dx, dy, CLOD, startHeight, endHeight, duration, 0, delay, slope, offset);
        }
    }
};

/** Ends her fight and that of everyone fighting her. */
const breakOff = (npc: Npc): void => {
    npc.interaction.cancel();
    for (const player of activeWorld.findNearbyPlayers(npc.position, OUT_OF_SIGHT * 2 + 1, npc.instance.instanceId)) {
        if (combatStateOf(player).target === npc) {
            player.interaction.cancel();
        }
    }
};

const dig = async (npc: Npc): Promise<void> => {
    digging.add(npc);
    try {
        breakOff(npc);
        npc.freeze(UP_AT + 1);
        const [dx, dy] = [
            [0, 1],
            [1, 0],
            [0, -1],
            [-1, 0],
        ][randomBetween(0, 3)];
        npc.face(besideMiddle(npc, dx * 4, dy * 4), false);
        const hole = besideMiddle(npc, dx, dy);
        show(npc, DIG_DOWN, hole);
        await schedule(MUD_AT);
        if (npc.exists && random() < MUD_CHANCE) {
            throwMud(npc, hole);
        }
        await schedule(MOVES_AT - MUD_AT);
        if (!npc.exists || isDying(npc)) return;
        const away = PLACES.filter(place => distance(place, npc.position) > OUT_OF_SIGHT);
        npc.teleport(away[randomBetween(0, away.length - 1)].copy());
        await schedule(UP_AT - MOVES_AT);
        if (!npc.exists || isDying(npc)) return;
        show(npc, DIG_UP, besideMiddle(npc, 0, 0));
    } finally {
        digging.delete(npc);
    }
};

const struck: combatHitActionHandler = ({ source, target }) => {
    const npc = target as Npc;
    if (!source || !isPlayer(source) || digging.has(npc) || isDying(npc)) {
        return;
    }
    const left = hitpointsOf(npc);
    if (left > 0 && left < maxHitpointsOf(npc) / 2 && random() < DIG_CHANCE) {
        void dig(npc);
    }
};

/** A blow already in the air may have her turn on someone as she digs: she does nothing about it. */
const turn: npcAttackActionHandler = ({ npc, replace }) => {
    if (digging.has(npc)) {
        replace(async () => undefined);
    }
};

setAttackRule('giant-mole-digging', (_player, target: Actor) => (isNpc(target) && digging.has(target) ? '' : undefined));

const plugin: ContentPlugin = {
    pluginId: 'rs:giant_mole',
    hooks: [
        { type: 'combat_hit', targets: 'npc', npcs: MOLE, priority: -10, handler: struck },
        { type: 'npc_attack', npcs: MOLE, handler: turn },
    ],
};

export default plugin;

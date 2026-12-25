import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { hasLineOfWalk } from '@engine/world/map/line-of-sight';
import type { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import { isDrained } from '@plugins/combat/core/effects';
import { setNpcAttackRule } from '@plugins/combat/core/npc-attacks';
import { playFightSound } from '@plugins/combat/core/sounds';
import { freeTileAround } from '@plugins/combat/core/squares';
import { turnOn } from '@plugins/combat/core/turn-on';

/**
 * The Necromancer Tower south of Ardougne: the Necromancers and Invrigar call up a zombie of level 13 now and then ("occasionally", tip.it,
 * 12 October 2006), and Invrigar lays Confuse, Weaken and Vulnerability on in that order (Lost City 377's necromancer_tower.rs2). What
 * else they do on a turn is their combat config's.
 *
 * UNVERIFIED (CB-73): that they call one on twelve turns in a hundred, that it stays for 200 ticks, and the order of the curses are Lost
 * City's, by its own word a rough estimate. A film of the tower would settle them.
 */
const INVRIGAR = 'rs:invrigar_the_necromancer';
const CALLERS = ['rs:necromancer', INVRIGAR];
const ZOMBIE = 'rs:summoned_zombie';
const CALLS = 0.12;
const CAST_CURSE = 718;
const CURSE_CASTING = 108;
const SUMMON_SOUND = 189;
const COMES_UP = 111;
const GRAPHIC_HEIGHT = 92;
const WITHIN = 3;
const STAYS_TICKS = 200;
const TRIES = 10;

const placeFor = (necromancer: Npc): Position | null => {
    for (let i = 0; i < TRIES; i++) {
        const tile = freeTileAround(necromancer, necromancer.position, 1, WITHIN);
        if (tile && hasLineOfWalk(necromancer.position, tile, necromancer.instance)) {
            return tile;
        }
    }
    return null;
};

const callUp = async (necromancer: Npc, player: Player, tile: Position): Promise<void> => {
    await activeWorld.ticks(1);
    necromancer.instance.playGraphic(tile, COMES_UP, GRAPHIC_HEIGHT);
    await activeWorld.ticks(1);
    const zombie = await activeWorld.spawnNpc(ZOMBIE, tile, 'SOUTH', WITHIN, necromancer.instance, { respawn: false });
    turnOn(zombie, player);
    await activeWorld.ticks(STAYS_TICKS);
    if (zombie.exists && !isDying(zombie)) {
        zombie.despawn();
    }
};

const callsUpTheDead: npcAttackActionHandler = ({ npc, target, replace }) => {
    if (!isPlayer(target) || random() >= CALLS) {
        return;
    }
    const tile = placeFor(npc);
    if (!tile) {
        return;
    }
    replace(() => {
        npc.playAnimation(CAST_CURSE);
        npc.playGraphics({ id: CURSE_CASTING, height: GRAPHIC_HEIGHT });
        playFightSound([target], SUMMON_SOUND);
        void callUp(npc, target, tile);
    });
};

setNpcAttackRule('invrigar', (npc, target, { spell }) => {
    if (npc.key !== INVRIGAR || spell === undefined || spell === 'rs:confuse') {
        return true;
    }
    return isDrained(target, 'attack') && (spell === 'rs:weaken' || isDrained(target, 'strength'));
});

export default {
    pluginId: 'rs:necromancer_tower',
    hooks: [{ type: 'npc_attack', npcs: CALLERS, handler: callsUpTheDead }],
} satisfies ContentPlugin;

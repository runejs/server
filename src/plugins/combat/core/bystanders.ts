import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import { isStruckBeside } from './npc-rules';
import { isPlayerStruckBeside } from './pvp-terms';
import type { FightMeans } from './strategy';

/**
 * Whom else an attack that spreads (a burst, a sweep, a bouncing axe) may strike: every player and NPC in a square of so many tiles a
 * side whom the attacker might have attacked instead. How near each must be, and whether the place lets many fight, is the attack's to
 * say. Of players: Jagex's manual on the Fight Pit (article 1990) has one "hit the team with a multicombat attack", and one barrage
 * freezing a whole crowd there is on film (video SofE4ylLApU, 24 March 2007, at 4:11).
 */
export const bystanders = (attacker: Player, target: Actor, around: Position, side: number, means: FightMeans): Actor[] => {
    const { instanceId } = attacker.instance;
    const players = activeWorld
        .findNearbyPlayers(around, side, instanceId)
        .filter(
            player =>
                player !== attacker &&
                player !== target &&
                player.position.level === around.level &&
                isPlayerStruckBeside(attacker, player, means),
        );
    const npcs = activeWorld
        .findNearbyNpcs(around, side, instanceId)
        .filter(npc => npc !== target && isStruckBeside(attacker, npc, means === 'magic' ? 'magic' : 'other'));
    return [...players, ...npcs];
};

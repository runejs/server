import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { isDying } from '@plugins/combat/core/combat-state';
import { setHuntRule } from '@plugins/combat/core/hunt';
import { turnOn } from '@plugins/combat/core/turn-on';
import { passes } from './doors';
import { type ElidState, stateOf, update } from './stages';

/**
 * The three golems, each before a door of its own: OSRS 1788, t5078 to t5216, four fights. One is there in a puff of smoke as its door is clicked, forbids it, strikes
 * from the next tick on, and is gone two ticks after it began to fall; from then on its door opens. Their numbers are the OSRS wiki's, which make the level 75 of the
 * cache, and the recording bears out hitpoints, speed and hardest blow.
 *
 * UNVERIFIED (SE-C): what one does whom nobody fights. Nobody wrote it down: ours stays for as long as its player is in the caves with it.
 */
interface Guarded {
    golem: string;
    at: Position;
    beaten: keyof Pick<ElidState, 'whiteGolem' | 'greyGolem' | 'blackGolem'>;
}
export const DOORS: Record<string, Guarded> = {
    'rs:object/10420': { golem: 'rs:white_golem', at: new Position(3364, 9545, 0), beaten: 'whiteGolem' },
    'rs:object/10421': { golem: 'rs:grey_golem', at: new Position(3372, 9548, 0), beaten: 'greyGolem' },
    'rs:object/10419': { golem: 'rs:black_golem', at: new Position(3369, 9555, 0), beaten: 'blackGolem' },
};
export const GOLEMS = Object.values(DOORS).map(({ golem }) => golem);

const SMOKEPUFF = 86;
const COMES_WITH = 'rs:sound/smokepuff';
const CLICKS = 'rs:sound/lever';

const guards = new WeakMap<Npc, Player>();
const facing = new WeakMap<Player, Npc>();
const isTheirs = (npc: Npc, player: Player): boolean => (guards.get(npc) ?? player) === player;
setHuntRule('spirits-of-the-elid-golems', isTheirs);
// UNVERIFIED (SE-C): that nobody else may strike it, and that they are told nothing
setAttackRule('spirits-of-the-elid-golems', (player, target) => (isNpc(target) && !isTheirs(target, player) ? '' : undefined));

const comes = async (player: Player, { golem, at, beaten }: Guarded): Promise<void> => {
    const npc = await activeWorld.spawnNpc(golem, at.copy(), 'SOUTH', 0, player.instance, { respawn: false });
    guards.set(npc, player);
    facing.set(player, npc);
    const stopListening = player.onLogout(() => npc.despawn());
    npc.onLeave(() => {
        stopListening();
        if (facing.get(player) === npc) {
            facing.delete(player);
        }
        if (isDying(npc) && !player.hasLeft) {
            player.sendMessage('You hear a click from one of the doors.');
            player.sendMessage('The Golem disappears, but will be back to defend his door.');
            player.playSound(CLICKS);
            update(player, { [beaten]: true });
        }
    });
    player.instance.playGraphic(at.copy(), SMOKEPUFF, 0);
    player.playSound(COMES_WITH);
    npc.say('You may not pass!');
    await activeWorld.ticks(1);
    if (npc.exists && !isDying(npc) && !player.hasLeft) {
        turnOn(npc, player);
    }
};

export const triesGuardedDoor: objectInteractionActionHandler = async ({ player, object }) => {
    const guarded = DOORS[`rs:object/${object.objectId}`];
    if (stateOf(player)[guarded.beaten]) {
        await passes(player, object);
        return;
    }
    const before = facing.get(player);
    // One that falls does not count: whoever clicks before it is gone has another before them (t5100)
    if (!before?.exists || isDying(before)) {
        await comes(player, guarded);
    }
};

/** They leave with whoever they were there for. */
export const leavesGolem = (player: Player): void => {
    const golem = facing.get(player);
    if (golem?.exists && !isDying(golem)) {
        golem.despawn();
    }
};

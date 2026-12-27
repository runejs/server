import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { hasLineOfWalk } from '@engine/world/map/line-of-sight';
import { isDying } from '@plugins/combat/core/combat-state';
import { doesItsOwn, isTheirs } from '../followers/followers';
import type { Kind } from './kinds';
import { lifeOf } from './life';

/**
 * A cat after a rat: "anywhere you see ordinary level 1 rats running about" (Jagex's Pet Guide, 2580). Recorded some 317 times (OSRS 3213,
 * 3216, 3219 and others): it cries, is upon the rat a tick later, and three ticks after its cry the rat has got away, or is gone; caught, the
 * cat cries again after three more. A kitten got 26 of 272 and a cat 19 of 45: one in ten and one in two, as Lost City 377 has it.
 *
 * What the player calls out is in the transcripts of both games, and so from before they parted in August 2007; the recordings are of a time
 * without it.
 *
 * UNVERIFIED (GC-24): that it was called in 2006 word for word, and when: here in the ticks Lost City has. A film with a cat hunting would
 * settle it.
 *
 * "Like ordinary rats, your cat will hunt clockwork mice", and "will also destroy them" (2580).
 *
 * UNVERIFIED (GC-41): how long the spring takes, which another recording, of May 2025, has otherwise (321: 51 to 71 cycles). A film of 2006 would settle it.
 *
 * UNVERIFIED (GC-34): that a mouse has a rat's odds, is told of as one when it gets away, says nothing itself, and counts neither as food nor for the
 * medal. A film of a cat set on one would settle it.
 */
const RAT = 'Rat';
const MOUSE = 'rs:toy_mouse';
const WITHIN = 10;
const ONE_IN = { kitten: 10, cat: 2 };
export const MEDAL_RATS = 100;

const Seq = { POUNCES: 319 };
const Sound = { CRIES: 'rs:sound/cat_attack', RAT_HIT: 'rs:sound/rat_hit', PROUD: 'rs:sound/kittens_mew' };
/** Its spring takes longer the farther it springs: 119 times of 119 (OSRS 3219), from none to thirteen tiles. */
const POUNCE_CYCLES_A_TILE = 15;
/** How long it stays by the rat that got away: its first step back is seven ticks after its cry, 109 times of 113. */
const LOOKS_AFTER_IT = 3;

const farOff = ({ position: a }: Player, { position: b }: Npc): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

const nearestRat = (player: Player): Npc | undefined =>
    activeWorld
        .findNearbyNpcs(player.position, WITHIN * 2 + 1, player.instance.instanceId)
        .filter(npc => (npc.key === MOUSE || (npc.name === RAT && npc.combatLevel === 1)) && npc.exists && !isDying(npc))
        .sort((one, other) => farOff(player, one) - farOff(player, other))[0];

export const chases = async (player: Player, cat: Npc, { age }: Kind): Promise<void> => {
    if (age === 'overgrown') {
        player.sendMessage('The cat is just too big to catch vermin.');
        return;
    }
    const rat = nearestRat(player);
    if (!rat) {
        player.sendMessage("There aren't any vermin around.");
        return;
    }
    player.forceChat('Go on puss...kill that rat!');
    await doesItsOwn(cat, async () => {
        await activeWorld.ticks(1);
        if (!isTheirs(player, cat)) {
            return;
        }
        cat.say('Meeeeeoooowww!');
        player.playSound(Sound.CRIES);
        await activeWorld.ticks(1);
        if (!isTheirs(player, cat) || !rat.exists) {
            return;
        }
        const isMouse = rat.key === MOUSE;
        if (!isMouse) {
            rat.say('Eek!');
        }
        player.playSound(Sound.RAT_HIT);
        if (!hasLineOfWalk(player.position, rat.position, player.instance)) {
            player.sendMessage('Your cat cannot get to its prey.');
            return;
        }
        cat.interaction.cancel();
        const { x, y } = cat.position;
        const springs = Math.max(Math.abs(rat.position.x - x), Math.abs(rat.position.y - y));
        cat.teleport(rat.position.clone());
        cat.playAnimation({ id: Seq.POUNCES, delay: springs * POUNCE_CYCLES_A_TILE });
        const isCaught = randomBetween(1, ONE_IN[age]) === 1;
        await activeWorld.ticks(2);
        if (!isCaught || !rat.exists || isDying(rat)) {
            player.sendMessage('The rat manages to get away!');
            await activeWorld.ticks(LOOKS_AFTER_IT);
            return;
        }
        if (isMouse) {
            // Broken, and nothing of it is left to wind up again
            rat.despawn();
        } else {
            rat.kill();
        }
        await activeWorld.ticks(3);
        if (!isTheirs(player, cat)) {
            return;
        }
        cat.say('MeeeoooooW!');
        player.playSound(Sound.PROUD);
        player.forceChat('Hey well done puss, you got it!');
        if (isMouse) {
            return;
        }
        const life = lifeOf(player);
        life.rats = Math.min(MEDAL_RATS, life.rats + 1);
        // "They will also eat any rats they catch" (2580)
        life.hunger = 0;
    });
};

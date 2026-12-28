import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import { findItem } from '@engine/config/config-handler';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { hasLineOfSight, hasLineOfWalk } from '@engine/world/map/line-of-sight';
import type { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { type AttackMeans, setAttackRule } from '@plugins/combat/core/attack-rules';
import { combatStateOf, hitpointsOf, isDying } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { setMeekRule } from '@plugins/combat/core/meek';
import { retreat } from '@plugins/combat/core/retreat';
import { freeTileAround } from '@plugins/combat/core/squares';
import { isThrownWeapon } from '@plugins/combat/core/weapons';
import { comesFor, isFoeOf } from '@plugins/quests/own-foe';

/**
 * The hunt for chompy birds: a toad blown up with swamp gas is laid out, a bird comes down to it, eats it, and is shot with an ogre bow by whoever laid it.
 * Lost City 377's bloated_toad.rs2 and chompy_bird.rs2; what is heard, and when, is recorded (OSRS 948 from t20860 and 1694 from t3712, others' hunts).
 */
export const TOAD = 'rs:bloated_toad';
export const BIRD = 'rs:chompy_bird';
export const DEAD_BIRD = 'rs:chompy_bird:1016';

export const BOWS = ['rs:ogre_bow', 'rs:comp_ogre_bow'];

const Seq = { LANDS: 1014, EATS: 1011, FLIES_OFF: 1015 };
const BURST = 240;
/** The burst is seen so many client cycles after it is heard. */
const SEEN_AFTER = 30;

/** npc_add(…, 101): a tick longer than its fourth look, at which it bursts. */
const TOAD_LIES = 101;
const LOOKS_EVERY = 25;
const LOOKS = 4;
const COMES_ONE_IN = 5;

const BIRD_STAYS = 100;
const COMES_DOWN = 4;
const STROLLS = 3;
// UNVERIFIED (MT-90): how often, and so how seldom one eats. Lost City's, whose author asks the same
const LOOKS_FOR_TOADS_EVERY = 10;
const SEES_TOADS = 2;

const apart = (a: Position, b: Position): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

const isEaten = new WeakSet<Npc>();

/** A bird has eaten what its hunter laid out: for the quest, which goes on by it. */
export type FedListener = (hunter: Player) => void;
const fedListeners = new Map<string, FedListener>();
export const whenFed = (name: string, listener: FedListener): void => {
    fedListeners.set(name, listener);
};

// --- Who may shoot ---

const NOT_YOURS = 'This is not your Chompy Bird to shoot.';

/** What is wrong with what somebody would shoot it with. The arrows are the bow's own to refuse. */
const badWeapon = (player: Player, means: AttackMeans): string | undefined => {
    const wielded = player.getEquippedItem('main_hand');
    const weapon = wielded && findItem(wielded.itemId);
    if (!weapon) {
        return `You'll need a weapon to try and attack this beast.`;
    }
    if (means === 'magic' || !(isThrownWeapon(weapon) || weapon.equipmentData?.weaponInfo?.ammunition)) {
        // UNVERIFIED (MT-90): that a spell is refused in these words. Every source has them for melee; none tells of a spell
        return 'The Chompy Bird is too quick for your melee weapon.';
    }
    return BOWS.includes(weapon.key) ? undefined : `Your ranged weapon isn't powerful enough to hurt the Chompy bird.`;
};
setAttackRule('chompy-hunt', (player, target, means) => (isNpc(target) && target.key === BIRD ? badWeapon(player, means) : undefined));
setMeekRule('chompy-hunt', npc => npc.key === BIRD);

/**
 * It takes to its heels at a blow that leaves it alive, one in two. UNVERIFIED (MT-90): when, and how often. Lost City guesses at one shot in two. In OSRS it cries
 * so the tick after a blow of 9 (948, t20866), and one and four ticks after it has come down, before any, looking at whoever laid the toad (1694, t3720 and
 * t3740). A film of a hunt of 2006 would settle it.
 */
export const isShotAt: combatHitActionHandler = ({ source, target }) => {
    if (source && isPlayer(source) && isNpc(target) && hitpointsOf(target) > 0 && randomBetween(0, 1) === 0) {
        target.say('Screech!');
        void retreat(target, source);
    }
};

// --- The toad ---

const CLOSE_BY = 1;
const bursts = (toad: Npc): void => {
    const { position, instance } = toad;
    instance.playGraphic(position, BURST, 0, SEEN_AFTER);
    activeWorld.playLocationSound(position, instance.instanceId, 'rs:sound/toad_burst');
    for (const player of activeWorld.findNearbyPlayers(position, 2 * CLOSE_BY + 1, instance.instanceId)) {
        player.sendMessage(`You're hit by bits of exploding toad!`);
        // UNVERIFIED (MT-90): 1 or 2. Lost City's script asks the same question of itself
        dealDamage(player, { damage: randomBetween(1, 2), unowned: true });
    }
};

/** Looks up four times at whether a bird has seen it, and bursts at the last. */
const lies = async (toad: Npc, hunter: Player): Promise<void> => {
    let hasDrawnOne = false;
    for (let look = 1; look <= LOOKS; look++) {
        await schedule(LOOKS_EVERY);
        if (!toad.exists || isEaten.has(toad)) {
            return;
        }
        if (look === LOOKS) {
            bursts(toad);
        }
        if (!hasDrawnOne && randomBetween(1, COMES_ONE_IN) === 1) {
            hasDrawnOne = true;
            void comesDown(toad, hunter);
        }
    }
};

export const toadAt = (player: Player, at: Position): Npc | undefined =>
    activeWorld.findNearbyNpcs(at, 1, player.instance.instanceId).find(({ key, exists }) => key === TOAD && exists);

/** Laid where the hunter stands. */
export const laysToad = async (hunter: Player): Promise<void> => {
    const toad = await comesFor(hunter, TOAD, { refusal: '', stays: TOAD_LIES, at: hunter.position.copy(), isOneOfMany: true });
    if (toad) {
        void lies(toad, hunter);
    }
};

// --- The bird ---

export const comesDown = async (toad: Npc, hunter: Player): Promise<void> => {
    const at = freeTileAround(toad, toad.position, COMES_DOWN, COMES_DOWN, 'sight');
    if (!at) {
        return;
    }
    const bird = await comesFor(hunter, BIRD, {
        at,
        stays: BIRD_STAYS - FLIGHT_TICKS,
        leaves: fliesOff,
        wanders: STROLLS,
        hasArrow: true,
        isOneOfMany: true,
        refusal: other => badWeapon(other, 'other') ?? NOT_YOURS,
    });
    if (bird) {
        bird.playAnimation(Seq.LANDS);
        bird.say('Sqwirk!');
        void looksForToads(bird, hunter);
    }
};

/**
 * Unshot, it flies away: so the RuneScape wiki's guide of 5 June 2007. UNVERIFIED (MT-90): that this is how it looks. Lost City calls the
 * movement chompy_death and Old School seagull_death, whose gulls leave no body; it climbs forward in 54 cycles, as the bird has come,
 * and is gone in plain view, three tiles on and two up. The chompy's
 * fall is another, which ends as the dead one lies. A film would settle it.
 */
const FLIGHT_TICKS = 2;
const fliesOff = async (bird: Npc): Promise<void> => {
    bird.haltRandomMovement();
    bird.walkingQueue.clear();
    bird.playAnimation(Seq.FLIES_OFF);
    await schedule(FLIGHT_TICKS);
};

const isAtEase = (bird: Npc): boolean => bird.exists && !isDying(bird);
const toadBy = (bird: Npc): Npc | undefined =>
    activeWorld
        .findNearbyNpcs(bird.position, 2 * SEES_TOADS + 1, bird.instance.instanceId)
        .find(
            toad =>
                toad.key === TOAD &&
                toad.exists &&
                !isEaten.has(toad) &&
                apart(toad.position, bird.position) <= SEES_TOADS &&
                hasLineOfSight(bird.position, toad.position, 1, 1, bird.instance) &&
                hasLineOfWalk(bird.position, toad.position, bird.instance),
        );

const looksForToads = async (bird: Npc, hunter: Player): Promise<void> => {
    while (isAtEase(bird)) {
        await schedule(LOOKS_FOR_TOADS_EVERY);
        const toad = isAtEase(bird) && !combatStateOf(bird).target ? toadBy(bird) : undefined;
        if (toad) {
            await eats(bird, toad, hunter);
        }
    }
};

/** npc_delay(3), and npc_delay(2) after it. */
const SWALLOWS = 4;
const IS_DOWN = 3;
const eats = async (bird: Npc, toad: Npc, hunter: Player): Promise<void> => {
    isEaten.add(toad);
    bird.haltRandomMovement();
    bird.walkingQueue.clear();
    bird.face(toad.position, false);
    bird.say('Sqwark!');
    bird.playAnimation(Seq.EATS);
    // UNVERIFIED (MT-90): that the squawk is heard here. It is recorded three times where no bird was in sight (948, t20915, t20923 and t20927), and its two other
    // cries, "Sqwirk!" and "Screech!", three times each in sight and in silence: so it is this one's. A recording or film of one eating would settle it
    activeWorld.playLocationSound(bird.position, bird.instance.instanceId, 'rs:sound/chompy_bird_squak');
    await schedule(SWALLOWS);
    if (toad.exists) {
        toad.say('!!Croak!!');
    }
    if (isAtEase(bird)) {
        bird.say('Gobble!');
    }
    await schedule(IS_DOWN);
    if (toad.exists) {
        toad.despawn();
    }
    if (!isAtEase(bird)) {
        return;
    }
    bird.resumeWandering();
    if (isFoeOf(bird, hunter)) {
        fedListeners.forEach(listener => listener(hunter));
    }
};

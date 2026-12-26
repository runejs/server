import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { random, randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { setPickupRule } from '@plugins/items/item-rules';
import { onTheirTurn } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import { earnTokens } from './tokens';

/**
 * The shot put: two piles, three ways to throw, and "tokens and strength experience depending upon how far" (Jagex's manual, article 2626).
 * The movements, the sounds and what flies are the 435 cache's, by Jagex's names for them.
 *
 * UNVERIFIED (WG-32, WG-O5): no recording and no film on this disk shows a throw. How far it goes, whether it goes, what it is worth and
 * what it costs are the OSRS wiki's calculator, whole; the words, the menu and the waits 2009scape's, of which the three waits fit the
 * length of the movements. A film of 2006-07 of the room would settle them.
 */
interface Pile {
    weight: number;
    item: string;
    referee: string;
    /**
     * Tokens on top of the yards. UNVERIFIED (WG-O6): the RuneScape wiki of March and of May 2007 has 3 for the lighter one; the OSRS wiki
     * has it the other way round.
     */
    more: number;
}
const PILES: Record<number, Pile> = {
    15664: { weight: 18, item: 'rs:18lb_shot', referee: 'rs:ref', more: 3 },
    15665: { weight: 22, item: 'rs:22lb_shot', referee: 'rs:ref:4300', more: 1 },
};
export const SHOT_PILES = Object.keys(PILES).map(id => `rs:object/${id}`);

interface Throw {
    name: string;
    seq: number;
    sound: string;
    /**
     * When the shot leaves the hand: so many ticks into the movement, and so many client cycles more.
     *
     * UNVERIFIED (WG-32): the frame with the hand furthest forward in the cache's own movements, at their cycles 129, 45 and 125, which the
     * throwers' grunts agree with. A film of 2006-07 or a recording of a throw would settle it.
     */
    takes: number;
    leaves: number;
    adds: number;
    says: string;
}
const THROWS: Throw[] = [
    {
        name: 'Standing throw',
        seq: 4181,
        sound: 'rs:sound/shotput_throw',
        takes: 4,
        leaves: 9,
        adds: 30,
        says: 'You throw the shot as hard as you can.',
    },
    {
        name: 'Step and throw',
        seq: 4182,
        sound: 'rs:sound/shotput_step_throw',
        takes: 1,
        leaves: 15,
        adds: 20,
        says: 'You take a step and throw the shot as hard as you can.',
    },
    {
        name: 'Spin and throw',
        seq: 4183,
        sound: 'rs:sound/shotput_spin_throw',
        takes: 4,
        leaves: 5,
        adds: 10,
        says: 'You spin around and release the shot.',
    },
];

const DUST = 5;
/** What a throw is worth: Strength, the energy left in percent, how it is thrown, dust on the hands, less the weight. */
export const worthOf = (strength: number, energy: number, adds: number, dusted: boolean, weight: number): number =>
    strength + energy + adds + (dusted ? DUST : 0) - weight;

/** From each of these on it goes a yard farther than the one it goes at the least. */
const FARTHER_FROM = [58, 71, 84, 97, 110, 124, 137, 150, 163, 176, 190, 203, 216];
export const yardsFor = (worth: number): number => 1 + FARTHER_FROM.filter(from => worth >= from).length;

const SURE_AT = 250;
const EXPERIENCE = 0.7;
/** In hundredths of a percent of energy: a tenth of a percent for each point of worth. */
const COSTS = 10;
const TOO_TIRED_BELOW = 10;
/** Of the throws that fail, one in so many hits the referee and not the toe. UNVERIFIED (WG-35): ours; that it is rare is the wiki's. */
const HITS_REFEREE_ONE_IN = 10;

const Seq = { PICKS_UP: 827, DUCKS: 4184, DUSTS: 4185 };
const DUST_CLOUD = { id: 689, height: 0, delay: 0 };
/** From the hand, 138 to 142 units up, which the client counts in fours. */
const FLIES = { id: 690, from: 35, to: 0, slope: 20, along: 11, atLeast: 30, aYard: 10 };
const LANDS = 'rs:sound/shotput_land';
/**
 * UNVERIFIED (WG-32): how far off its fall is heard. It comes down six to fourteen yards from the thrower, whom alone it concerns, so as far as
 * a sound can reach. A recording of a throw would settle it.
 */
const SOUND_REACHES = 15;
const LOOKED_AT_AFTER = 2;
const LIES_FOR = 20;

const dusted = new WeakSet<Player>();

const refereeOf = ({ referee }: Pile, player: Player): Npc | undefined =>
    activeWorld.findNpcsByKey(referee, player.instance.instanceId).find(npc => npc.exists);

const lands = (player: Player, at: Position, { item }: Pile): void => {
    activeWorld.playLocationSound(at, player.instance.instanceId, LANDS, 1, SOUND_REACHES, SOUND_REACHES);
    player.instance.spawnWorldItem({ itemId: gameId(item), amount: 1 }, at, { owner: player, expires: LIES_FOR });
};

const goesWrong = (player: Player, pile: Pile): void => {
    const referee = refereeOf(pile, player);
    if (referee && randomBetween(1, HITS_REFEREE_ONE_IN) === 1) {
        referee.playAnimation(Seq.DUCKS);
        referee.say(`Oi! Watch where you're throwing that ${player.displayName}!`);
        lands(player, referee.position.copy(), pile);
        return;
    }
    player.sendMessage('You fumble and drop the shot on your toe. Ow!');
    // With its line, and not a tick after it
    dealDamage(player, { damage: 1, atOnce: true });
    lands(player, player.position.copy(), pile);
};

/** Off it goes; gives the ticks until it lands. */
const fly = (player: Player, yards: number, leaves: number): number => {
    const landsAt = leaves + FLIES.atLeast + yards * FLIES.aYard;
    for (const viewer of activeWorld.findNearbyPlayers(player.position, 31, player.instance.instanceId)) {
        viewer.outgoingPackets.sendProjectile(
            player.position,
            yards,
            0,
            FLIES.id,
            FLIES.from,
            FLIES.to,
            landsAt,
            0,
            leaves,
            FLIES.slope,
            FLIES.along,
        );
    }
    return Math.ceil(landsAt / 30);
};

const throws = async (player: Player, pile: Pile, style: Throw): Promise<void> => {
    await onTheirTurn(player);
    player.sendMessage('You take a deep breath and prepare yourself.');
    player.playAnimation(style.seq);
    player.playSound(style.sound);
    await player.delayManager.scriptDelay(style.takes - 1);
    player.sendMessage(style.says);
    const worth = worthOf(
        player.skills.getLevel('strength', true),
        Math.floor(player.runEnergy / 100),
        style.adds,
        dusted.delete(player),
        pile.weight,
    );
    player.drainRunEnergy(worth * COSTS);
    if (random() * SURE_AT >= worth) {
        goesWrong(player, pile);
        return;
    }
    const yards = yardsFor(worth);
    const { x, y, level } = player.position;
    await player.delayManager.scriptDelay(fly(player, yards, style.leaves) - 1);
    lands(player, new Position(x + yards, y, level), pile);
    player.skills.addExp('strength', worth * EXPERIENCE);
    earnTokens(player, yards + pile.more);
    await dialogue(
        [player, { npc: pile.referee, key: 'referee' }],
        [referee => [Mood.happy, `Well done. You threw the shot ${yards} yard${yards === 1 ? '' : 's'}!`]],
    );
};

export const throwShot: objectInteractionActionHandler = async ({ player, object }) => {
    const pile = PILES[object.objectId];
    if ((['main_hand', 'off_hand', 'hands'] as const).some(slot => player.getEquippedItem(slot))) {
        await dialogue([player], [text => `To throw the shot you need your hands free!`]);
        return;
    }
    if (player.runEnergy < TOO_TIRED_BELOW * 100) {
        await dialogue([player], [text => `You're too exhausted to throw the shot at this time. Take a break.`]);
        return;
    }
    player.playAnimation(Seq.PICKS_UP);
    player.playSound('rs:sound/take_shotput');
    await player.delayManager.scriptDelay(LOOKED_AT_AFTER - 1);
    player.face(new Position(player.position.x + 1, player.position.y, player.position.level));
    let chosen: Throw | undefined;
    await dialogue([player], [options => THROWS.flatMap(style => [style.name, [execute(() => (chosen = style))]])], {
        title: 'Choose your style',
    });
    if (chosen) {
        await throws(player, pile, chosen);
    }
};

setPickupRule('warriors-guild-shots', (player, itemId) => {
    const pile = Object.values(PILES).find(({ item }) => gameId(item) === itemId);
    if (!pile) {
        return undefined;
    }
    void dialogue(
        [player, { npc: pile.referee, key: 'referee' }],
        [referee => [Mood.angry, `Hey! You can't take that, it's guild property. Take one from the pile.`]],
    );
    return [];
});

export const GROUND_ASHES = 'rs:ground_ashes';
/** Where the throwers stand, south of each pile. */
const LANES = [new Position(2861, 3553, 1), new Position(2861, 3547, 1)];
/** Dust on the hands, for the next throw: "Doing so will create ground ashes which will help your efforts in this game". */
export const dustHands: itemInteractionActionHandler = ({ player, itemSlot }) => {
    const { x, y, level } = player.position;
    if (!LANES.some(lane => lane.level === level && Math.max(Math.abs(lane.x - x), Math.abs(lane.y - y)) <= 1)) {
        player.sendMessage('You may only dust your hands while in the shotput throwing areas.');
        return;
    }
    player.removeItem(itemSlot);
    player.sendMessage('You dust your hands with the finely ground ash.');
    player.playAnimation(Seq.DUSTS);
    player.playGraphics(DUST_CLOUD);
    player.playSound('rs:sound/dust_hands');
    dusted.add(player);
};

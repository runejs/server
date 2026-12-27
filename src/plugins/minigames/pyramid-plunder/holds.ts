import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { random, randomBetween } from '@engine/util/rng';
import { getVarbitMorphIndex, setVarbit } from '@engine/util/varbits';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { STAT_RANDOM_ROLL, statRandomOdds } from '@engine/world/skill-util/stat-random';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { isPoisoned, poison } from '@plugins/combat/core/poison';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { isOnBeat } from './beat';
import { type Deed, EXPERIENCE, chanceOf } from './deeds';
import { Varbit, chamberIn, leavesTomb, treasures } from './game';
import { scarabsCome, wakesMummy } from './guards';
import { levelFor } from './rooms';
import { SCEPTRE, type Treasure, holdsSceptre, inUrn } from './treasures';

/**
 * The urns, the chest and the sarcophagus of a chamber, by every one opened in the recordings 1857, 552, 549 and 1843: 732 urns looted and 424 that bit, 249
 * chests and 120 sarcophagi. One click is one try at an urn; at a sarcophagus one pushes on by oneself.
 */
const Seq = { INTO_URN: 4340, BITTEN: 4341, LOOTED: 4342, PUSHES: 4344, LID_GIVES: 4345, INTO_CHEST: 832, CHARMS: 1877 };
const Sound = {
    URN: 'rs:sound/ntk_jar_open',
    SNAKE_SEEN: 'rs:sound/ntk_jar_with_snake',
    CHARMS: 'rs:sound/ntk_snake_charm',
    BITES: 'rs:sound/snake_attack',
    CHEST: 'rs:sound/ntk_chest_open',
    SCARABS: 'rs:sound/scarabs_appear',
    LID: 'rs:sound/ntk_sarcophagus_open',
};
const LID_HEARD = 5;
const Urn = { SHUT: 0, EMPTY: 1, SNAKE: 2, CHARMED: 3 };
const Lid = { SHUT: 0, OPEN: 1, GIVES: 2 };
const SNAKE_CHARM = 'rs:snake_charm';

/** The fifteen urns' own objects, in the order of their varbits; a chamber has thirteen of them, the third twelve. */
export const URNS = [
    'rs:object/16518',
    'rs:object/16519',
    'rs:object/16520',
    'rs:object/16521',
    'rs:object/16522',
    'rs:object/16523',
    'rs:object/16524',
    'rs:object/16525',
    'rs:object/16526',
    'rs:object/16527',
    'rs:object/16528',
    'rs:object/16529',
    'rs:object/16530',
    'rs:object/16531',
    'rs:object/16532',
];

const stateOf = (player: Player, varbit: number): number => getVarbitMorphIndex(varbit, player.metadata.configs);
const comesOff = (player: Player, deed: Deed, chamber: number): boolean =>
    random() < chanceOf(deed, chamber, player.skills.getLevel('thieving'));
const isLooted = (player: Player): void => {
    player.sendMessage('You have already looted this.');
};
const give = (player: Player, treasure: Treasure): void => giveOrDrop(player, { itemId: gameId(treasure), amount: 1 });

/** 3 hitpoints with 294 bites and 4 with 116, however many the player had left. */
const BITE = { least: 3, most: 4, leastIn: 294 / (294 + 116) };
/** It hurts for 2 three times and for 1 five times more (1843, t1147 to t1367). */
const URN_POISON = 8;

/** The hand is drawn back, and two ticks later it hurts. */
const isBitten = async (player: Player, chamber: number): Promise<void> => {
    player.playAnimation(Seq.BITTEN);
    await player.delayManager.scriptDelay(1);
    if (chamberIn(player) !== chamber) {
        return;
    }
    player.sendMessage(`You've been ${isPoisoned(player) ? 'poisoned' : 'bitten'} by something moving inside the urn.`);
    player.playSound(Sound.BITES);
    dealDamage(player, { damage: random() < BITE.leastIn ? BITE.least : BITE.most, atOnce: true });
    poison(player, isPoisoned(player) ? 0 : URN_POISON);
    await player.delayManager.scriptDelay(1);
};

/**
 * A hand into an urn: whatever it is known to hold, a snake seen or charmed, makes it safer. Charmed it never bites.
 *
 * UNVERIFIED (PP-20): how a snake is looked for and charmed. In 1,154 recorded urns nobody did either, and there are no words for it in the cache. The varbit's
 * values and both sounds' names are the 435's; that they are heard then, the hand's movement for the looking, the charmer's for the charming and the words
 * are ours. A film of 2006-07 of somebody with a snake charm would settle it.
 */
export const searchesUrn = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const chamber = chamberIn(player);
    const varbit = Varbit.URNS[URNS.indexOf(`rs:object/${object.objectId}`)];
    if (chamber === undefined || varbit === undefined) {
        return;
    }
    const state = stateOf(player, varbit);
    if (state === Urn.EMPTY) {
        isLooted(player);
        return;
    }
    player.playAnimation(Seq.INTO_URN);
    await player.delayManager.scriptDelay(0);
    const deed: Deed = state === Urn.SHUT ? 'urn' : 'urnWithSnakeSeen';
    if (state !== Urn.CHARMED && !comesOff(player, deed, chamber)) {
        await isBitten(player, chamber);
        return;
    }
    player.playAnimation(Seq.LOOTED);
    player.sendMessage('You successfully loot the urn!');
    player.skills.addExp('thieving', EXPERIENCE[deed][chamber]);
    await player.delayManager.scriptDelay(1);
    player.playSound(Sound.URN);
    await player.delayManager.scriptDelay(0);
    if (chamberIn(player) !== chamber) {
        return;
    }
    setVarbit(player, varbit, Urn.EMPTY);
    give(player, inUrn(chamber));
    await player.delayManager.scriptDelay(0);
};

/** PP-20, as above. */
export const looksForSnakes = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const chamber = chamberIn(player);
    const varbit = Varbit.URNS[URNS.indexOf(`rs:object/${object.objectId}`)];
    if (chamber === undefined || varbit === undefined || stateOf(player, varbit) !== Urn.SHUT) {
        return;
    }
    player.playAnimation(Seq.INTO_URN);
    await player.delayManager.scriptDelay(0);
    if (!comesOff(player, 'snake', chamber)) {
        await isBitten(player, chamber);
        return;
    }
    player.playSound(Sound.SNAKE_SEEN);
    setVarbit(player, varbit, Urn.SNAKE);
    player.skills.addExp('thieving', EXPERIENCE.snake[chamber]);
};

/** PP-20, as above. That it always comes off is the OSRS wiki's. */
export const charmsSnake = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const chamber = chamberIn(player);
    const varbit = Varbit.URNS[URNS.indexOf(`rs:object/${object.objectId}`)];
    if (chamber === undefined || varbit === undefined || stateOf(player, varbit) !== Urn.SNAKE) {
        return;
    }
    if (!player.inventory.has(SNAKE_CHARM)) {
        player.sendMessage('You need a snake charm to charm the snake.');
        return;
    }
    player.playAnimation(Seq.CHARMS);
    player.playSound(Sound.CHARMS);
    await player.delayManager.scriptDelay(0);
    setVarbit(player, varbit, Urn.CHARMED);
};

/**
 * The sceptre found: out they are in that same tick, with it and whatever else there was, and the mummy has a word for them (549, t2348). Its words are those
 * of before April 2022.
 *
 * UNVERIFIED (PP-17): that only the finder is put out. A page of December 2008 has everybody expelled and the tomb begun anew, one of November 2007 names the
 * finder alone. A film of 2006-07 would settle it.
 */
const findsSceptre = async (player: Player): Promise<void> => {
    leavesTomb(player);
    giveOrDrop(player, { itemId: gameId(SCEPTRE), amount: 1 });
    await dialogue(
        [player, { npc: 'rs:guardian_mummy', key: 'mummy' }],
        [
            text => "You have found the Pharaoh's Sceptre.",
            mummy => [Mood.neutral, "You have found my Master's Sceptre - You have been here long enough. Begone."],
        ],
    );
};

/** The scarabs' coming takes a twentieth of the hitpoints left: 45 of 45, from 2 with 45 left to 4 with 99. */
const SCARABS_TAKE_ONE_IN = 20;

/** The treasure is theirs with scarabs in it or without, the experience only without. */
export const searchesChest = async ({ player }: ObjectInteractionAction): Promise<void> => {
    const chamber = chamberIn(player);
    if (chamber === undefined || stateOf(player, Varbit.CHEST) !== 0) {
        return;
    }
    player.playAnimation(Seq.INTO_CHEST);
    player.playSound(Sound.CHEST);
    setVarbit(player, Varbit.CHEST, 1);
    const isGuarded = !comesOff(player, 'chest', chamber);
    if (isGuarded) {
        player.playSound(Sound.SCARABS);
        void scarabsCome(player);
        dealDamage(player, { damage: Math.floor(hitpointsOf(player) / SCARABS_TAKE_ONE_IN), atOnce: true });
    } else {
        player.skills.addExp('thieving', EXPERIENCE.chest[chamber]);
    }
    const treasure = treasures.inChest(chamber);
    if (!isGuarded && holdsSceptre()) {
        const isFound = findsSceptre(player);
        give(player, treasure);
        await isFound;
        return;
    }
    give(player, treasure);
};

/** 80 less the chamber's Thieving at Strength 1 and 270 less it at 99, in 256 (the OSRS wiki, marked there as Jagex's own). UNVERIFIED (PP-11) for 2006. */
const LID_GIVES = [80, 270] as const;
/** Asked on the beat alone, though one pushes on every tick: off it the lid is seen sliding open, shut and open. */
const lidGives = (player: Player, chamber: number): boolean => {
    const less = levelFor(chamber);
    return random() * STAT_RANDOM_ROLL < statRandomOdds(player.skills.getLevel('strength'), LID_GIVES[0] - less, LID_GIVES[1] - less);
};
/** A mummy in one of nine in the first chamber, in eight of nine in the last (the OSRS wiki; recorded: 69 of 120 lids). */
const MUMMY_OF = 9;
const FIRST_PUSH = 2;
const LID_OPENS = 4;

export const opensSarcophagus = async ({ player }: ObjectInteractionAction): Promise<void> => {
    const chamber = chamberIn(player);
    if (chamber === undefined || stateOf(player, Varbit.LID) !== Lid.SHUT) {
        return;
    }
    try {
        await player.tickQueue.requestTicks({ ticks: FIRST_PUSH, type: QueueType.WEAK });
        while (chamberIn(player) === chamber && !(isOnBeat() && lidGives(player, chamber))) {
            player.playAnimation(Seq.PUSHES);
            setVarbit(player, Varbit.PUSHING, 1);
            await player.tickQueue.requestTicks({ ticks: 1, type: QueueType.WEAK });
        }
    } catch {
        // Left off: walked away, or clicked elsewhere
        setVarbit(player, Varbit.PUSHING, 0);
        return;
    }
    if (chamberIn(player) !== chamber) {
        return;
    }
    player.playAnimation(Seq.LID_GIVES);
    activeWorld.playLocationSound(player.position, player.instance.instanceId, Sound.LID, 1, LID_HEARD, LID_HEARD);
    setVarbit(player, Varbit.PUSHING, 1);
    setVarbit(player, Varbit.LID, Lid.GIVES);
    player.skills.addExp('strength', EXPERIENCE.sarcophagus[chamber]);
    await player.delayManager.scriptDelay(LID_OPENS);
    if (chamberIn(player) !== chamber) {
        return;
    }
    setVarbit(player, Varbit.LID, Lid.OPEN);
    setVarbit(player, Varbit.PUSHING, 0);
    const treasure = treasures.inSarcophagus(chamber);
    if (randomBetween(1, MUMMY_OF) <= chamber + 1) {
        void wakesMummy(player);
    } else if (holdsSceptre()) {
        const isFound = findsSceptre(player);
        give(player, treasure);
        await isFound;
        return;
    }
    give(player, treasure);
};

/** The open lid has a "Search" of its own. */
export const searchesOpen = ({ player }: ObjectInteractionAction): void => isLooted(player);

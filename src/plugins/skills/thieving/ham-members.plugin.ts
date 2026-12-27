import type { AreaLeaveAction } from '@engine/action/pipe/area-leave.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/config-handler';
import { fadeOut, lighten } from '@engine/interface/fade';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import type { Area } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { dropMaker } from '@plugins/combat/core/drop-makers';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import {
    type Pocket,
    Seq,
    ThievingSound,
    fightingTooLately,
    hold,
    isStunned,
    mesbox,
    pickpocketSucceeds,
    stun,
    thievingLevel,
} from './thieving';

/**
 * The H.A.M. members' pockets, and what becomes of a thief who is caught too often: beaten unconscious and thrown out of the
 * camp, or into its jail (research/HAM-2006.md).
 *
 * Levels and XP are of 2006 (the RuneScape wiki, tip.it), as is being thrown out or jailed; the odds are Jagex's, from before
 * OSRS made one of the two members; every line, tick and animation is recorded (OSRS cap1723, cap3275).
 *
 * UNVERIFIED (MF-67): the loot's weights are the OSRS wiki's, the same for both, where the pages of 2006 give the same kinds of
 * items and no odds; the hits of 1 and 3, on which those pages disagree; the line for coins; that it is the third blow that throws a
 * thief out, that three in four wake up in the jail, and that each piece of H.A.M. clothing makes it 4% less likely (Jagex, 2020:
 * less likely to be thrown out, not to be caught). A video of 2006 would settle them.
 */
const MAN = 'rs:h_a_m_member';
const WOMAN = 'rs:h_a_m_member:1715';

const POCKETS: Record<string, Pocket> = {
    [WOMAN]: { npcs: [WOMAN], pocket: "woman's pocket", level: 15, xp: 18.5, low: 135, high: 240, stunDamage: 1, stunTicks: 8, loot: [] },
    [MAN]: { npcs: [MAN], pocket: "man's pocket", level: 20, xp: 22.5, low: 117, high: 240, stunDamage: 3, stunTicks: 8, loot: [] },
};

interface Find {
    /** The item, or {@link CLUE_SCROLL}. */
    item: string;
    weight: number;
    words: string;
    /** The most of it there can be, 1 unless given. */
    most?: number;
    /** What a single one is called, where that differs. */
    one?: string;
}

/** A clue scroll of level 1, whichever it is: Jagex's manual of 2006 (articles 1964 and 1967) has the members carry them. */
export const CLUE_SCROLL = 'rs:clue_scroll_easy';

export const FINDS: Find[] = [
    { item: 'rs:coins', weight: 15, words: 'some coins', most: 21 },
    { item: 'rs:buttons', weight: 4, words: 'some buttons' },
    { item: 'rs:damaged_armour', weight: 4, words: 'some damaged armour' },
    { item: 'rs:rusty_sword', weight: 4, words: 'a rusty sword' },
    { item: 'rs:bronze_arrow', weight: 3, words: 'some bronze arrows', most: 13 },
    { item: 'rs:bronze_axe', weight: 3, words: 'a bronze axe' },
    { item: 'rs:bronze_dagger', weight: 3, words: 'a bronze dagger' },
    { item: 'rs:bronze_pickaxe', weight: 3, words: 'a bronze pickaxe' },
    { item: 'rs:iron_axe', weight: 3, words: 'an iron axe' },
    { item: 'rs:iron_dagger', weight: 3, words: 'an iron dagger' },
    { item: 'rs:iron_pickaxe', weight: 3, words: 'an iron pickaxe' },
    { item: 'rs:leather_body', weight: 3, words: 'some leather armour' },
    { item: 'rs:feather', weight: 3, words: 'some feathers', most: 7, one: 'a feather' },
    { item: 'rs:logs', weight: 3, words: 'some logs' },
    { item: 'rs:thread', weight: 3, words: 'some thread', most: 10 },
    { item: 'rs:cowhide', weight: 3, words: 'a piece of cow hide' },
    { item: 'rs:steel_arrow', weight: 2, words: 'some steel arrows', most: 13 },
    { item: 'rs:steel_axe', weight: 2, words: 'a steel axe' },
    { item: 'rs:steel_dagger', weight: 2, words: 'a steel dagger' },
    { item: 'rs:steel_pickaxe', weight: 2, words: 'a steel pickaxe' },
    { item: 'rs:knife', weight: 2, words: 'a knife' },
    { item: 'rs:needle', weight: 2, words: 'a needle' },
    { item: 'rs:raw_anchovies', weight: 2, words: 'some raw anchovies' },
    { item: 'rs:raw_chicken', weight: 2, words: 'a raw chicken' },
    { item: 'rs:tinderbox', weight: 2, words: 'a tinderbox' },
    { item: 'rs:uncut_opal', weight: 2, words: 'an uncut opal' },
    { item: 'rs:uncut_jade', weight: 2, words: 'an uncut jade' },
    { item: 'rs:coal', weight: 2, words: 'some coal' },
    { item: 'rs:iron_ore', weight: 2, words: 'an iron ore' },
    { item: CLUE_SCROLL, weight: 2, words: 'a clue scroll' },
    // One herb of three, 2 in 100 between them, by 6, 3 and 2 of 11
    { item: 'rs:grimy_guam', weight: 12 / 11, words: 'a herb' },
    { item: 'rs:grimy_marrentill', weight: 6 / 11, words: 'a herb' },
    { item: 'rs:grimy_tarromin', weight: 4 / 11, words: 'a herb' },
    { item: 'rs:ham_shirt', weight: 1, words: 'a HAM shirt' },
    { item: 'rs:ham_robe', weight: 1, words: 'a HAM robe' },
    { item: 'rs:ham_hood', weight: 1, words: 'a HAM hood' },
    { item: 'rs:ham_cloak', weight: 1, words: 'a HAM cloak' },
    { item: 'rs:h_a_m_logo', weight: 1, words: 'a HAM logo' },
    { item: 'rs:gloves:4308', weight: 1, words: 'some HAM gloves' },
    { item: 'rs:boots:4310', weight: 1, words: 'some HAM boots' },
];
const OUT_OF = FINDS.reduce((sum, { weight }) => sum + weight, 0);
/** All that a member wears. */
export const HAM_CLOTHING = [
    'rs:ham_shirt',
    'rs:ham_robe',
    'rs:ham_hood',
    'rs:ham_cloak',
    'rs:h_a_m_logo',
    'rs:gloves:4308',
    'rs:boots:4310',
];

const CAUGHT = [
    "What do you think you're doing?",
    'Stop! Thief!',
    'We deal harshly with thieves around here!',
    'Keep thine hands to thineself.',
];

/** The odds out of 256 at levels 1 and 99 that Agility takes the edge off a blow, which then does not count. */
const AVOIDS: readonly [number, number] = [0, 254];
const BLOWS_TO_BE_OUT = 3;
const SPARED_PER_PIECE = 4;

const CAMP: Area = { x: 3136, y: 9600, w: 64, h: 64 };
const JAIL = new Position(3185, 9609, 0);
const JAILED_IN_FOUR = 3;
const OUTSIDE = [
    new Position(3186, 3211, 0),
    new Position(3148, 3216, 0),
    new Position(3139, 3260, 0),
    new Position(3164, 3238, 0),
    new Position(3139, 3228, 0),
];
const UNCONSCIOUS = 837;

/** The blows a thief has had since they came into the camp, those Agility took the edge off left out. */
const blows = new WeakMap<Player, number>();

const find = (): Find => {
    let roll = (randomBetween(0, 99_999) / 100_000) * OUT_OF;
    return FINDS.find(({ weight }) => (roll -= weight) < 0) ?? FINDS[0];
};

/** What the thief gets: something else for a clue scroll while they have one already (Jagex's manual, article 1989). */
// UNVERIFIED (MF-95): that it is another draw, and not an empty hand. A film of 2006 would settle it.
const take = (player: Player): Find & { stack?: Item } => {
    for (;;) {
        const found = find();
        if (found.item !== CLUE_SCROLL) {
            return found;
        }
        const stack = dropMaker(CLUE_SCROLL)?.(player);
        if (stack) {
            return { ...found, stack };
        }
    }
};

const rob = (player: Player, { pocket, xp }: Pocket): void => {
    const { item, words, most = 1, one, stack } = take(player);
    const amount = randomBetween(1, most);
    player.playAnimation(Seq.PICKPOCKET);
    player.playSound(ThievingSound.PICK);
    player.sendMessage(`You pick the ${pocket}.`);
    giveOrDrop(player, stack ?? { itemId: gameId(item), amount });
    player.sendMessage(`You steal ${amount === 1 && one ? one : words}.`);
    player.skills.addExp('thieving', xp);
};

/** From being beaten unconscious to waking up somewhere else, on the world's clock: the thief can do nothing about it. */
const throwOut = async (player: Player): Promise<void> => {
    const lock = player.lock.hold('cutscene');
    blows.delete(player);
    player.sendMessage("You're beaten unconscious and bundled out of the HAM Camp.");
    try {
        await activeWorld.ticks(2);
        player.playAnimation(UNCONSCIOUS);
        await fadeOut(player);
        player.teleport(randomBetween(1, 4) <= JAILED_IN_FOUR ? JAIL : OUTSIDE[randomBetween(0, OUTSIDE.length - 1)]);
        await activeWorld.ticks(1);
        player.stopAnimation();
        mesbox(player, 'You slowly wake up in an unknown place.');
    } finally {
        // In the tick of the words, as recorded (1723, tick 8705)
        void lighten(player);
        lock.release();
    }
};

const caught = async ({ player, npc }: NpcInteractionAction, pocket: Pocket): Promise<void> => {
    const avoided = statRandom(player.skills.getLevel('agility'), ...AVOIDS);
    npc.say(CAUGHT[randomBetween(0, CAUGHT.length - 1)]);
    npc.face(player, false);
    await stun(player, npc, pocket, {
        quiet: true,
        blow: avoided ? 'Your agility helps you partially avoid the blow.' : 'You feel slightly concussed from the blow.',
    });
    if (avoided || hitpointsOf(player) <= 0) {
        return;
    }
    const had = (blows.get(player) ?? 0) + 1;
    blows.set(player, had);
    const spared = randomBetween(1, 100) <= HAM_CLOTHING.filter(piece => player.isItemEquipped(piece)).length * SPARED_PER_PIECE;
    if (had >= BLOWS_TO_BE_OUT && !spared) {
        await throwOut(player);
    }
};

const pickpocket = async (action: NpcInteractionAction): Promise<void> => {
    const { player, npc } = action;
    const pocket = POCKETS[npc.key];
    if (thievingLevel(player) < pocket.level) {
        mesbox(player, `You need level ${pocket.level} thieving to pick the ${pocket.pocket}.`);
        return;
    }
    if (fightingTooLately(player)) {
        player.sendMessage("You can't pickpocket during combat.");
        return;
    }
    if (isStunned(player)) {
        return;
    }
    player.sendMessage(`You attempt to pick the ${pocket.pocket}.`);
    try {
        await hold(player, 1);
        if (pickpocketSucceeds(player, pocket)) {
            rob(player, pocket);
        } else {
            await caught(action, pocket);
        }
    } catch {
        // The player did something else, or left
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:thieving_ham_members',
    hooks: [
        { type: 'npc_interaction', npcs: [MAN, WOMAN], options: 'pickpocket', walkTo: true, handler: pickpocket },
        { type: 'area_leave', areas: CAMP, handler: ({ player }: AreaLeaveAction) => void blows.delete(player) },
    ],
};

export default plugin;

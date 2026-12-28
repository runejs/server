import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { takeItems } from '@plugins/travel/fare';
import { hasMetHim } from './acquaintance';
import { LETTER, favourOf } from './favours';

/**
 * A thing shown to the Wise Old Man, and what he thinks of it: both games' transcripts. RuneScape's wiki of 2009 and 2010 says which runes he helps
 * himself to, "the cheaper" ones, and which he calls valuable, naming the death rune and the nature rune.
 *
 * UNVERIFIED (RT-6): where between them the line is drawn, here at the elements, mind and body; that he takes what there is of fewer than five; and the
 * faces. A film of somebody showing him things would settle them.
 */
const HIS_BOOKS = ['rs:strange_book', 'rs:book_of_folklore', 'rs:book_on_chickens'];
const CHEAP_RUNES = ['rs:air_rune', 'rs:water_rune', 'rs:earth_rune', 'rs:fire_rune', 'rs:mind_rune', 'rs:body_rune'];
const RUNES_TAKEN = 5;
const VALUABLE_RUNES = [
    'rs:cosmic_rune',
    'rs:chaos_rune',
    'rs:nature_rune',
    'rs:law_rune',
    'rs:death_rune',
    'rs:blood_rune',
    'rs:soul_rune',
    'rs:astral_rune',
];

const THANKS: DialogueTree = [player => [Mood.neutral, 'Thanks, old man.']];

const isAmong = (keys: string[], itemId: number): boolean => keys.some(key => gameId(key) === itemId);
const helps = (bonuses: object | undefined): boolean => Object.values(bonuses ?? {}).some(bonus => bonus > 0);

const thinksOf = (player: Player, itemId: number): DialogueTree => {
    if (isAmong(HIS_BOOKS, itemId)) {
        return [
            man => [Mood.neutral, "That's mine. I'll take it back, thank you very much!"],
            execute(() => HIS_BOOKS.forEach(key => takeItems(player, gameId(key), Number.POSITIVE_INFINITY))),
        ];
    }
    if (itemId === gameId(LETTER)) {
        return favourOf(player)?.kind === 'letter'
            ? [man => [Mood.angry, "Yes, you're meant to be delivering it for me!"]]
            : [
                  man => [Mood.neutral, 'I asked you to deliver that for me. But I may as well take it back now.'],
                  execute(() => takeItems(player, itemId, Number.POSITIVE_INFINITY)),
              ];
    }
    if (itemId === gameId('rs:coins')) {
        return [
            man => [
                Mood.neutral,
                "That's called 'money'. Money is fantastically important if you haven't got enough of it, but when you've got as much as I have, you realise that money doesn't matter.",
            ],
            player => [Mood.confused, 'Right...'],
        ];
    }
    if (isAmong(CHEAP_RUNES, itemId)) {
        return [
            execute(() => takeItems(player, itemId, RUNES_TAKEN)),
            man => [Mood.happy, "Runes are very useful things, but I'll take some of those off your hands for you."],
        ];
    }
    if (isAmong(VALUABLE_RUNES, itemId)) {
        return [man => [Mood.happy, "Ooh, runes? Yes, they're quite valuable."]];
    }
    const { offensiveBonuses, defensiveBonuses } = findItem(itemId)?.equipmentData ?? {};
    if (helps(offensiveBonuses)) {
        return [man => [Mood.neutral, 'I suppose you could use that in combat.'], ...THANKS];
    }
    if (helps(defensiveBonuses)) {
        return [man => [Mood.neutral, 'I suppose you could use that for defense.'], ...THANKS];
    }
    return [
        man => [Mood.neutral, "I couldn't really say whether or not you'll need that."],
        man => [Mood.neutral, 'Please remember that I do not know about all items.'],
    ];
};

export const looksAt: itemOnNpcActionHandler = ({ player, npc, item }) =>
    dialogue(
        [player, { npc, key: 'man' }],
        hasMetHim(player)
            ? [player => [Mood.quiz, 'Do you think I need to keep this?'], ...thinksOf(player, item.itemId)]
            : [man => [Mood.angry, 'Humph! You could at least say hello before waving your items in my face.']],
    );

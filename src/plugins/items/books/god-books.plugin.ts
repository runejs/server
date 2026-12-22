import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Preaching from a completed god book: a rite chosen, then said over the player's head a line at a time as they hold the book
 * up. The words are the OSRS wiki's Transcript:Holy book, Unholy book and Book of Balance.
 *
 * UNVERIFIED (MF-47): that Preach picks among several passages, those here beyond OSRS's one being 2009scape's, and when each
 * line is said. A recording of a rite would settle it.
 */
type Lines = string[];
interface GodBook {
    animation: number;
    wedding: Lines;
    lastRites: Lines;
    blessing: Lines;
    passages: Lines[];
    amen: string;
}

const BOOKS: Record<string, GodBook> = {
    'rs:holy_book': {
        animation: 1335,
        wedding: ['In the name of Saradomin,', 'Protector of us all,', 'I now join you in the eyes of Saradomin.'],
        lastRites: ['Thy cause was false, thy skills did lack;', 'See you in Lumbridge when you get back.'],
        blessing: ['Go in peace in the name of Saradomin;', 'May his glory shine upon you like the sun.'],
        passages: [
            ['The currency of goodness is honour;', 'It retains its value through scarcity.'],
            ['Protect your self, protect your friends.', 'Mine is the glory that never ends.'],
            ['The darkness in life may be avoided,', 'by the light of wisdom shining.'],
            ['Show love to your friends, and mercy to your enemies,', 'and know that the wisdom of Saradomin will follow.'],
            ['A fight begun, when the cause is just,', 'will prevail over all others.'],
        ],
        amen: "This is Saradomin's wisdom.",
    },
    'rs:unholy_book': {
        animation: 1336,
        wedding: ['Two great warriors, joined by hand,', 'to spread destruction across the land.', "In Zamorak's name, now two are one."],
        lastRites: ['The weak deserve to die,', 'So the strong may flourish.', 'This is the creed of Zamorak.'],
        blessing: ['May your bloodthirst never be sated,', 'and may all your battles be glorious.', 'Zamorak bring you strength.'],
        passages: [
            ['There is no opinion that cannot be proven true...', 'by crushing those who choose to disagree with it.'],
            ['Battles are not lost and won;', 'They simply remove the weak from the equation.'],
            ['Those who fight, then run away,', 'shame Zamorak with their cowardice.'],
            ['Strike fast, strike hard, strike true:', 'The strength of Zamorak will be with you.'],
        ],
        amen: 'Zamorak give me strength!',
    },
    'rs:book_of_balance': {
        animation: 1337,
        wedding: ['Light and dark, day and night,', 'Balance arises from contrast.', 'I unify thee in the name of Guthix.'],
        lastRites: ['Thy death was not in vain,', 'for it brought some balance to the world.', 'May Guthix bring you rest.'],
        blessing: ['May you walk the path, and never fall,', 'for Guthix walks beside thee on thy journey.', 'May Guthix bring you peace.'],
        passages: [
            ['The trees, the earth, the sky, the waters;', 'All play their part upon this land.'],
            ['All things must end, as all begin;', 'Only Guthix knows the role thou must play.'],
            ['In life, in death, in joy, in sorrow:', 'May thine experience show thee balance.'],
            ['Thou must do as thou must, no matter what.', 'Thine actions bring balance to this world.'],
            ['The river flows, the sun ignites,', 'May you stand with Guthix in thy fights.'],
            ['A journey of a single step,', 'May take thee over a thousand miles.'],
        ],
        amen: 'May Guthix bring you balance.',
    },
};

/** The animations' length, and the wait from one line to the next that spreads three over it. */
const RITE_TICKS = 11;
const LINE_TICKS = 4;

const say = async (player: Player, animation: number, lines: Lines): Promise<void> => {
    player.playAnimation(animation);
    for (const [index, line] of lines.entries()) {
        if (index > 0) {
            await player.delayManager.scriptDelay(LINE_TICKS - 1);
        }
        player.forceChat(line);
    }
    await player.delayManager.scriptDelay(RITE_TICKS - LINE_TICKS * (lines.length - 1) - 1);
};

const preach = async ({ player, itemDetails }: ItemInteractionAction): Promise<void> => {
    const { animation, wedding, lastRites, blessing, passages, amen } = BOOKS[itemDetails.key];
    let chosen: Lines | null = null;
    const choose = (lines: Lines) => [execute(() => (chosen = lines))];
    await dialogue(
        [player],
        [
            options =>
                titled('Select a relevant passage', [
                    `Wedding Ceremony`,
                    choose(wedding),
                    `Last Rites`,
                    choose(lastRites),
                    `Blessings`,
                    choose(blessing),
                    `Preach`,
                    choose([...passages[randomBetween(0, passages.length - 1)], amen]),
                ]),
        ],
    );
    if (chosen) {
        await say(player, animation, chosen);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:god_books',
    hooks: [{ type: 'item_interaction', widgets: widgets.inventory, itemIds: Object.keys(BOOKS), options: 'preach', handler: preach }],
};

export default plugin;

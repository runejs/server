import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, leadTo } from '@engine/world/actor/dialogue';
import { titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { takeItems } from '@plugins/travel/fare';
import { type Favour, LETTER, carriedOf, carriesLetter, endsFavour, favourOf, takenFor, thinksOfFavour } from './favours';
import { CORRESPONDENTS } from './letters';
import { NO_SPACE, type Payer, pays, tellsOfExperience } from './pay';
import { THINGS } from './things';

/**
 * The Wise Old Man's favours, asked for and rewarded, by both games' transcripts. What has been brought is taken in as many loads as one likes; bank notes are no use to him.
 *
 * UNVERIFIED (RT-10): that he asks for the rest, and not for all of it anew, when he is asked again after a first load; and the faces. A film of one of his favours, from the asking
 * to the reward, would settle both, and most of what is marked beside this.
 */
export const WHAT_TO_SAY = 'What would you like to say?';
const LATER = "Right, I'll see you later.";

const speaks = (player: Player, npc: Npc, tree: DialogueTree): Promise<boolean> => dialogue([player, { npc, key: 'man' }], tree);

const asksTheWay = (question: string, answer: string): DialogueTree => [
    options =>
        titled(WHAT_TO_SAY, [
            question,
            [player => [Mood.quiz, question], man => [Mood.neutral, answer], player => [Mood.neutral, LATER]],
            LATER,
            [player => [Mood.neutral, LATER]],
        ]),
];

/** The letter itself: the first, or another for one that is gone. */
const givesLetter = (player: Player, isNew: boolean): DialogueTree => {
    if (!isNew && carriesLetter(player)) {
        return [];
    }
    if (!player.giveItem(gameId(LETTER))) {
        return [man => [Mood.neutral, "If you come back with at least one inventory space, I'll give you another copy."]];
    }
    return [man => [Mood.neutral, isNew ? "Here's the letter." : "You seem to have mislaid my letter, so here's another copy."]];
};

const asksFor = (favour: Favour, isNew: boolean): DialogueTree => {
    switch (favour.kind) {
        case 'thing': {
            const { asks, where } = THINGS[favour.key];
            return [man => [Mood.neutral, `${asks} Please bring me ${favour.left}.`], ...asksTheWay('Where can I get that?', where)];
        }
        case 'letter': {
            const { errand, way } = CORRESPONDENTS[favour.to];
            return [
                man => [Mood.neutral, errand],
                leadTo(player => [...givesLetter(player, isNew), ...asksTheWay('Where do I need to go?', way)]),
            ];
        }
        case 'monster':
            return [
                man => [
                    Mood.sad,
                    "Well, this is rather embarrassing, but I think there's some kind of monster in my house. Could you go upstairs and get rid of it, please?",
                ],
                ...asksTheWay('Where do I need to go?', "I think it's somewhere upstairs. It kept me awake all last night."),
            ];
    }
};

/** A new favour, or the one there is once more. */
export const favourTalk = (player: Player): DialogueTree => {
    const asked = favourOf(player);
    return asked
        ? asksFor(asked, false)
        : [
              man => [Mood.happy, "I'm sure I can think of a few little jobs. This won't be a quest, mind you, just a little favour..."],
              leadTo(() => asksFor(favourOf(player) ?? thinksOfFavour(player), true)),
          ];
};

const THANK_YOU = 'Thank you, thank you!';
const thanksFor = (what: string): DialogueTree => [giver => [Mood.happy, `${THANK_YOU} Please take ${what} as a sign of my gratitude.`]];
const payer = (npc: Npc): Payer => ({
    npc,
    called: 'The Wise Old Man',
    says: {
        prayer: [giver => [Mood.happy, `${THANK_YOU} In thanks, I shall bestow on you a simple blessing.`]],
        coins: thanksFor('this money'),
        gem: thanksFor('this gem'),
        runes: thanksFor('these runes'),
        herbs: thanksFor('these herbs'),
        seeds: thanksFor('these seeds'),
    },
    speaksFirst: ['prayer', 'gem'],
});

/** Takes up to so many of what he wants from the pack: how many there were. */
const takes = (player: Player, key: string, most: number): number =>
    takenFor(key).reduce((taken, each) => taken + takeItems(player, gameId(each), most - taken), 0);

const bringsThings = async (player: Player, npc: Npc, favour: Favour & { kind: 'thing' }): Promise<boolean> => {
    const { key } = favour;
    const carried = carriedOf(player, key);
    if (carried === 0) {
        if (!takenFor(key).some(each => player.inventory.has(gameId(`${each}:noted`)))) {
            return false;
        }
        await speaks(player, npc, [
            player => [Mood.happy, "Here, I've got the items you wanted."],
            man => [Mood.angry, "Those are banknotes! I can't use those!"],
        ]);
        return true;
    }
    if (carried < favour.left) {
        await speaks(player, npc, [
            player => [Mood.happy, "I've got some of the stuff you wanted."],
            leadTo(() => {
                favour.left -= takes(player, key, favour.left - 1);
                return [man => [Mood.happy, 'Ahh, you are very kind.'], player => [Mood.neutral, "I'll come back when I've got the rest."]];
            }),
        ]);
        return true;
    }
    if (!(await speaks(player, npc, [player => [Mood.happy, "I've got all the stuff you asked me to fetch."]]))) {
        return true;
    }
    if (!player.inventory.hasSpace()) {
        await speaks(player, npc, [man => [Mood.neutral, NO_SPACE]]);
        return true;
    }
    await pays(player, payer(npc), THINGS[key].isHard === true, () => {
        if (carriedOf(player, key) < favour.left) {
            throw new Error(`${player.username} no longer carries the ${favour.left} of ${key}`);
        }
        takes(player, key, favour.left);
        endsFavour(player);
    });
    return true;
};

/** For the monster's end: 280 to 300, both included (Ash, 23 September 2019). */
const SLEEPS_IN_PEACE = [280, 300] as const;
const tellsOfMonster = async (player: Player, npc: Npc): Promise<void> => {
    const isTold = await speaks(player, npc, [
        player => [Mood.happy, "I've killed a creature that was under your bed."],
        man => [Mood.happy, 'Ah, thank you very much! Now I shall be able to sleep in peace.'],
        man => [Mood.happy, 'Allow me to offer you an appropriate reward for your assistance...'],
    ]);
    if (isTold) {
        endsFavour(player);
        player.skills.hitpoints.addExp(randomBetween(...SLEEPS_IN_PEACE));
        await tellsOfExperience(player, 'hitpoints', 'The Wise Old Man waves his arms at you.');
    }
};

/** Whoever comes back with something for him speaks of that first: whether they did. */
export const comesBack = async (player: Player, npc: Npc): Promise<boolean> => {
    const favour = favourOf(player);
    if (favour?.kind === 'thing') {
        return bringsThings(player, npc, favour);
    }
    if (favour?.kind === 'monster' && favour.isBeaten) {
        await tellsOfMonster(player, npc);
        return true;
    }
    return false;
};

import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { GAUNTLETS, STEEL_GAUNTLETS, type Skill, carries, stateOf, update } from './stages';

/**
 * What each brother does for whoever has saved the family's honour: the steel gauntlets made better at his own craft, the first time for
 * nothing, and afterwards what another brother made of them changed to his, for a fee. The first is Lost City's (crest_caleb.rs2, crest_man.rs2
 * and crest_johnathon.rs2), which leaves the second out as younger than itself: 30 August 2005. tip.it's guide of 7 August 2006 has it: "Each
 * brother will charge you a fee for every time you change."
 */
const FEE = 25_000;

interface Brother {
    thanks: string;
    /** With the gauntlets carried, and without. */
    asks: string;
    asksWithout: string;
    /** Whose mood the first is asked in. */
    mood: string;
    offers: [string, string];
    yes: string;
    yesMood: string;
    no: string;
    noSaid: string;
    noMood: string;
    letsGo: string;
    makes: string;
    /** To his thanks, once they are his: Old School's. */
    smallTalk: string;
}

const Brothers: Record<Skill, Brother> = {
    cooking: {
        thanks: `I hear you brought the completed crest to my father. I must say, that was awfully impressive work.`,
        asks: `I believe your father mentioned you would be able to improve these gauntlets for me...`,
        asksWithout: `I believe your father mentioned you would be able to improve some gauntlets for me...`,
        mood: Mood.neutral,
        offers: [
            `Yes, that is correct. I can slightly alter these gauntlets to allow you some of my skill at preparing seafood by making them cooking gauntlets.`,
            `When you wear them you will burn lobsters, sharks and swordfish a lot less. It will be a permanent modification however, so make sure this is what you want.`,
        ],
        yes: `Yes, please do that for me.`,
        yesMood: Mood.neutral,
        no: `I'll see what your brothers have to offer first.`,
        noSaid: `I'll see what your brothers have to offer first.`,
        noMood: Mood.neutral,
        letsGo: `As you wish. Let me know if you change your mind.`,
        makes: `Caleb takes the gauntlets from you, pours some herbs and seasonings on them, bakes them on his range for a short time, then hands them back to you.`,
        smallTalk: `It was easy really.`,
    },
    goldsmithing: {
        thanks: `I have received word from my father of your assistance to our family in this matter. You have my thanks for restoring our honour.`,
        asks: `Your father mentioned that you could improve these gauntlets in some way for me...`,
        asksWithout: `Your father mentioned that you could improve some gauntlets for me.`,
        mood: Mood.quiz,
        offers: [
            `Indeed I can. In my long time searching for the 'perfect' gold I learned a lot about gold items. I can improve these gauntlets so that they provide more than normal.`,
            `experience when smithing gold. I can easily modify these for you.`,
        ],
        yes: `That sounds good, improve them for me.`,
        yesMood: Mood.neutral,
        no: `I think I'll check my other options with your brothers.`,
        noSaid: `I think I'll check my other options with your brothers before committing myself.`,
        noMood: Mood.confused,
        letsGo: `If you feel you really must consort with the likes of them. I await your decision.`,
        makes: `Avan takes your gauntlets, takes out a small hammer, and pounds them into a slightly new shape, then hands them back to you.`,
        smallTalk: `Not a problem.`,
    },
    chaos: {
        thanks: `Hello again. My family now considers you a hero.`,
        asks: `Your father tells me you can improve these gauntlets for me...`,
        asksWithout: `Your father told me you could improve some gauntlets for me.`,
        mood: Mood.quiz,
        offers: [
            `And right he is at that. Although my skill with Death Rune magiks was not great enough to defeat Chronozon, I am adequately skilled at Chaos Rune magiks.`,
            `If you give me your gauntlets I will bestow upon them some of my power, and make any bolt spells you wish to cast more effective.`,
        ],
        yes: `That sounds good to me.`,
        yesMood: Mood.happy,
        no: `I shall see what options your brothers can offer me first.`,
        noSaid: `I think I'll check my other options with your brothers before committing myself.`,
        noMood: Mood.confused,
        letsGo: `I doubt they will offer anything as useful as my magical boost, but as you wish.`,
        makes: `Johnathon takes your gauntlets from you, and begins a low chant over them. You see them begin to glow and sparkle, before he returns them to you.`,
        smallTalk: `Maybe because... I am.`,
    },
};

const THANKS_MOOD: Record<Skill, string> = { cooking: Mood.happy, goldsmithing: Mood.happy, chaos: Mood.neutral };

/** His own of whatever they are now. */
const makesThem = (player: Player, from: string, skill: Skill): void => {
    if (player.removeFirstItem(from) !== -1) {
        update(player, { gauntlets: skill });
        giveOrDrop(player, { itemId: gameId(GAUNTLETS[skill]), amount: 1 });
    }
};

const improves = (player: Player, skill: Skill): DialogueTree => {
    const his = Brothers[skill];
    if (!carries(player, STEEL_GAUNTLETS)) {
        return [player => [Mood.neutral, his.asksWithout], brother => [Mood.happy, `Bring them to me, and I'll see what I can do.`]];
    }
    return [
        player => [his.mood, his.asks],
        brother => [Mood.neutral, his.offers[0]],
        brother => [Mood.neutral, his.offers[1]],
        options => [
            his.yes,
            [
                player => [his.yesMood, skill === 'chaos' ? `That sounds good to me!` : his.yes],
                text => his.makes,
                execute(() => makesThem(player, STEEL_GAUNTLETS, skill)),
            ],
            his.no,
            [player => [his.noMood, his.noSaid], brother => [Mood.neutral, his.letsGo]],
        ],
    ];
};

/**
 * Asked for a change by whoever has had them made already.
 */
// UNVERIFIED (CQ-105): the fee and every word of it, Old School's of today; tip.it's guide of 7 August 2006 has only that there is a fee
const changes = (player: Player, skill: Skill): DialogueTree => {
    const held = Object.values(GAUNTLETS).find(key => key !== GAUNTLETS[skill] && carries(player, key));
    const answer: DialogueTree = held
        ? [
              brother => [Mood.neutral, `Yes certainly, though it will cost you 25,000 coins.`],
              ...(coinsHeld(player) < FEE
                  ? [player => [Mood.sad, `Oh, right.`]]
                  : [
                        options => [
                            `Great thanks!`,
                            [
                                player => [Mood.happy, `Great thanks!`],
                                text => Brothers[skill].makes,
                                execute(() => {
                                    if (coinsHeld(player) >= FEE && carries(player, held)) {
                                        payCoins(player, FEE);
                                        makesThem(player, held, skill);
                                    }
                                }),
                            ],
                            `No that's okay thanks.`,
                            [player => [Mood.neutral, `No that's okay thanks.`]],
                        ],
                    ]),
          ]
        : [
              brother => [
                  Mood.neutral,
                  skill === 'cooking' && carries(player, GAUNTLETS[skill])
                      ? `Your gauntlets have already been treated with my potions.`
                      : `You don't have any gauntlets I can imbue.`,
              ],
          ];
    return [
        player => [Mood.neutral, Brothers[skill].smallTalk],
        brother => [Mood.neutral, `Yes well... Is there anything I can help you with?`],
        options => [
            `Can you change my gauntlets for me?`,
            [player => [Mood.quiz, `Can you change my gauntlets for me?`], ...answer],
            `No thanks.`,
            [player => [Mood.neutral, `No thanks.`]],
        ],
    ];
};

/** What a brother says once the quest is done. */
export const talkAfterwards = async (player: Player, npc: Npc, skill: Skill): Promise<void> => {
    await dialogue(
        [player, { npc, key: 'brother' }],
        [
            brother => [THANKS_MOOD[skill], Brothers[skill].thanks],
            ...(stateOf(player).gauntlets ? changes(player, skill) : improves(player, skill)),
        ],
    );
};

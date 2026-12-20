import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Oracle, dragonquest, gettingMapParts, stateOf, updateState } from './stages';

/**
 * The Oracle on Ice Mountain: 2004scape's oracle.rs2. To one looking for the map to Crandor she gives the rhyme
 * of the four things that open the door beneath the mountain; otherwise one of her thirty sayings. Her
 * treasure-trail challenge is members' content and left out.
 */

/** Her sayings, one at random (random(30)), each with its face. */
export const SAYINGS: [keyof typeof Mood, string][] = [
    ['neutral', `Capes are always in fashion!`],
    ['neutral', `The light at the end of the tunnel is the demon-infested lava pit.`],
    ['neutral', `Beware the cabbage: it is both green AND leafy.`],
    ['neutral', `They say that ham does not mix well with other kinds of meat.`],
    ['neutral', `A woodchuck does not chuck wood.`],
    ['sad', `No. I'm not in the mood.`],
    ['neutral', `It's not you; it's me.`],
    ['neutral', `Too many cooks spoil the anchovy pizza.`],
    ['neutral', `The God Wars are over...as long as the thing they were fighting over remains hidden.`],
    ['neutral', `He who uses the power of custard mixes it with his tears.`],
    ['neutral', `Nothing like a tasty fish.`],
    ['neutral', `Don't judge a book by its cover - judge it on its' grammar and, punctuation.`],
    ['happy', `Yes, I can. But I'm not going to.`],
    ['neutral', `A bird in the hand can make a tasty snack.`],
    ['neutral', `Pies...they're great, aren't they?`],
    ['neutral', `Who guards the guardsmen?`],
    ['neutral', `The great snake of Guthix guards more than she knows.`],
    ['shifty', `Do not fear the dragons...fear their kin.`],
    ['neutral', `Everyone you know will one day be dead.`],
    ['neutral', `If a tree falls in the forest and no one is around, then nobody gets woodcutting exp.`],
    ['neutral', `Sometimes you get lucky, sometimes you don't.`],
    ['neutral', `The chicken came before the egg.`],
    ['neutral', `Is it time to wake up? I am not sure...`],
    ['neutral', `When in Asgarnia, do as the Asgarnians do.`],
    ['neutral', `An answer is unimportant; it is the question that matters.`],
    ['neutral', `The goblins will never make up their minds on their own.`],
    ['neutral', `Jas left a stone behind.`],
    ['neutral', `Many secrets are buried under this land.`],
    ['neutral', `There are no crisps at the party.`],
    ['neutral', `Help wanted? Enquire within.`],
];

const wisdom = (): DialogueTree => {
    const [mood, saying] = SAYINGS[randomBetween(0, SAYINGS.length - 1)];
    return [player => [Mood.quiz, `Can you impart your wise knowledge to me, O Oracle?`], oracle => [Mood[mood], saying]];
};

const seekMapPiece = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I seek a piece of the map to the island of Crandor.`],
    execute(() => updateState(player, { oracle: Math.max(stateOf(player).oracle, Oracle.spokenToOracle) })),
    oracle => [
        Mood.neutral,
        `The map's behind a door below,\nbut entering is rather tough.\nThis is what you need to know:\nYou must use the following stuff.`,
    ],
    oracle => [
        Mood.neutral,
        `First, a drink used by a mage.\nNext, some worm string, changed to sheet.\nThen, a small crustacean cage.\nLast, a bowl that's not seen heat.`,
    ],
];

export const talkToOracle: npcInteractionActionHandler = async ({ player, npc }) => {
    const asking = gettingMapParts(dragonquest(player)) && stateOf(player).oracle >= Oracle.knowsAboutOracle;
    await dialogue(
        [player, { npc, key: 'oracle' }],
        asking
            ? [
                  options => [
                      `I seek a piece of the map to the island of Crandor.`,
                      seekMapPiece(player),
                      `Can you impart your wise knowledge to me, O Oracle?`,
                      wisdom(),
                  ],
              ]
            : wisdom(),
    );
};

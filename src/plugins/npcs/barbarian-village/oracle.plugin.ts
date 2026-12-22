import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The Oracle of Ice Mountain, who has thirty answers to one question. The words are the OSRS wiki's Transcript:Oracle (rev
 * 15094804), the moods and the wording of the one on Woodcutting (from an older picture) Lost City 377's oracle.rs2. Her
 * map piece is Dragon Slayer's, her challenge scroll the treasure trails'.
 */
const ANSWERS: [(typeof Mood)[keyof typeof Mood], string][] = [
    [Mood.neutral, `Capes are always in fashion!`],
    [Mood.neutral, `The light at the end of the tunnel is the demon-infested lava pit.`],
    [Mood.neutral, `Beware the cabbage: it is both green AND leafy.`],
    [Mood.neutral, `They say that ham does not mix well with other kinds of meat.`],
    [Mood.neutral, `A woodchuck does not chuck wood.`],
    [Mood.sad, `No. I'm not in the mood.`],
    [Mood.neutral, `It's not you; it's me.`],
    [Mood.neutral, `Too many cooks spoil the anchovy pizza.`],
    [Mood.neutral, `The God Wars are over...as long as the thing they were fighting over remains hidden.`],
    [Mood.neutral, `He who uses the power of custard mixes it with his tears.`],
    [Mood.neutral, `Nothing like a tasty fish.`],
    [Mood.neutral, `Don't judge a book by its cover - judge it on its' grammar and, punctuation.`],
    [Mood.happy, `Yes, I can. But I'm not going to.`],
    [Mood.neutral, `A bird in the hand can make a tasty snack.`],
    [Mood.neutral, `Pies...they're great, aren't they?`],
    [Mood.neutral, `Who guards the guardsmen?`],
    [Mood.neutral, `The great snake of Guthix guards more than she knows.`],
    [Mood.shifty, `Do not fear the dragons...fear their kin.`],
    [Mood.neutral, `Everyone you know will one day be dead.`],
    [Mood.neutral, `If a tree falls in the forest and no one is around, then nobody gets woodcutting exp.`],
    [Mood.neutral, `Sometimes you get lucky, sometimes you don't.`],
    [Mood.neutral, `The chicken came before the egg.`],
    [Mood.neutral, `Is it time to wake up? I am not sure...`],
    [Mood.neutral, `When in Asgarnia, do as the Asgarnians do.`],
    [Mood.neutral, `An answer is unimportant; it is the question that matters.`],
    [Mood.neutral, `The goblins will never make up their minds on their own.`],
    [Mood.neutral, `Jas left a stone behind.`],
    [Mood.neutral, `Many secrets are buried under this land.`],
    [Mood.neutral, `There are no crisps at the party.`],
    [Mood.neutral, `Help wanted? Enquire within.`],
];

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const answer = ANSWERS[randomBetween(0, ANSWERS.length - 1)];
    await dialogue(
        [player, { npc, key: 'oracle' }],
        [player => [Mood.quiz, `Can you impart your wise knowledge to me, O Oracle?`], oracle => answer],
    );
};

export default {
    pluginId: 'rs:oracle',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:oracle', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};

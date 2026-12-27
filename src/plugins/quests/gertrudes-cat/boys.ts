import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { Stage, reach, stageOf } from './stages';

/**
 * Shilop and Wilough on Varrock's square: quest_fluffs.rs2's fluffs_boy, whichever of them is asked, with the other where he is near enough to put
 * a word in. Old School's transcript has the same words.
 */
export const SHILOP = 'rs:varrock_shilop';
export const WILOUGH = 'rs:varrock_wilough';
const NEAR = 3;
const PRICE = 100;
const COINS = 'rs:coins';

const brotherOf = (boy: Npc): Npc | undefined =>
    activeWorld
        .findNearbyNpcs(boy.position, NEAR * 2 + 1, boy.instance.instanceId)
        .find(
            npc => npc.key === (boy.key === WILOUGH ? SHILOP : WILOUGH) && hasLineOfSight(boy.position, npc.position, 1, 1, boy.instance),
        );

type Answer = 'threat' | 'price' | 'never' | undefined;
const WAYS: readonly (readonly [string, Answer])[] = [
    ['Tell me sonny, or I will hurt you.', 'threat'],
    ['What will make you tell me?', 'price'],
    ["Well never mind, it's Fluffs' loss.", 'never'],
];

export const talkToBoy: npcInteractionActionHandler = async ({ player, npc }) => {
    const brother = brotherOf(npc);
    const says = (tree: DialogueTree): Promise<boolean> =>
        dialogue([player, { npc, key: 'boy' }, ...(brother ? [{ npc: brother, key: 'brother' }] : [])], tree);
    const stage = stageOf(player);
    if (stage === Stage.notStarted) {
        await says([
            player => [Mood.happy, 'Hello youngster!'],
            ...((brother
                ? [boy => [Mood.bored, "We don't talk to strange old people."], brother => [Mood.bored, "No we don't!"]]
                : [boy => [Mood.bored, "I don't talk to strange old people."]]) as DialogueTree),
            player => [Mood.angry, 'Hey who you calling old?! And strange?!'],
        ]);
    } else if (stage === Stage.started) {
        await helps(player, says, !!brother);
    } else if (stage === Stage.paidBoy) {
        await says([
            player => [Mood.neutral, 'Where did you say you saw Fluffs?'],
            boy => [
                Mood.neutral,
                "Weren't you listening? I saw the flea bag in the old lumber mill just north east of here. Just walk past the Jolly Boar Inn and you should find it.",
            ],
        ]);
    } else {
        await says([
            player => [Mood.happy, 'Hello again.'],
            boy => [Mood.angry, "You think you're tough do you?"],
            player => [Mood.shock, 'Pardon?'],
            boy => [Mood.angry, 'I can beat anyone up!'],
            ...((brother ? [brother => [Mood.angry, 'He can you know!']] : []) as DialogueTree),
            player => [Mood.bored, 'Really?'],
            text => "The boy begins to jump around with his fists up. You decide it's best not to kill him just yet.",
        ]);
    }
};

const helps = async (player: Player, says: (tree: DialogueTree) => Promise<boolean>, areTwo: boolean): Promise<void> => {
    let way: Answer;
    const isHeard = await says([
        player => [Mood.neutral, "Hello there, I've been looking for you."],
        boy => [Mood.confused, "I didn't mean to take it! I just forgot to pay."],
        player => [Mood.confused, "What? I'm trying to help your mum find Fluffs."],
        ...((areTwo
            ? [
                  brother => [
                      Mood.neutral,
                      "I might be able to help. Fluffs followed me to our secret play area and I haven't seen her since.",
                  ],
                  player => [Mood.quiz, 'Where is this play area?'],
                  brother => [Mood.neutral, "If I told you that, it wouldn't be a secret."],
              ]
            : [
                  boy => [
                      Mood.neutral,
                      "Ohh...well, in that case I might be able to help. Fluffs followed me to my secret play area, I haven't seen her since.",
                  ],
                  player => [Mood.quiz, 'Where is this play area?'],
                  boy => [Mood.neutral, "If I told you that, it wouldn't be a secret."],
              ]) as DialogueTree),
        options => WAYS.flatMap(([line, answer]) => [line, [execute(() => (way = answer))]]),
    ]);
    if (!isHeard) {
        return;
    }
    if (way === 'threat') {
        await says([
            player => [Mood.angry, 'Tell me sonny, or I will hurt you.'],
            ...((areTwo
                ? [
                      brother => [Mood.scared, "W..wh..what?! Y..you wouldn't! A young lad like me!"],
                      boy => [Mood.angry, "If you want to hurt my brother you'll first have to get by me!"],
                  ]
                : [
                      boy => [
                          Mood.scared,
                          "W..wh..what?! Y..you wouldn't! A young lad like me! I'd have you behind bars before nightfall!",
                      ],
                  ]) as DialogueTree),
            text => "You decide it's best not to hurt the boy.",
        ]);
    } else if (way === 'never') {
        await says([
            player => [Mood.bored, "Well, never mind, it's Fluffs' loss."],
            ...((areTwo
                ? [brother => [Mood.bored, "I'm sure my mum will get over it."]]
                : [boy => [Mood.bored, "I'm sure my mum will get over it."]]) as DialogueTree),
        ]);
    } else if (way === 'price') {
        await haggles(player, says, areTwo);
    }
};

const haggles = async (player: Player, says: (tree: DialogueTree) => Promise<boolean>, areTwo: boolean): Promise<void> => {
    let pays: boolean | undefined;
    await says([
        player => [Mood.quiz, 'What will make you tell me?'],
        ...((areTwo
            ? [
                  brother => [Mood.neutral, 'Well...now you ask, I am a bit short on cash.'],
                  player => [Mood.bored, 'How much?'],
                  brother => [Mood.happy, '10 coins.'],
                  boy => [Mood.angry, '10 coins?!'],
                  boy => [Mood.shifty, "I'll handle this."],
              ]
            : [
                  boy => [Mood.neutral, 'Well...now you ask, I am a bit short on cash.'],
                  player => [Mood.bored, 'How much?'],
              ]) as DialogueTree),
        boy => [Mood.happy, '100 coins should cover it.'],
        player => [Mood.angry, '100 coins! Why should I pay you?'],
        ...((areTwo
            ? [boy => [Mood.neutral, "You shouldn't, but we won't help otherwise. We never liked that cat anyway, so what do you say?"]]
            : [
                  boy => [Mood.neutral, "You shouldn't, but I won't help otherwise. I never liked that cat anyway, so what do you say?"],
              ]) as DialogueTree),
        options => ["I'm not paying you a penny.", [execute(() => (pays = false))], "Okay then, I'll pay.", [execute(() => (pays = true))]],
    ]);
    if (pays === undefined) {
        return;
    }
    if (!pays) {
        await says([
            player => [Mood.angry, "I'm not paying you a penny."],
            boy => [Mood.neutral, "Okay then, I'll find another way to make money."],
        ]);
        return;
    }
    if (!(await says([player => [Mood.neutral, "Okay then, I'll pay."]]))) {
        return;
    }
    if (coinsHeld(player) < PRICE) {
        await says([player => [Mood.neutral, "But I'll have to get some money first."], boy => [Mood.neutral, "I'll be waiting."]]);
        return;
    }
    // Paid and told in one: whoever walks away from the rest knows where to go
    payCoins(player, PRICE);
    reach(player, Stage.paidBoy);
    await says([
        item => [COINS, 'You give the lad 100 coins.'],
        player => [Mood.neutral, 'There you go, now where did you see Fluffs ?'],
        ...((areTwo
            ? [
                  brother => [
                      Mood.neutral,
                      'We play at an abandoned lumber mill to the north east. Just beyond the Jolly Boar Inn. I saw Fluffs running around in there.',
                  ],
              ]
            : [
                  boy => [
                      Mood.neutral,
                      'I play at an abandoned lumber mill to the north east. Just beyond the Jolly Boar Inn. I saw Fluffs running around in there.',
                  ],
              ]) as DialogueTree),
        player => [Mood.neutral, 'Anything else?'],
        boy => [Mood.neutral, "Well, you'll have to find the broken fence to get in. I'm sure you can manage that."],
    ]);
};

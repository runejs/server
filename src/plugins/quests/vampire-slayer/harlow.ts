import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { BEER, QUEST_ID, STAKE, Stage, carries, stageOf } from './stages';

/**
 * Dr Harlow in the Blue Moon Inn: 2004scape's harlow.rs2, which recording 3275 matches line for line after the rework
 * (only the inn changed), with 2009scape's "Morgan needs your help!" as the recording has it. Each talk past Morgan's
 * asks for a beer again; a player who brings one hears about the stake, and gets one unless they have one already.
 *
 * UNVERIFIED (ST-3): that he refuses one whose stake is in the bank, too: both games, so of August 2007, the words Old School's from before it rewrote
 * the quest. Lost City 377 looks in the pack alone.
 */
/** The player hands the beer over (Jagex's vampireslayer_give_beer), as the box shows it. */
const GIVE_BEER_ANIMATION = 3116;

const declined: DialogueTree = [player => [Mood.neutral, `No, you've had enough.`]];

const morganNeedsHelp = (player: Player): DialogueTree => [
    options => [
        `No, you've had enough.`,
        declined,
        `Morgan needs your help!`,
        [
            player => [Mood.shock, `Morgan needs your help!`],
            harlow => [Mood.confused, `Morgan you shhay..?`],
            player => [Mood.quiz, `His village is being terrorised by a vampire! He told me to ask you about how I can stop it.`],
            harlow => [Mood.confused, `Buy me a beer... then I'll teash you what you need to know...`],
            player => [Mood.shock, `But this is your friend Morgan we're talking about!`],
            harlow => [Mood.confused, `Buy ush a drink anyway...`],
            execute(() => player.setQuestProgress(QUEST_ID, Stage.spokenToHarlow)),
        ],
    ],
];

const howToKill = (player: Player): DialogueTree => {
    const isCarried = carries(player, STAKE);
    return [
        player => [Mood.happy, `Here you go.`],
        execute(() => {
            player.removeFirstItem(BEER);
            player.playAnimation(GIVE_BEER_ANIMATION);
        }),
        item => [BEER, `You give a beer to Dr Harlow.`],
        harlow => [Mood.confused, `Cheersh matey...`],
        player => [Mood.quiz, `So tell me how to kill vampires then.`],
        harlow => [Mood.confused, `Yesh Yesh vampires, I was very good at killing em once...`],
        text => `Dr Harlow appears to sober up slightly.`,
        ...(isCarried || player.bank.has(STAKE)
            ? [
                  harlow => [
                      Mood.quiz,
                      `Don't forget to take your stake with you, otherwise he'll just regenerate. Yes, you must have a stake to finish it off... I'd give you a stake but you've ${isCarried ? 'got one in your inventory' : 'already got one stored somewhere'}.`,
                  ],
              ]
            : [
                  // "gonna to", as he has it on a film of 30 September 2006 (JmlR1NcDkGI, 1:12)
                  harlow => [
                      Mood.quiz,
                      `Well you're gonna to need a stake, otherwise he'll just regenerate. Yes, you must have a stake to finish it off... I just happen to have one with me.`,
                  ],
                  execute(() => giveOrDrop(player, { itemId: gameId(STAKE), amount: 1 })),
                  item => [STAKE, `Dr Harlow hands you a stake.`],
              ]),
        execute(() => player.setQuestProgress(QUEST_ID, Stage.toldHowToKill)),
        harlow => [
            Mood.neutral,
            `You'll need a hammer as well, to drive it in properly, your everyday general store hammer will do. One last thing... It's wise to carry garlic with you, vampires are somewhat weakened if they can smell garlic. Morgan`,
        ],
        harlow => [Mood.neutral, `always liked garlic, you should try his house. But remember, a vampire is still a dangerous foe!`],
        player => [Mood.happy, `Thank you very much!`],
    ];
};

const buyMeABeer = (player: Player): DialogueTree => {
    const fetchOne: DialogueTree = carries(player, BEER) ? howToKill(player) : [player => [Mood.quiz, `I'll just go and buy one.`]];
    if (!carries(player, STAKE)) {
        return fetchOne;
    }
    // With a stake already, he has to be humoured first
    return [options => [`No, you've had enough.`, declined, `Ok mate.`, [player => [Mood.happy, `Ok mate.`], ...fetchOne]]];
};

export const talkToHarlow: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    let rest: DialogueTree;
    if (stage === Stage.started) {
        rest = morganNeedsHelp(player);
    } else if (stage === Stage.spokenToHarlow || stage === Stage.toldHowToKill) {
        rest = buyMeABeer(player);
    } else {
        rest = [player => [Mood.neutral, `I think you've had enough.`]];
    }
    await dialogue([player, { npc, key: 'harlow' }], [harlow => [Mood.confused, `Buy me a drrink pleassh...`], ...rest]);
};

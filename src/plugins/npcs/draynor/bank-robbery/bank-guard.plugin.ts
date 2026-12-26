import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import { playCutscene } from '@engine/world/actor/player/cutscene/runner';
import type { Player } from '@engine/world/actor/player/player';
import { type GoTo, type Parts, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { hasConfession, hasWatchedTape, hearOfRobbery, knowsOfRobbery, watchedTape } from './robbery-state';
import { robberyTape } from './tape';

/**
 * The guard by the mended wall of Draynor's bank, who tells of the robbery and shows its recording: free the first time, for
 * 50 coins after (23 August 2005). His first talk, its faces, and when he counts the player as told and as having watched are
 * OSRS recording 321's; the talk of who has watched is on a film of 20 November 2006 (Er2y_i9yTYw) as far as the 50 coins,
 * and the rest is the OSRS wiki's Transcript:Bank guard (rev 14395608), whose words are the recording's wherever both have
 * them. The Wise Old Man owns up to it when he is asked about his telescope (telescope.plugin.ts).
 */
// UNVERIFIED (MT-38): the faces of the lines only the transcript has, and the title over the choice to pay from the bank,
// which is the film's for coins in hand. A recording of each would settle them.
const PRICE = 50;
const MENU = 'What would you like to say?';
const PAY_TITLE = `Pay ${PRICE} gp to see the recording again?`;

type Part = 'menu' | 'told' | 'again' | 'wall' | 'story' | 'orb' | 'recording' | 'robber' | 'familiar' | 'pay' | 'bothering' | 'nothing';

/** How the talk ended, when it ends with the tape: what is to be paid for it, and from where. */
interface Showing {
    payFrom: 'free' | 'pack' | 'bank';
}

const talk = async (player: Player, npc: Parameters<npcInteractionActionHandler>[0]['npc']): Promise<Showing | null> => {
    let showing: Showing | null = null;
    const show = (payFrom: Showing['payFrom']) => execute(() => (showing = { payFrom }));

    const seeRecording = (goTo: GoTo<Part>) => [`Can I see the recording?`, [goTo('recording')]];
    const askAboutWall = (goTo: GoTo<Part>) => [`That wall doesn't look very good.`, [goTo('wall')]];
    const stopBothering = (goTo: GoTo<Part>) => [`Alright, I'll stop bothering you now.`, [goTo('bothering')]];
    const wantNothing = (goTo: GoTo<Part>) => [`Sorry, I don't want anything.`, [goTo('nothing')]];
    const maybeAnotherDay = [
        `Thanks, maybe another day.`,
        [player => [Mood.neutral, `Thanks, maybe another day.`], guard => [Mood.neutral, `Ok.`]],
    ];

    const parts: Parts<Part> = {
        menu: goTo => [
            guard => [Mood.neutral, `Yes?`],
            options =>
                titled(MENU, [
                    `Can I deposit my stuff here?`,
                    [
                        player => [Mood.quiz, `Hello. Can I deposit my stuff here?`],
                        guard => [Mood.neutral, `No. I'm a security guard, not a bank clerk.`],
                        options => titled(MENU, [...askAboutWall(goTo), ...stopBothering(goTo)]),
                    ],
                    ...askAboutWall(goTo),
                    ...wantNothing(goTo),
                ]),
        ],
        told: goTo => [
            guard => [Mood.neutral, `Yes?`],
            player => [Mood.quiz, `Do you have any idea who robbed the bank yet?`],
            goTo('orb'),
        ],
        again: goTo => [
            guard => [Mood.neutral, `Yes?`],
            options =>
                titled(MENU, [
                    `The robber in the recording looked familiar.`,
                    [goTo('familiar')],
                    `Can I see that recording again, please?`,
                    [goTo('pay')],
                    ...wantNothing(goTo),
                ]),
        ],
        wall: goTo => [
            player => [Mood.quiz, `That wall doesn't look very good.`],
            guard => [Mood.neutral, `No, it doesn't.`],
            options => titled(MENU, [`Are you going to tell me what happened?`, [goTo('story')], ...stopBothering(goTo)]),
        ],
        story: goTo => [
            player => [Mood.quiz, `Are you going to tell me what happened?`],
            guard => [Mood.neutral, `I could do.`],
            player => [Mood.happy, `Ok, go on!`],
            execute(() => hearOfRobbery(player)),
            guard => [Mood.neutral, `Someone smashed the wall when they were robbing the bank.`],
            player => [Mood.shock, `Someone's robbed the bank?`],
            guard => [Mood.neutral, `Yes.`],
            player => [Mood.shock, `But... was anyone hurt? Did they get anything valuable?`],
            guard => [Mood.neutral, `Yes, but we were able to get more staff and mend the wall easily enough.`],
            guard => [Mood.neutral, `The Bank has already replaced all the stolen items that belonged to customers.`],
            player => [Mood.shock, `Oh, good... but the bank staff got hurt?`],
            guard => [Mood.neutral, `Yes, but the new ones are just as good.`],
            player => [Mood.neutral, `You're not very nice, are you?`],
            guard => [Mood.neutral, `No-one's expecting me to be nice.`],
            player => [Mood.confused, `Anyway... So, someone's robbed the bank?`],
            guard => [Mood.neutral, `Yes.`],
            player => [Mood.quiz, `Do you know who did it?`],
            goTo('orb'),
        ],
        orb: goTo => [
            guard => [
                Mood.neutral,
                `We are fairly sure we know who the robber was. The security recording was damaged in the attack, but it still shows his face clearly enough.`,
            ],
            player => [Mood.quiz, `You've got a security recording?`],
            guard => [Mood.neutral, `Yes. Our insurers insisted that we install a magical scrying orb.`],
            options => titled(MENU, [...seeRecording(goTo), `So who was the robber?`, [goTo('robber')]]),
        ],
        recording: () => [
            player => [Mood.happy, `Can I see the recording?`],
            guard => [Mood.neutral, `I suppose so. But it's quite long.`],
            options =>
                titled('Would you like to see the recording?', [
                    `That's ok, show me the recording.`,
                    [
                        player => [Mood.happy, `That's ok, show me the recording.`],
                        guard => [
                            Mood.neutral,
                            `Alright... The bank's magical playback device will feed the recorded images into your mind. Just shut your eyes.`,
                        ],
                        show('free'),
                    ],
                    ...maybeAnotherDay,
                ]),
        ],
        robber: goTo => [
            player => [Mood.quiz, `So who was the robber?`],
            guard => [Mood.neutral, `I can't disclose that information.`],
            options => titled(MENU, [...seeRecording(goTo), ...stopBothering(goTo)]),
        ],
        familiar: () => [
            player => [Mood.neutral, `The robber in the recording looked familiar.`],
            guard => [Mood.quiz, `Oh, you recognised him too?`],
            ...(hasConfession(player)
                ? [
                      player => [Mood.neutral, `Yes, and he's admitted that he did the robbery!`],
                      guard => [Mood.neutral, `The amount of evidence against him makes that almost unnecessary.`],
                  ]
                : [
                      player => [Mood.neutral, `Yes, and I can tell you where he lives.`],
                      guard => [Mood.neutral, `Thanks, but we already know where to find our suspect.`],
                  ]),
            player => [Mood.quiz, `So are you going to have him arrested?`],
            guard => [Mood.neutral, `We're certainly keeping an eye on him. I'm afraid I can't give you any more details about the case.`],
            player => [Mood.neutral, `Fair enough.`],
        ],
        pay: () => [
            player => [Mood.quiz, `Can I see that recording again, please?`],
            guard => [Mood.neutral, `I'd like you to pay me ${PRICE} gp first.`],
            ...(coinsHeld(player) >= PRICE
                ? [
                      options =>
                          titled(PAY_TITLE, [
                              `Ok, here's ${PRICE} gp.`,
                              [player => [Mood.neutral, `Ok, here's ${PRICE} gp.`], show('pack')],
                              ...maybeAnotherDay,
                          ]),
                  ]
                : player.bank.amount(gameId('rs:coins')) >= PRICE
                  ? [
                        player => [Mood.sad, `I'm not carrying that much.`],
                        guard => [Mood.neutral, `As a bank employee, I suppose I could take the money directly from your bank account.`],
                        options =>
                            titled(PAY_TITLE, [
                                `Ok, you can take ${PRICE} gp from my bank account.`,
                                [player => [Mood.neutral, `Ok, you can take ${PRICE} gp from my bank account.`], show('bank')],
                                ...maybeAnotherDay,
                            ]),
                    ]
                  : [player => [Mood.sad, `I'm not carrying that much.`], guard => [Mood.neutral, `Oh well, maybe another day.`]]),
        ],
        bothering: () => [
            player => [Mood.neutral, `Alright, I'll stop bothering you now.`],
            guard => [Mood.neutral, `Good day, ${player.appearance.gender === 0 ? 'sir' : `ma'am`}.`],
        ],
        nothing: () => [player => [Mood.neutral, `Sorry, I don't want anything.`], guard => [Mood.neutral, `Ok.`]],
    };
    const start = hasWatchedTape(player) ? 'again' : knowsOfRobbery(player) ? 'told' : 'menu';
    const finished = await converse([player, { npc, key: 'guard' }], parts, start);
    return finished ? showing : null;
};

const talkToGuard: npcInteractionActionHandler = async ({ player, npc }) => {
    const showing = await talk(player, npc);
    if (!showing) {
        return;
    }
    if (showing.payFrom !== 'free') {
        payCoins(player, PRICE, showing.payFrom === 'bank' ? player.bank : player.inventory);
    }
    // As recorded: from the moment the eyes close, whether or not the player sees it to the end
    watchedTape(player);
    if ((await playCutscene(player, robberyTape(random))) === 'finished') {
        await dialogue([player], [text => `End of recording.`]);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:draynor_bank_guard',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:bank_guard',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkToGuard,
        },
    ],
};

export default plugin;

import { type NpcInteractionAction, PASS } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc } from '@engine/world/actor/util';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, takeExactly } from '@plugins/travel/fare';
import { GUARDS, MERCENARIES, locksUp, nearest, setsMenOn } from './guards';
import { type Bet, COINS, Stage, isDone, stageOf, stateOf, update } from './stages';
import { comesTo, talks } from './talk';

/**
 * The four mercenaries about their captain: mercenary.rs2. They sell what they know for five coins, and take bets on him.
 *
 * UNVERIFIED (MF-201 e): what they want for his body from whoever has not bet is Lost City's alone. A film of it would settle it.
 */
const BRIBE = 5;
const BETS: Bet[] = [5, 10, 15, 20];
const PAYS: Record<Bet, number> = { 5: 6, 10: 12, 15: 19, 20: 30 };

const asksOfAna = (player: Player, answer: (player: Player) => DialogueTree) =>
    stageOf(player) >= Stage.started ? [`I'm looking for a woman called Ana, have you seen her?`, [leadTo(answer)]] : [];
const bets = (player: Player, coins: Bet): DialogueTree => [
    player => [Mood.neutral, `I'll bet ${coins} gold that I win.`],
    ...(coinsHeld(player) < coins
        ? [mercenary => [Mood.angry, `Huh! It looks like you're betting with money you don't have.`]]
        : [
              mercenary => [Mood.neutral, `Great, I'll take that bet.`],
              execute(() => {
                  takeExactly(player, [COINS, coins]);
                  update(player, { bet: coins });
              }),
              item => [COINS, `You hand over ${coins} gold coins.`],
              mercenary => [
                  Mood.happy,
                  `Okay, if you win, you'll get ${PAYS[coins]} gold back. Anyway, I have to get going, I do have work to do. <col=000080>-- The guard walks off. --</col>`,
              ],
          ]),
];

const okayThanks = (): DialogueTree => [player => [Mood.neutral, `Okay, thanks.`], mercenary => [Mood.neutral, `Yeah, whatever!`]];
const whatPlace = (): DialogueTree => [
    player => [Mood.neutral, `What is this place?`],
    mercenary => [Mood.neutral, `It's none of your business now get lost.`],
    options => [`Perhaps five gold coins will make it my business?`, [leadTo(myBusiness)], `Okay, thanks.`, [leadTo(okayThanks)]],
];
const myBusiness = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Perhaps five gold coins will make it my business?`],
    ...(coinsHeld(player) < BRIBE
        ? [
              mercenary => [
                  Mood.angry,
                  `Don't try to fool me, you don't have five gold coins! Before you try to bribe someone, make sure you have the money effendi!`,
              ],
              comesTo(player, () => setsMenOn(player)),
          ]
        : [
              execute(() => takeExactly(player, [COINS, BRIBE])),
              mercenary => [
                  Mood.happy,
                  `Well, it certainly will help... <col=000080>-- The guard takes the five gold coins. --</col> Now then, what did you want to know?`,
              ],
              options => [`What is this place?`, [leadTo(whatPlacePaid)], `What are you guarding?`, [leadTo(whatGuardedPaid)]],
          ]),
];
const whatGuarded = (): DialogueTree => [
    player => [Mood.neutral, `What are you guarding?`],
    mercenary => [Mood.neutral, `Get lost before I chop off your head!`],
    options => [`Okay, thanks.`, [leadTo(okayThanks)], `Perhaps these five gold coins will sweeten your mood?`, [leadTo(sweetens)]],
];
const sweetens = (player: Player): DialogueTree => [
    player => [Mood.shifty, `Perhaps these five gold coins will sweeten your mood?`],
    ...(coinsHeld(player) < BRIBE
        ? [
              mercenary => [
                  Mood.angry,
                  `Don't try to fool me, you don't have five gold coins! Before you try to bribe someone, make sure you have the money effendi!`,
              ],
              comesTo(player, () => setsMenOn(player)),
          ]
        : [
              mercenary => [Mood.happy, `Well, it certainly will help!`],
              item => ['rs:coins', `-- The guard takes the five gold coins. --`],
              execute(() => takeExactly(player, [COINS, BRIBE])),
              mercenary => [Mood.happy, `Now then, what did you want to know?`],
              options => [
                  `What is this place?`,
                  [leadTo(whatPlacePaid)],
                  `What are you guarding?`,
                  [leadTo(whatGuardedPaid)],
                  ...asksOfAna(player, seenAnaPaid),
              ],
          ]),
];
const seenAna = (): DialogueTree => [
    player => [Mood.neutral, `I'm looking for a woman called Ana, have you seen her?`],
    mercenary => [Mood.angry, `No, now get lost!`],
    options => [`Perhaps five gold coins will help you remember?`, [leadTo(remember)], `Okay, thanks.`, [leadTo(okayThanks)]],
];
const remember = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Perhaps five gold coins will help you remember?`],
    ...(coinsHeld(player) < BRIBE
        ? [
              mercenary => [
                  Mood.angry,
                  `Don't try to fool me, you don't have five gold coins! Before you try to bribe someone, make sure you have the money effendi!`,
              ],
              comesTo(player, () => setsMenOn(player)),
          ]
        : [
              mercenary => [Mood.happy, `Well, it certainly will help!`],
              item => ['rs:coins', `-- The guard takes the five gold coins. --`],
              execute(() => takeExactly(player, [COINS, BRIBE])),
              mercenary => [Mood.happy, `Now then, what did you want to know?`],
              options => [
                  `I'm looking for a woman called Ana, have you seen her?`,
                  [leadTo(seenAnaPaid)],
                  `What is this place?`,
                  [leadTo(whatPlacePaid)],
                  `What are you guarding?`,
                  [leadTo(whatGuardedPaid)],
              ],
          ]),
];
const whatPlacePaid = (): DialogueTree => [
    player => [Mood.neutral, `What is this place?`],
    mercenary => [
        Mood.happy,
        `It's just a mining camp. Prisoners are sent here from Al Kharid. They serve out their sentence by mining. Most prisoners will end their days here, surrounded by desert.`,
    ],
    player => [Mood.happy, `So you could almost say that they got their ... 'Just Desserts'`],
    mercenary => [Mood.bored, `You could say that... <col=000080>-- There is an awkward pause --</col>`],
    mercenary => [Mood.bored, `But it wouldn't be very funny.`],
    player => [Mood.confused, `When they talk about 'the silence of the desert', this must be what they mean.`],
    options => [`Can I take a look around the place?`, [leadTo(lookAround)], `Okay, thanks.`, [leadTo(okayThanks)]],
];
const whatGuardedPaid = (): DialogueTree => [
    player => [Mood.neutral, `What are you guarding?`],
    mercenary => [
        Mood.bored,
        `Well, if you have to know, we're making sure that no prisoners get out. <col=000080>-- The guard gives you a disapproving look. --</col> And to make sure that unauthorised people don't get in.`,
    ],
    mercenary => [
        Mood.bored,
        `<col=000080>-- The guard looks around nervously. --</col> You'd better go soon before the Captain orders us to kill you.`,
    ],
    options => [`Does the Captain order you to kill a lot of people?`, [leadTo(orderedToKill)], `Okay, thanks.`, [leadTo(okayThanks)]],
];
const seenAnaPaid = (): DialogueTree => [
    player => [Mood.neutral, `I'm looking for a woman called Ana, have you seen her?`],
    mercenary => [Mood.quiz, `Hmm, well, we get a lot of people in here. But not many women though... Saw one come in last week....`],
    mercenary => [Mood.quiz, `But I don't know if it's the woman you're looking for?`],
    options => [`What is this place?`, [leadTo(whatPlacePaid)], `What are you guarding?`, [leadTo(whatGuardedPaid)]],
];
const lookAround = (): DialogueTree => [
    player => [Mood.bored, `Can I take a look around the place?`],
    mercenary => [
        Mood.bored,
        `Not really. The Captain won't let you in the compound. He's the only one who has the key to the gate. And if you talk to him, he'll probably just order us to kill you. Unless...`,
    ],
    options => [`Does the Captain order you to kill a lot of people?`, [leadTo(orderedToKill)], `Unless what?`, [leadTo(unlessWhat)]],
];
const unlessWhat = (): DialogueTree => [
    player => [Mood.neutral, `Unless what?`],
    mercenary => [
        Mood.bored,
        `Unless he has a use for you. He's been trying to track down someone called 'Al Zaba Bhasim'. You could offer to catch him and that might put you in his good books?`,
    ],
    options => [`Where would I find this Al Zaba Bhasim?`, [leadTo(whereIsBhasim)], `Okay, thanks.`, [leadTo(okayThanks)]],
];
const whereIsBhasim = (): DialogueTree => [
    player => [Mood.neutral, `Where would I find this Al Zaba Bhasim?`],
    mercenary => [
        Mood.bored,
        `Well, he could be anywhere. He's a nomadic desert dweller. However, they say that he's frequently to be found to the west in the hospitality of the tenti's.`,
    ],
    options => [`The Tenti's, who are they?`, [leadTo(whoAreTentis)], `Okay, thanks.`, [leadTo(okayThanks)]],
];
const whoAreTentis = (): DialogueTree => [
    player => [Mood.neutral, `The Tenti's, who are they?`],
    mercenary => [
        Mood.bored,
        `Well, we're not really sure what their proper name is. But they live in tents so we call them the 'Tenti's'.`,
    ],
    options => [`Okay, thanks.`, [leadTo(okayThanks)], `Is Al Zaba Bhasim very tough?`, [leadTo(isBhasimTough)]],
];
const isBhasimTough = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Is Al Zaba Bhasim very tough?`],
    mercenary => [
        Mood.bored,
        `Well, I'm not sure, but by all accounts, he is a slippery fellow. The Captain has been trying to capture him for years. A bit of a waste of time if you ask me. Anyway, I have to get going, I do have work to do.`,
    ],
    execute(() => player.sendMessage('The guard walks off.')),
];
const orderedToKill = (): DialogueTree => [
    player => [Mood.neutral, `Does the Captain order you to kill a lot of people?`],
    mercenary => [Mood.bored, `<col=000080>-- The guard snorts. --</col>\n*Snort*\nJust about anyone who talks to him.`],
    mercenary => [
        Mood.bored,
        `Unless he has a use for you, he'll probably just order us to kill you. And it's such a horrible job cleaning up the mess afterwards.`,
    ],
    options => [`Not to mention the senseless waste of human life.`, [leadTo(wasteOfLife)], `Okay, thanks.`, [leadTo(okayThanks)]],
];
const wasteOfLife = (): DialogueTree => [
    player => [Mood.sad, `Not to mention the senseless waste of human life.`],
    mercenary => [Mood.sad, `Huh? Them's your words, not mine.`],
    options => [`It doesn't sound as if you respect your Captain much.`, [leadTo(respectCaptain)], `Okay, thanks.`, [leadTo(okayThanks)]],
];
const respectCaptain = (): DialogueTree => [
    player => [Mood.neutral, `It doesn't sound as if you respect your Captain much.`],
    text => `-- The guard looks around conspiratorially. --`,
    mercenary => [
        Mood.bored,
        `Well, to be honest. We think he's not exactly as brave as he makes out. But we have to follow his orders. If someone called him a coward, or managed to trick him into a one-on-one duel many of us bet that he'd be beaten.`,
    ],
    player => [Mood.quiz, `And how could I trick him into a one-on-one duel?`],
    mercenary => [
        Mood.bored,
        `Like all cowards, he likes to be made to feel important. If anyone insults him outright, he just gets us to do his dirty work. However, if he thinks he's better than you, if you compliment him, he may feel that he can defeat you. And if he initiated a duel, all the men agreed that they wouldn't intervene. We think he'd be slaughtered in double quick time.`,
    ],
    options => [`Can I have a bet on that?`, [leadTo(betOnThat)], `Okay, thanks.`, [leadTo(okayThanks)]],
];
const betOnThat = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Can I have a bet on that?`],
    ...(stateOf(player).bet
        ? [
              mercenary => [
                  Mood.bored,
                  `Sorry, we've already taken your bet, wouldn't want any cheating now. Anyway, I have to get back to work. See ya around...`,
              ],
          ]
        : [
              mercenary => [
                  Mood.bored,
                  `Well, if you think you stand a chance, sure. But remember, if he gives us an order, we have to obey.`,
              ],
              options => [
                  ...BETS.flatMap(coins => [`I'll bet ${coins} gold that I win.`, bets(player, coins)]),
                  `Okay, thanks.`,
                  [leadTo(okayThanks)],
              ],
          ]),
];
const givesFifteen = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I'll give you 15, that's all you're gettin'`],
    ...(coinsHeld(player) < 15
        ? [
              mercenary => [Mood.angry, `You don't have the gold and now we're gonna teach you a lesson.`],
              comesTo(player, () => setsMenOn(player)),
          ]
        : [
              execute(() => {
                  takeExactly(player, [COINS, 15]);
                  update(player, { isPaid: true });
              }),
              mercenary => [Mood.neutral, `Okay, we'll take fifteen, you push a hard bargain!`],
          ]),
];
const givesTwenty = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Yeah, okay, I'll give you 20 gold.`],
    ...(coinsHeld(player) < 20
        ? [
              mercenary => [Mood.angry, `You don't have the gold and now we're gonna teach you a lesson.`],
              comesTo(player, () => setsMenOn(player)),
          ]
        : [
              execute(() => {
                  takeExactly(player, [COINS, 20]);
                  update(player, { isPaid: true });
              }),
              mercenary => [Mood.happy, `Good! Seeya, we have some cleaning to do.`],
          ]),
];
const whistleForIt = (player: Player): DialogueTree => [
    player => [Mood.angry, `You can whistle for your money, I'll take you all on.`],
    mercenary => [Mood.angry, `Okay, that's it, we're gonna teach you a lesson.`],
    comesTo(player, () => setsMenOn(player)),
];

const whatDoYouWant = (player: Player): DialogueTree => [
    mercenary => [Mood.angry, `Yeah, what do you want?`],
    options => [`What is this place?`, [leadTo(whatPlace)], `What are you guarding?`, [leadTo(whatGuarded)], ...asksOfAna(player, seenAna)],
];

const paysOut = (player: Player, bet: Bet): DialogueTree => [
    player => [Mood.happy, `Hey, I've come to collect my bet!`],
    mercenary => [Mood.bored, `Well, I guess congratulations are in order.`],
    player => [Mood.happy, `Thanks!`],
    mercenary => [Mood.confused, `And we'll only charge the paltry sum of... erm...`],
    mercenary => [
        Mood.confused,
        `<col=000080>The guards starts to do some mental calculations. You can see his brow furrow and he starts to sweat profusely.</col>`,
    ],
    execute(() => {
        update(player, { isPaid: true });
        giveOrDrop(player, { itemId: gameId(COINS), amount: PAYS[bet] - bet });
    }),
    mercenary => [
        Mood.neutral,
        `${bet === 5 ? 'Five' : bet} gold for cleaning up the mess. You have won ${PAYS[bet] - bet} Gold ${bet === 5 ? 'piece' : 'pieces'}! Well done..! Ha, ha, ha ha! <col=000080>-- The guards walk off chuckling to themselves. --</col>`,
    ],
];

const wantTheirMoney: DialogueTree = [
    mercenary => [
        Mood.bored,
        `Well, you've killed our Captain. I guess you've proved yourself in combat. But you've left a horrible mess now. And it's gonna cost you for us to clean it up. Let's say 20 gold and we won't have to get rough with you?`,
    ],
    options => [
        `Yeah, okay, I'll give you 20 gold.`,
        [leadTo(givesTwenty)],
        `I'll give you 15, that's all you're gettin'`,
        [leadTo(givesFifteen)],
        `You can whistle for your money, I'll take you all on.`,
        [leadTo(whistleForIt)],
    ],
];

const talk = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    const { bet, isPaid } = stateOf(player);
    if (stage < Stage.killedCaptain) {
        return whatDoYouWant(player);
    }
    if (bet && !isPaid) {
        return paysOut(player, bet);
    }
    return isPaid || stage > Stage.killedCaptain
        ? [mercenary => [Mood.angry, `Move along now, we've had enough of your sort!`]]
        : wantTheirMoney;
};
export const talkToMercenary = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await talks([player, { npc, key: 'mercenary' }], talk(player));
};

const NEAR = 15;
const asksFirst = (player: Player, key: string): Promise<boolean> =>
    talks(
        [player],
        [
            text => `This mercenary looks very fierce. Are you sure you want to attack him?`,
            options => [
                `Yes, I can take him on!`,
                [comesTo(player, () => picksFight(player, key))],
                `Er, no thanks, I've had second thoughts about it.`,
                [text => `You decide not to fight the Mercenary.`],
            ],
        ],
    );
/** Outside they give him a beating and the desert, inside a cell. Once Ana is home there is nothing left but the fight. UNVERIFIED (MF-201 f): that last. */
const picksFight = async (player: Player, key: string): Promise<void> => {
    const man = nearest(player, [key], NEAR);
    if (isDone(player)) {
        man?.say('Oh, want a fight do you!');
        if (man) {
            turnOn(man, player);
        }
    } else if (MERCENARIES.includes(key)) {
        await setsMenOn(player, man);
    } else {
        man?.say('Oh, want a fight do you!');
        await locksUp(player, man);
    }
};
/** Asked whether they mean it, unless the man has come for them first. */
const mayStrike = (player: Player, man: Npc): boolean => combatStateOf(man).target === player;
export const attacksMan = ({ player, npc }: NpcInteractionAction): Promise<boolean> | typeof PASS =>
    mayStrike(player, npc) ? PASS : asksFirst(player, npc.key);
setAttackRule('the-tourist-trap-men', (player, target) =>
    isNpc(target) && (GUARDS.includes(target.key) || MERCENARIES.includes(target.key)) && !mayStrike(player, target) ? '' : undefined,
);

import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { type DialogueTree, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { type GoTo, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { MAZE_KEY, Oracle, Stage, carries, giveOrDrop, setStage, stageOf, stateOf, updateState } from './stages';

/**
 * Oziach, in his hut by the cliffs west of Edgeville: Lost City 377's oziach.rs2. Sent by the Guildmaster, the player
 * hears that his rune plate mail is for heroes, who prove themselves by killing Elvarg; he tells where the three
 * pieces of the map to Crandor are (with the maze key for the first) and where the anti-dragon shield is. Once the
 * dragon is dead he sells his rune platebodies. His treasure-trail puzzle is members' content and left out.
 */

/** His shop (data/config/shops), opened once the dragon is dead. */
const RUNE_PLATE_SHOP = 'rs:shop/runeplateshop';

// UNVERIFIED (CQ-48): his words, Classic's and OSRS's put together by Lost City, whose author left the harsher ones of OSRS out as
// later. Six of the choices are in nomadgaming.com's guide of November 2005. A film of 2005 to early 2007 would settle them.
type Label =
    | 'notFriend'
    | 'niceDay'
    | 'canSell'
    | 'detective'
    | 'guildmaster'
    | 'shield'
    | 'findDragon'
    | 'firstPiece'
    | 'secondPiece'
    | 'thirdPiece'
    | 'farewell'
    | 'slain';

const openShop = (player: Player): void => {
    findShop(RUNE_PLATE_SHOP)?.open(player);
};

/** `buy` is told the player asked to buy, for the shop to open once the talk has closed. */
const parts = (player: Player, buy: () => void) => ({
    notFriend: (): DialogueTree => [
        player => [Mood.angry, `I'm not your friend.`],
        oziach => [Mood.angry, `I'm surprised if you're anyone's friend with those kind of manners.`],
    ],
    niceDay: (): DialogueTree => [
        player => [Mood.neutral, `Yes, it's a very nice day.`],
        oziach => [Mood.neutral, `Aye, may the gods walk by yer side.`],
    ],
    canSell: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.quiz, `Can you sell me some Rune plate mail?`],
        oziach => [Mood.shock, `So, how does thee know I 'ave some?`],
        options => [
            `The guildmaster of the Champions' Guild told me.`,
            [goTo('guildmaster')],
            `I am a master detective.`,
            [goTo('detective')],
        ],
    ],
    detective: (): DialogueTree => [
        player => [Mood.neutral, `I am a master detective.`],
        oziach => [
            Mood.neutral,
            `Well, however you found out about it, I'm not going to let just anyone wear my rune platemail. It's only for heroes.`,
        ],
    ],
    guildmaster: (goTo: GoTo<Label>): DialogueTree => {
        const elvarg: DialogueTree = [
            oziach => [
                Mood.neutral,
                `Elvarg really is one of the most powerful dragons I really wouldn't recommend charging in without special equipment.`,
            ],
            oziach => [
                Mood.neutral,
                `Her breath is the main thing to watch out for. You can get fried very fast, unless you have a special flameproof antidragon shield.`,
            ],
            oziach => [Mood.neutral, `It won't totally protect you but it should prevent some of the damage to you.`],
            execute(() => setStage(player, Stage.spokenToOziach)),
            options => [
                `So where can I find this dragon?`,
                [goTo('findDragon')],
                `Where can I get an antidragon shield?`,
                [goTo('shield')],
            ],
        ];
        return [
            player => [Mood.neutral, `The guildmaster of the Champions' Guild told me.`],
            oziach => [Mood.neutral, `Well if you're worthy of his advise, you must have something going for you.`],
            oziach => [Mood.neutral, `He has been known to let some weaklin's into his guild though.`],
            oziach => [Mood.neutral, `I don't want just any old pumpkinmush to have this armour jus cos they have a large amount of cash.`],
            oziach => [
                Mood.neutral,
                `This is armour fit for a hero to be sure. So you'll need to prove to me that you're a hero before you can buy some.`,
            ],
            options => [
                `So how am I meant to prove that?`,
                [
                    player => [Mood.quiz, `So how am I meant to prove that?`],
                    oziach => [
                        Mood.neutral,
                        `Well if you want to prove yourself, you could try and defeat Elvarg, the dragon of the Isle of Crandor.`,
                    ],
                    options => [
                        `A dragon, that sounds like fun!`,
                        [player => [Mood.neutral, `A dragon, that sounds like fun!`], ...elvarg],
                        `And will I need anything to defeat this dragon?`,
                        [
                            player => [Mood.neutral, `And will I need anything to defeat this dragon?`],
                            oziach => [Mood.neutral, `It's funny you should say that.`],
                            ...elvarg,
                        ],
                        `I may be a champion, but I don't think I'm up to dragon killing yet`,
                        [
                            player => [Mood.sad, `I may be a champion, but I don't think I'm up to dragon killing yet`],
                            oziach => [Mood.neutral, `Yes, I can understand that.`],
                        ],
                    ],
                ],
                `That's a pity, I'm not a hero.`,
                [player => [Mood.sad, `That's a pity, I'm not a hero.`]],
            ],
        ];
    },
    shield: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.quiz, `Where can I get an antidragon shield?`],
        oziach => [Mood.neutral, `I believe the Duke of Lumbridge Castle may have one in his armoury.`],
        execute(() => updateState(player, { knowsAboutShield: true })),
        options => [
            `So where can I find this dragon?`,
            [goTo('findDragon')],
            `Ok I'll try and get everything together.`,
            [goTo('farewell')],
        ],
    ],
    findDragon: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.quiz, `So where can I find this dragon?`],
        oziach => [Mood.neutral, `That is a problem too yes. No one knows where the Isle of Crandor is located.`],
        oziach => [Mood.neutral, `There was a map, but it has torn up into three pieces which are now scattered across Asgarnia.`],
        oziach => [Mood.neutral, `You'll also struggle to find someone bold enough to take a ship to Crandor Island`],
        options => [
            `Where is the first piece of the map?`,
            [goTo('firstPiece')],
            `Where is the second piece of the map?`,
            [goTo('secondPiece')],
            `Where is the third piece of the map?`,
            [goTo('thirdPiece')],
            `Where can I get an antidragon shield?`,
            [goTo('shield')],
        ],
    ],
    firstPiece: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.quiz, `Where is the first piece of the map?`],
        oziach => [Mood.neutral, `Deep in a strange building known as Melzar's maze located north west of Rimmington.`],
        // A spare to a player without one carried or banked (a 2006 forum post has the drop-and-ask trick working)
        ...(carries(player, MAZE_KEY) || player.bank.has(MAZE_KEY)
            ? []
            : [
                  oziach => [Mood.neutral, `You will need this to get in this is the key to the front entrance to the maze.`],
                  execute(() => giveOrDrop(player, MAZE_KEY)),
                  item => [MAZE_KEY, `Oziach hands you a key.`],
              ]),
        options => [
            `Where can I get an antidragon shield?`,
            [goTo('shield')],
            `Where is the second piece of the map?`,
            [goTo('secondPiece')],
            `Where is the third piece of the map?`,
            [goTo('thirdPiece')],
            `Ok I'll try and get everything together.`,
            [goTo('farewell')],
        ],
    ],
    secondPiece: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.quiz, `Where is the second piece of the map?`],
        // Lost City 377 sets dragon_oracle back to 1 on every asking, undoing the Oracle's rhyme and the door; here it
        // only ever goes forward
        execute(() => updateState(player, { oracle: Math.max(stateOf(player).oracle, Oracle.knowsAboutOracle) })),
        oziach => [Mood.neutral, `You will need to talk to the oracle on the ice mountain.`],
        options => [
            `Where can I get an antidragon shield?`,
            [goTo('shield')],
            `Where is the first piece of the map?`,
            [goTo('firstPiece')],
            `Where is the third piece of the map?`,
            [goTo('thirdPiece')],
            `Ok I'll try and get everything together.`,
            [goTo('farewell')],
        ],
    ],
    thirdPiece: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.quiz, `Where is the third piece of the map?`],
        oziach => [Mood.neutral, `That was stolen by one of the goblins from the goblin village.`],
        execute(() => updateState(player, { knowsAboutGoblin: true })),
        options => [
            `Where can I get an antidragon shield?`,
            [goTo('shield')],
            `Where is the first piece of the map?`,
            [goTo('firstPiece')],
            `Where is the second piece of the map?`,
            [goTo('secondPiece')],
            `Ok I'll try and get everything together.`,
            [goTo('farewell')],
        ],
    ],
    farewell: (): DialogueTree => [
        player => [Mood.neutral, `Ok I'll try and get everything together.`],
        oziach => [Mood.neutral, `Fare ye well.`],
    ],
    slain: (): DialogueTree => [
        player => [Mood.happy, `I have slain the dragon!`],
        oziach => [Mood.happy, `Well done!`],
        options => [
            `Can I buy a rune plate mail body now please?`,
            [player => [Mood.happy, `Can I buy a rune plate mail body now please?`], execute(buy)],
            `Thank you.`,
            [player => [Mood.happy, `Thank you.`]],
        ],
    ],
});

/** What he opens with, by the stage: Lost City 377's opnpc1 before its labels. */
const opening =
    (stage: number) =>
    (goTo: GoTo<Label>): DialogueTree => {
        if (stage === Stage.spokenToGuildmaster) {
            return [
                oziach => [Mood.shifty, `Aye, 'tis a fair day my friend.`],
                options => [
                    `Can you sell me some Rune plate mail?`,
                    [goTo('canSell')],
                    `I'm not your friend.`,
                    [goTo('notFriend')],
                    `Yes, it's a very nice day.`,
                    [goTo('niceDay')],
                ],
            ];
        }
        if (stage > Stage.notStarted) {
            return [
                oziach => [Mood.quiz, `So how is thy quest going?`],
                options => [
                    `So where can I find this dragon?`,
                    [goTo('findDragon')],
                    `Where can I get an antidragon shield?`,
                    [goTo('shield')],
                ],
            ];
        }
        return [
            oziach => [Mood.shifty, `Aye, 'tis a fair day my friend.`],
            options => [`I'm not your friend.`, [goTo('notFriend')], `Yes, it's a very nice day.`, [goTo('niceDay')]],
        ];
    };

/** Trade before the dragon is dead. */
const nothingToSell = (stage: number) => (): DialogueTree => [
    oziach =>
        stage < Stage.spokenToOziach
            ? [Mood.angry, `I ain't got nothing to sell ye, adventurer.`]
            : [Mood.angry, `I'm not sellin' ye anything till you've slayed that dragon!`],
];

const talk = async (player: Player, npc: Npc, trading: boolean): Promise<void> => {
    const stage = stageOf(player);
    const first = stage === 'complete' ? 'slain' : 'first';
    const start = stage === 'complete' ? () => [] : trading ? nothingToSell(stage) : opening(stage);
    let buying = false;
    const talked = await converse<Label | 'first'>(
        [player, { npc, key: 'oziach' }],
        {
            ...parts(player, () => {
                buying = true;
            }),
            first: start,
        },
        first,
    );
    if (talked && buying) {
        openShop(player);
    }
};

export const talkToOziach: npcInteractionActionHandler = ({ player, npc }) => talk(player, npc, false);

/** Trade: nothing for sale until the dragon is dead, and then his congratulations first. */
export const tradeWithOziach: npcInteractionActionHandler = ({ player, npc }) => talk(player, npc, true);

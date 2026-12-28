import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, goto } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { closeSkillcapeSale, isMaster } from '@plugins/items/capes/skillcape-sale';
import { Mood } from '@plugins/quests/mesanim';
import { handBack, hasRoomForSuit, suitsKept } from './animator';
import { isWarrior } from './entrance';
import { SHANOMIS, claimTokens, kegTokens, writeKegsIn } from './tokens';

/**
 * The people of the Warriors' Guild. Their words are the OSRS wiki's transcripts (Ghommal's its "historical" ones, which 2009scape has as
 * well), without what later years put in: Combat Achievements, Lorelai's cellar, While Guthix Sleeps, what the capes do since.
 *
 * UNVERIFIED (WG-54): that they are of 2006, and the faces, which are ours. Kamfreena's at her door are proven (film C1_FkNso_UM, 28 June
 * 2006), and Sloane's to a master of Strength, with his four choices and the sale (6z-rMh1oW4M, 16 January 2007, 2:08 to 2:17); a film of 2006-07 of
 * anybody else spoken to would settle theirs.
 */
const CLAIM = `May I claim my tokens please?`;
const isMan = (player: Player): boolean => player.appearance.gender === 0;

/** A talk that may end in the player claiming their tokens, which is a talk of its own. */
const talkOf =
    (tree: (player: Player, npc: Npc, claims: DialogueTree) => DialogueTree, answers?: typeof SHANOMIS): npcInteractionActionHandler =>
    async ({ player, npc }) => {
        let claiming = false;
        await dialogue([player, { npc, key: 'them' }], tree(player, npc, [execute(() => (claiming = true))]));
        if (claiming) {
            await claimTokens(player, npc, answers);
        }
    };

export const talkToGhommal = talkOf(player =>
    isWarrior(player)
        ? [them => [Mood.happy, `Ghommal welcome you to Warrior Guild!`], player => [Mood.confused, `Umm.. thank you, I think.`]]
        : [
              them => [Mood.neutral, `You not pass. You too weedy.`],
              player => [Mood.shock, `What? But I'm a warrior!`],
              them => [
                  Mood.laugh,
                  `Heehee... ${isMan(player) ? 'he' : 'she'} say ${isMan(player) ? 'he' : 'she'} warrior... I not heard that one for... at leas' 5 minutes!`,
              ],
              player => [Mood.shifty, `Go on, let me in, you know you want to. I could... make it worth your while...`],
              them => [Mood.angry, `No! You is not a strong warrior, you not enter till you bigger. Ghommal does not take bribes.`],
              player => [Mood.quiz, `Why not?`],
              them => [Mood.neutral, `Ghommal stick to Warrior's Code of Honour. When you a bigger, stronger warrior, you come back.`],
          ],
);

const AREAS = (player: Player): [string, DialogueTree][] => [
    [
        `Tell me about the strength training area.`,
        [
            them => [
                Mood.neutral,
                `Ahh the mighty warrior Sloane guards the strength training area. This intriguing little area consists of two shotput lanes for different weights of shot. It's fairly simple, the Referee or Sloane can explain more. You may find yourself panting for breath though.`,
            ],
            player => [Mood.quiz, `Oh? Why?`],
            them => [
                Mood.neutral,
                `Well you see my dear ${isMan(player) ? 'boy' : 'lady'}, the games there really do sap your energy quite a bit. You can find it just up the stairs behind the bank.`,
            ],
        ],
    ],
    [
        `Tell me about the attack training area.`,
        [
            them => [Mood.neutral, `Ahhh, dummies.`],
            player => [Mood.angry, `I'm no dummy, I just want to know what is there!`],
            them => [
                Mood.neutral,
                `Oh no my dear ${isMan(player) ? 'man' : 'lady'}, I did not mean you at all! The training area has mechanical dummies which pop up out of holes in the floor. The noble dwarf Gamfred invented the mechanism and Ajjat can explain more about what to do there.`,
            ],
            player => [Mood.neutral, `Oh, ok, I'll have to try it out!`],
            them => [Mood.neutral, `You can find it just down the corridor and on your right.`],
        ],
    ],
    [
        `Tell me about the defence training area.`,
        [
            them => [
                Mood.neutral,
                `To polish your defensive skills to the very highest level we've employed a most inventive dwarf and a catapult.`,
            ],
            player => [Mood.shock, `You're going to throw dwarves at me?`],
            them => [Mood.laugh, `Oh my no! I think Gamfred would object to that most strongly.`],
            them => [
                Mood.neutral,
                `He's an inventor you see and has built a marvellous contraption that can throw all sorts of things at you including magic missiles...`,
            ],
            player => [Mood.quiz, `Mmmm?`],
            them => [Mood.neutral, `....spiked iron balls.....`],
            player => [Mood.confused, `Err....`],
            them => [Mood.neutral, `....spinning slashing blades....`],
            player => [Mood.scared, `Ummm...`],
            them => [Mood.neutral, `... and even anvils.`],
            player => [Mood.shock, `ANVILS!?`],
            them => [
                Mood.neutral,
                `No need to be afraid, it's all under very controlled conditions! You can find it just up the stairs behind the bank.`,
            ],
        ],
    ],
    [
        `Tell me about the combat training area.`,
        [
            them => [
                Mood.neutral,
                `Ahh yes, our resident magician from foreign lands created a most amazing gadget which can turn your own armour against you! It's really quite intriguing.`,
            ],
            player => [Mood.scared, `That sounds dangerous. What if I'm wearing it at the time?`],
            them => [
                Mood.neutral,
                `So far that's not happened. You need to speak to Shanomi about the specifics of the process, but as I understand it, putting a suit of armour in one of these devices will make it come to life some how. The better the armour, the harder it is to 'kill'.`,
            ],
            player => [Mood.confused, `Fighting my own armour, that sounds... weird. I could be killed by it...`],
            them => [
                Mood.neutral,
                `Indeed we have had a few fatalities from warriors over stretching themselves and not knowing their limits. Start small and work up is my motto! That and go see Lidio for some food if you need it.`,
            ],
            player => [Mood.neutral, `Ok, thanks for the warning.`],
        ],
    ],
    [
        `Tell me about tokens.`,
        [
            them => [
                Mood.neutral,
                `Ahh, yes, our token system is designed to allow you an appropriate amount of time with my discovery in the very top floor of the guild. I won't spoil the surprise as to what that is. Go up and see for yourself. Now, the amount of tokens you collect from the various activities around the guild will dictate how long Kamfreena will allow you in the enclosure on the very top floor. More tokens equals more time.`,
            ],
            player => [Mood.quiz, `So what's up there?`],
            them => [Mood.laugh, `If I told you it would spoil the surprise!`],
            player => [Mood.quiz, `Ok ok... so how do I earn and claim these tokens?`],
            them => [
                Mood.neutral,
                `You can earn them simply by using the training exercises around the guild, the staff will then enter this into a ledger as you play. You can claim them by simply asking any of the staff at the training areas, or myself.`,
            ],
            player => [Mood.neutral, `Sounds easy enough.`],
        ],
    ],
];

export const talkToHarrallak = talkOf(player => [
    them => [Mood.happy, `Welcome to my humble guild ${player.displayName}.`],
    (options, tag_start) => [
        `Quite a place you've got here.`,
        [
            player => [Mood.neutral, `Quite a place you've got here.`],
            them => [Mood.quiz, `Indeed we do. Would you like to know more about it?`],
            (options, tag_areas) =>
                AREAS(player).flatMap(([asked, told]) => [asked, [(player: Player) => [Mood.quiz, asked], ...told, goto('tag_areas')]]),
        ],
        `You any good with a sword?`,
        [
            player => [Mood.quiz, `You any good with a sword?`],
            them => [Mood.angry, `Am I any good with....a sword... Have you any clue who I am?`],
            player => [Mood.neutral, `Not really... no.`],
            them => [Mood.angry, `Why I could best any person alive in a rapier duel!`],
            player => [Mood.neutral, `Try me then!`],
            them => [
                Mood.neutral,
                `My dear ${isMan(player) ? 'sir' : 'lady'}, I couldn't possibly duel you, I might hurt you and then what would happen to my reputation! Besides, I have this wonderful guild to run. Why don't you take a look at the various activities we have. You might even collect enough tokens to be allowed in to kill the strange beasts from the east!`,
            ],
        ],
        `Bye!`,
        [
            player => [Mood.neutral, `Bye!`],
            them => [Mood.happy, `Farewell ${isMan(player) ? 'brave warrior' : 'fair lady'}, I do hope you enjoy my guild.`],
        ],
    ],
]);

/** For armour that nobody beat in time (animator.ts). */
const givesArmourBack = (player: Player): DialogueTree => [
    player => [Mood.sad, `My armour disappeared!`],
    them => [Mood.neutral, `Correct you are. Not killed it was. Collected your armour I did.`],
    player => [Mood.happy, `Excellent, may I have it so I can try the machine again?`],
    ...(!hasRoomForSuit(player)
        ? [
              (them: Npc) => [Mood.neutral, `Space you will need in your pack.`],
              (player: Player) => [Mood.neutral, `Okay, I'll go make some room in my inventory and come back.`],
          ]
        : [
              (them: Npc) => [Mood.neutral, `It is as you say.`],
              execute(() => handBack(player)),
              (player: Player) => [Mood.happy, `Thanks!`],
          ]),
];

export const talkToShanomi = talkOf(
    (player, _npc, claims) => [
        them => [Mood.neutral, `Greetings ${player.displayName}. Welcome you are in the test of combat.`],
        (options, tag_start) => [
            ...(suitsKept(player).length > 0 ? [`My armour disappeared!`, givesArmourBack(player)] : []),
            `What do I do here?`,
            [
                player => [Mood.quiz, `What do I do here?`],
                them => [
                    Mood.neutral,
                    `A spare suit of plate armour need you will. Full helm, plate leggings and platebody yes? Placing it in the centre of the magical machines you will be doing. KA-POOF! The armour, it attacks most furiously as if alive! Kill it you must, yes.`,
                ],
                player => [
                    Mood.confused,
                    `So I use a full set of plate armour on the centre plate of the machines and it will animate it? Then I have to kill my own armour... how bizarre!`,
                ],
                them => [
                    Mood.neutral,
                    `Yes. It is as you are saying. For this earn tokens you will. Also gain experience in combat you will. Trained long and hard here have I.`,
                ],
                player => [Mood.quiz, `You're not from around here are you...?`],
                them => [Mood.neutral, `It is as you say.`],
                player => [Mood.quiz, `So will I lose my armour?`],
                them => [
                    Mood.neutral,
                    `Lose armour you will if damaged too much it becomes. Rare this is, but still possible. If kill you the armour does, also lose armour you will.`,
                ],
                player => [
                    Mood.quiz,
                    `So, occasionally I might lose a bit because it's being bashed about and I'll obviously lose it if I die... that it?`,
                ],
                them => [Mood.neutral, `It is as you say.`],
                goto('tag_start'),
            ],
            `Where do the machines come from?`,
            [
                player => [Mood.quiz, `Where do the machines come from?`],
                them => [Mood.neutral, `Make them I did, with magics.`],
                player => [Mood.shock, `Magic, in the Warrior's Guild?`],
                them => [
                    Mood.neutral,
                    `A skilled warrior also am I. Harrallak mistakes does not make. Potential in my invention he sees and opportunity grasps.`,
                ],
                player => [
                    Mood.neutral,
                    `I see, so you made the magical machines and Harrallak saw how they could be used in the guild to train warrior's combat... interesting. Harrallak certainly is an intelligent guy.`,
                ],
                them => [Mood.neutral, `It is as you say.`],
                goto('tag_start'),
            ],
            CLAIM,
            claims,
            `Bye!`,
            [player => [Mood.neutral, `Bye!`], them => [Mood.neutral, `Health be with you travelling.`]],
        ],
    ],
    SHANOMIS,
);

const TOO_MUCH = `Not at all; there are many other adventurers who would love the opportunity to purchase such a prestigious item! You can find me here if you change your mind.`;

/** A master's sale: the talk up to the yes, then the cape and hood, or why not. */
const sellsCape = async (
    player: Player,
    npc: Npc,
    skill: 'attack' | 'strength',
    tree: (pays: DialogueTree) => DialogueTree,
): Promise<void> => {
    let pays = false;
    await dialogue([player, { npc, key: 'them' }], tree([execute(() => (pays = true))]));
    if (pays) {
        await closeSkillcapeSale(player, npc, {
            skill,
            hood: `rs:${skill}_hood`,
            farewell: `Excellent! Wear that cape with pride my friend.`,
        });
    }
};

const ajjatsQuestions = (claims: DialogueTree): (string | DialogueTree)[] => [
    `Black Knight? Why are you here?`,
    [
        player => [Mood.quiz, `Black Knight? Why are you here?`],
        them => [
            Mood.neutral,
            `Indeed I was, however their... methods... did not match with my ideals.. so I left. Harrallak, recognising my talent as a warrior, took me in and offered me a job here.`,
        ],
        player => [Mood.neutral, `Hmm... well if Harrallak trusts you, I guess I can.`],
        goto('tag_start'),
    ],
    `What's the Dummy Room all about?`,
    [
        player => [Mood.quiz, `What's the Dummy Room all about?`],
        them => [
            Mood.neutral,
            `Ahh yes, the dummies. Another ingenious invention of the noble Dwarf Gamfred. They're mechanical you see and pop up out of the floor. You have to hit them with the correct attack mode before they disappear again.`,
        ],
        player => [Mood.quiz, `So how do I tell which one is which?`],
        them => [
            Mood.neutral,
            `There are two different ways. One indication is their colour, the other is the pose and weapons they are holding, for instance, the one holding daggers you will need to hit with a piercing attack.`,
        ],
        them => [Mood.neutral, `In the room you will find a poster on the wall which can help you recognise each different dummy.`],
        player => [Mood.happy, `That sounds ingenious!`],
        them => [
            Mood.neutral,
            `Indeed, you may find that you need several weapons to be successful 100% of the time, but keep trying. The weapons shop upstairs may help you there.`,
        ],
        goto('tag_start'),
    ],
    CLAIM,
    claims,
    `Bye!`,
    [player => [Mood.neutral, `Bye!`], them => [Mood.neutral, `Farewell warrior. Stay away from the dark side.`]],
];

const AJJAT = `Greetings, fellow warrior. I am Ajjat, former black knight and now training officer here in the warrior guild.`;

export const talkToAjjat: npcInteractionActionHandler = async details => {
    const { player, npc } = details;
    let buys = false;
    await talkOf((player, _npc, claims) =>
        isMaster(player, 'attack')
            ? [
                  them => [Mood.happy, AJJAT],
                  them => [
                      Mood.happy,
                      `Ah, but I can see you are already a master in the fine art of attacking, perhaps you have come to me to purchase a Cape of Attack, and thus join the elite few who have mastered this exacting skill?`,
                  ],
                  (options, tag_start) => [
                      `May I buy a Skillcape of Attack, please?`,
                      [execute(() => (buys = true))],
                      ...ajjatsQuestions(claims),
                  ],
              ]
            : [
                  them => [Mood.happy, AJJAT],
                  (options, tag_start) => [
                      `Can you tell me about skillcapes, please?`,
                      [
                          player => [Mood.quiz, `Can you tell me about skillcapes, please?`],
                          them => [
                              Mood.neutral,
                              `Skillcapes, also known as Capes of Accomplishment, are reserved for the elite of the elite. Only a person who has truly mastered a skill can buy one, and even then a skillcape can only be bought from one who is recognised as the highest skilled in the land at any particular skill.`,
                          ],
                          them => [
                              Mood.neutral,
                              `I have the privilege of being the person that controls access to the Skillcape of Attack.`,
                          ],
                          them => [Mood.quiz, `Is there anything else I can help you with?`],
                          goto('tag_start'),
                      ],
                      ...ajjatsQuestions(claims),
                  ],
              ],
    )(details);
    if (buys) {
        await sellsCape(player, npc, 'attack', pays => [
            player => [Mood.quiz, `May I buy a Skillcape of Attack, please?`],
            them => [
                Mood.neutral,
                `Most certainly; unfortunately being such a prestigious item, they are appropriately expensive. I'm afraid I must ask you for the princely sum of 99000 gold!`,
            ],
            options => [
                `99000 gold! Are you mad?`,
                [player => [Mood.shock, `99000! Are you mad?`], them => [Mood.neutral, TOO_MUCH]],
                `I would gladly pay such a paltry sum for a splendid cape.`,
                [player => [Mood.happy, `I would gladly pay such a paltry sum for a splendid cape.`], ...pays],
            ],
        ]);
    }
};

/** Sloane's bow, the emote's. */
const BOW = 858;

const sloanesAnswers = (player: Player, npc: Npc, claims: DialogueTree): (string | DialogueTree)[] => [
    `What can I do here?`,
    [
        player => [Mood.quiz, `What can I do here?`],
        them => [
            Mood.neutral,
            `Ahh, the shot put is a great test of strength and can be quite rewarding. Mind you do it properly though, you might want to dust your hands with some powdery substance first. It'll give better grip.`,
        ],
        player => [Mood.quiz, `I'll remember that. What should I use?`],
        them => [Mood.neutral, `I personally prefer ground ashes, it makes a nice fine powder and gives some really good grip.`],
        player => [Mood.quiz, `Ok, what else?`],
        them => [
            Mood.neutral,
            `Basically you'll need to go in there, make sure you've got nothing cluttering up your hands, pick up a shot and throw it.... depending upon your technique, you can get quite long throws.`,
        ],
        player => [Mood.quiz, `What was your best?`],
        them => [Mood.laugh, `Ahh that would be telling...`],
        goto('tag_start'),
    ],
    `That's a big axe!`,
    [
        player => [Mood.shock, `That's a big axe!`],
        them => [Mood.happy, `Yes indeed it is. Have to be mighty strong to wield it too.`],
        player => [Mood.neutral, `But you don't look that strong!`],
        them => [
            Mood.neutral,
            `Maybe, maybe not, but I still had to beat a Barbarian to get it. Mind you, usually they don't part with them. This was an unusual circumstance.`,
        ],
        player => [Mood.quiz, `Oh?`],
        them => [
            Mood.neutral,
            `I bet him he couldn't catch a squirrel whilst still holding his axe but that I could... and that if I won I'd get his axe.`,
        ],
        player => [Mood.quiz, `What happened?`],
        them => [
            Mood.neutral,
            `He went running after the squirrel... nearly caught it too... it shot up a tree and he tried to climb up it, only got a bit tangled up with his axe cause he couldn't hang on to it at the same time... he fell out of the tree and it was my turn....`,
        ],
        them => [
            Mood.laugh,
            `I simply went and chopped the tree down with this big old axe, still holding it. The squirrel was so petrified it simply jumped straight out of the tree onto me, I won the axe and let the poor creature go!`,
        ],
        player => [Mood.neutral, `I sense a moral in there somewhere.`],
        them => [Mood.neutral, `Aye indeed. Brawn isn't all you need to wield a big axe, brains are required too!`],
        goto('tag_start'),
    ],
    CLAIM,
    claims,
    `Bye!`,
    [
        player => [Mood.neutral, `Bye!`],
        execute(() => npc.playAnimation(BOW)),
        them => [Mood.neutral, `Be well, warrior ${player.displayName}.`],
    ],
];

export const talkToSloane: npcInteractionActionHandler = async details => {
    const { player, npc } = details;
    let buys = false;
    await talkOf((player, npc, claims) =>
        isMaster(player, 'strength')
            ? [
                  them => [Mood.happy, `Ahhh, hello there, ${player.displayName}.`],
                  them => [
                      Mood.neutral,
                      `Ah, but I can see you are already as strong as is possible! Perhaps you have come to me to purchase a Cape of Strength, and thus join the elite few who have mastered this exacting skill?`,
                  ],
                  (options, tag_start) => [
                      `May I buy a Skillcape of Strength, please?`,
                      [execute(() => (buys = true))],
                      ...sloanesAnswers(player, npc, claims),
                  ],
              ]
            : [
                  them => [Mood.happy, `Ahhh, hello there, ${player.displayName}.`],
                  (options, tag_start) => [
                      `Can you tell me a bit about skillcapes?`,
                      [
                          player => [Mood.quiz, `Can you tell me a bit about skillcapes?`],
                          them => [
                              Mood.neutral,
                              `Sure. You can buy a skillcape when you reach level 99 in a skill. Apart from boosting your statistics in that skill, they can also be used to perform some pretty amazing emotes!`,
                          ],
                          them => [Mood.quiz, `Is there anything else you would like to know?`],
                          goto('tag_start'),
                      ],
                      ...sloanesAnswers(player, npc, claims),
                  ],
              ],
    )(details);
    if (buys) {
        await sellsCape(player, npc, 'strength', pays => [
            player => [Mood.quiz, `May I buy a Skillcape of Strength, please?`],
            them => [Mood.neutral, `Hmm, yes, you certainly look strong enough. That'll be 99000 gold coins, please.`],
            options => [
                `Sorry, that's just too much to pay.`,
                [player => [Mood.sad, `Sorry, that's just too much to pay.`], them => [Mood.neutral, TOO_MUCH]],
                `Sure.`,
                [player => [Mood.happy, `Sure.`], ...pays],
            ],
        ]);
    }
};

const SHIELD = 'rs:defensive_shield';
const hasShield = (player: Player): boolean => player.hasItemInInventory(gameId(SHIELD)) || player.isItemEquipped(gameId(SHIELD));

/** "Claim-Shield", and the same asked in talk: a shield for whoever has none and room for one (OSRS 2262, t888 to t894). */
export const claimShield: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'gamfred' }];
    const asks = (player: Player) => [Mood.quiz, `May I have a shield please?`];
    if (hasShield(player)) {
        await dialogue(participants, [asks, gamfred => [Mood.laugh, `Silly muffin, you have one already!`]]);
        return;
    }
    if (!player.inventory.hasSpace()) {
        await dialogue(participants, [asks, gamfred => [Mood.neutral, `I'd be happy ta give you a shield but you've no space for it.`]]);
        return;
    }
    await dialogue(participants, [
        asks,
        gamfred => [Mood.happy, `Of course!`],
        execute(() => player.giveItem(gameId(SHIELD))),
        item => [SHIELD, `The dwarf hands you a large shield.`],
    ]);
};

export const talkToGamfred: npcInteractionActionHandler = async details => {
    const { player } = details;
    let wantsShield = false;
    const shield: DialogueTree = [execute(() => (wantsShield = true))];
    await talkOf((_player, _npc, claims) => [
        them => [Mood.quiz, `Ello there. I'm Gamfred, the engineer in this here guild. Have you seen my catapult?`],
        options => [
            `That's not a catapult, it's a large crossbow.`,
            [
                player => [Mood.neutral, `That's not a catapult, it's a large crossbow.`],
                them => [
                    Mood.angry,
                    `WHAT!? I'll have you know that is the finest piece of dwarven engineering for miles around! How DARE you insult my work!`,
                ],
            ],
            `Yes, beautiful piece of engineering.`,
            [
                player => [Mood.happy, `Yes, beautiful piece of engineering.`],
                them => [Mood.happy, `Nice to meet someone who appreciates fine work, have you tried it out yet?`],
                options => [
                    `Yes.`,
                    [
                        player => [Mood.neutral, `Yes.`],
                        them => [Mood.quiz, `What did you think?`],
                        options => [
                            `It was ok I guess.`,
                            [
                                player => [Mood.neutral, `It was ok I guess.`],
                                them => [Mood.neutral, `Well I guess not everyone will like it.`],
                            ],
                            `It was fun!`,
                            [
                                player => [Mood.happy, `It was fun!`],
                                them => [Mood.happy, `Glad ta hear it. Try it again sometime. We have more tests to run.`],
                            ],
                            `I didn't like it.`,
                            [
                                player => [Mood.sad, `I didn't like it.`],
                                them => [Mood.neutral, `Well I guess not everyone will like it. But give it another chance before you go.`],
                            ],
                            `May I have a shield please?`,
                            shield,
                        ],
                    ],
                    `No, how do I do that?`,
                    [
                        player => [Mood.quiz, `No, how do I do that?`],
                        them => [
                            Mood.neutral,
                            `Well ye take the big defence shield in both hands and watch the catapult. My assistant will fire different things at you and you need to defend against them.`,
                        ],
                        options => [
                            `May I have a shield please?`,
                            shield,
                            `Sounds boring.`,
                            [player => [Mood.bored, `Sounds boring.`], them => [Mood.sad, `Your loss...`]],
                        ],
                    ],
                ],
            ],
            `No, where is it?`,
            [
                player => [Mood.quiz, `No, where is it?`],
                them => [
                    Mood.angry,
                    `Are ye blind ${isMan(player) ? 'lad' : 'lass'}? Tis over there in the next room with me assistant working it!`,
                ],
            ],
            CLAIM,
            claims,
            `Bye!`,
            [player => [Mood.neutral, `Bye!`], them => [Mood.happy, `Come back soon! My catapult needs more test subjects.`]],
        ],
    ])(details);
    if (wantsShield) {
        await claimShield(details);
    }
};

export const talkToReferee = talkOf((player, _npc, claims) => {
    const sir = isMan(player) ? 'Sir' : 'Madam';
    return [
        them => [Mood.neutral, `Greetings ${sir}.`],
        options => [
            `Tell me about the Shot Put area.`,
            [
                player => [Mood.quiz, `Tell me about the Shot Put area.`],
                them => [Mood.neutral, `Of course ${sir}. There are two different weights of shot...`],
                player => [Mood.quiz, `Shot?`],
                them => [Mood.neutral, `Yes ${sir}. Shot. The iron spheres that are propelled by the chemical energy stored in your body.`],
                player => [Mood.confused, `The... what?`],
                them => [
                    Mood.neutral,
                    `Your strength ${sir}. The stronger you are, the further you can throw the shot, but there are other factors of course, like your technique.`,
                ],
                player => [Mood.quiz, `What's that then?`],
                them => [Mood.neutral, `The style of the shot ${sir}.`],
                player => [Mood.confused, `Iron has style??`],
                text => `The Referee sighs, rolls his eyes and continues....`,
                them => [Mood.bored, `${sir}, the style in which you throw the shot, not the style of the iron.`],
                player => [Mood.happy, `Oh! You mean the spinny round thing or the chuck it straight?`],
                them => [
                    Mood.neutral,
                    `Crudely put ${sir}, but yes. Some are more difficult than others. Experiment and see which you prefer.`,
                ],
                player => [Mood.happy, `Thanks for the help!`],
                them => [Mood.neutral, `You are welcome ${sir}.`],
            ],
            CLAIM,
            claims,
            `Do you have any tips for me?`,
            [
                player => [Mood.quiz, `Do you have any tips for me?`],
                them => [Mood.confused, `Tips ${sir}?`],
                player => [Mood.neutral, `Yes, like how can I do better than everyone else.`],
                them => [
                    Mood.neutral,
                    `${sir} may find that a fine powder applied to the hands may give one an advantage when putting the shot.`,
                ],
                player => [Mood.quiz, `You mean if I grind something up and put dust on my hands I'll chuck the ball further?`],
                them => [Mood.neutral, `Yes ${sir}.`],
                player => [Mood.happy, `Thanks!`],
                them => [Mood.neutral, `You are welcome ${sir}.`],
            ],
            `Bye!`,
            [player => [Mood.neutral, `Bye!`], them => [Mood.neutral, `Good luck ${sir}.`]],
        ],
    ];
});

/** Jimmy pays nobody: he writes the kegs' tokens into the staff's book. */
export const talkToJimmy: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'jimmy' }],
        [
            jimmy => [Mood.drunk, `'Ello there.`],
            (options, tag_start) => [
                `Tell me about this room.`,
                [
                    player => [Mood.quiz, `Tell me about this room?`],
                    jimmy => [Mood.drunk, `Well... s'like thish...`],
                    jimmy => [Mood.drunk, `Thish here'sh a shtore room right?`],
                    player => [Mood.quiz, `A store room you mean?`],
                    jimmy => [
                        Mood.drunk,
                        `That'sh what I shaid! *HIC* A shtore room.... Now technic'ly shpeaking, I should be outshide guarding it...`,
                    ],
                    player => [Mood.quiz, `But you just nipped in to have a quick drink?`],
                    jimmy => [Mood.drunk, `Yep... and to practish.`],
                    player => [Mood.confused, `Practish? I mean.. practise what?`],
                    jimmy => [Mood.drunk, `Keg balancin. I'm the besht.`],
                    goto('tag_start'),
                ],
                `Tell me how to balance kegs.`,
                [
                    player => [Mood.quiz, `Tell me how to balance kegs?`],
                    jimmy => [
                        Mood.drunk,
                        `Yer very very shtrange. But.... you pick the keg up, and balance it on yer head, then you pick another keg up and put that on top. S'really very eashy.`,
                    ],
                    player => [Mood.quiz, `Eashy?`],
                    jimmy => [Mood.drunk, `Yesh. Eashy.`],
                    jimmy => [Mood.drunk, `But you couldn't ever balansh ash many ash meee!`],
                    player => [Mood.happy, `That sounds like a challenge, I'll show you!`],
                    goto('tag_start'),
                ],
                CLAIM,
                [
                    player => [Mood.quiz, CLAIM],
                    ...(kegTokens(player) === 0
                        ? [(jimmy: Npc) => [Mood.drunk, `Wha'? You ain't earnt any mate!`]]
                        : [
                              (jimmy: Npc) => [
                                  Mood.drunk,
                                  `Well... err.. ish not offishal or anyfin... but I got the ledger of tokensh 'ere. I'll jus' err.. write it in!`,
                              ],
                              (player: Player) => [Mood.quiz, `Won't they know?`],
                              (jimmy: Npc) => [
                                  Mood.drunk,
                                  `Nah... hic.... I'm a wizsh at copyin' signaturesh! Jus' ashk an offishal mem'er of shtaff like Shloane fer yer tokensh.`,
                              ],
                              execute(() => writeKegsIn(player)),
                              (text: string) =>
                                  `The rather drunk Jimmy scribbles the tokens you've earned from Keg Balancing in the Ledger so that you can claim them from an official member of training staff.`,
                          ]),
                ],
                `Bye!`,
                [
                    player => [Mood.neutral, `Bye!`],
                    jimmy => [Mood.drunk, `Shure you wouldn't like an ickle drinkie fore yer go?`],
                    player => [Mood.neutral, `No thanks, got things to do, people to see, tokens to earn...`],
                ],
            ],
        ],
    );
};

export const talkToKamfreena: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'kamfreena' }],
        [
            kamfreena => [Mood.happy, `Why hello there! I'm Kamfreena. Like the look of my pets? I think they're eyeing you up.`],
            player => [Mood.bored, `That was a really bad pun.`],
            kamfreena => [
                Mood.sad,
                `Sorry... I don't get to see the rest of the guild much, stuck up here. The Cyclopes don't talk much you see.`,
            ],
            player => [Mood.quiz, `Shouldn't that be cyclopses?`],
            kamfreena => [Mood.neutral, `Nope! Cyclopes is the plural of cyclops. One cyclops, many cyclopes.`],
            player => [Mood.neutral, `Oh, right, thanks.`],
            (options, tag_start) => [
                `Where are they from?`,
                [
                    player => [Mood.quiz, `Where are they from?`],
                    kamfreena => [Mood.neutral, `They're from the far east lands.`],
                    goto('tag_start'),
                ],
                `How did they get here?`,
                [
                    player => [Mood.quiz, `How did they get here?`],
                    kamfreena => [
                        Mood.neutral,
                        `Ahh.. our guildmaster, Harrallak, went on an expedition there. He brought them back with him.`,
                    ],
                    goto('tag_start'),
                ],
                `Why are they here?`,
                [
                    player => [Mood.quiz, `Why are they here?`],
                    kamfreena => [Mood.neutral, `For the warriors to train on of course! They also drop a rather nice blade.`],
                    player => [Mood.quiz, `Oh? What would that be?`],
                    kamfreena => [Mood.neutral, `Defenders.`],
                    player => [Mood.quiz, `Err what are they?`],
                    kamfreena => [Mood.neutral, `It's a blade you can defend with using your shield hand, like I have.`],
                    player => [Mood.shock, `Wow!`],
                    kamfreena => [
                        Mood.neutral,
                        `For every 10 tokens you collect around the guild, you can spend one minute in with my pets. As you get defenders you can show them to me to earn even better ones... but remember if you lose them you'll have to start at bronze again. I'd advise keeping a spare in your bank.`,
                    ],
                    player => [Mood.happy, `Okay!`],
                    kamfreena => [Mood.neutral, `Oh, by the way, you'll need to earn 100 tokens before I'll let you in!`],
                    player => [Mood.neutral, `Right, I'd better go play some games then!`],
                    goto('tag_start'),
                ],
                `Bye!`,
                [player => [Mood.neutral, `Bye!`], kamfreena => [Mood.happy, `See you back here soon I hope!`]],
            ],
        ],
    );
};

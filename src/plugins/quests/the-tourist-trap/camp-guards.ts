import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { dealDamage } from '@plugins/combat/core/hits';
import { Mood } from '@plugins/quests/mesanim';
import { takeExactly } from '@plugins/travel/fare';
import { GUARDS, isBelow, isSeenThrough, locksUp, looksLikeSlave, nearest } from './guards';
import { ANA_IN_BARREL, PINEAPPLE, Stage, carries, holdsAna, isDone, reaches, stageOf, stateOf, update } from './stages';
import { comesTo, talks } from './talk';

/**
 * What the guards of the camp say: camp_guard.rs2. They have time for slaves alone. One of them, before the cave that leads deeper into the mine, has a
 * weakness for pineapples; another helps with the lift; a third minds the prison.
 */
const BOXED_ANA = { npc: 'rs:ana:4982', key: 'ana', name: 'Ana (in a Barrel)' };

const isFoundOut = (player: Player): Promise<void> => locksUp(player);
const putsOnLift = (player: Player): void => {
    takeExactly(player, [ANA_IN_BARREL, 1]);
    update(player, { ana: 'lift' });
    reaches(player, Stage.anaOnLift);
};

const nothingReally = (): DialogueTree => [
    player => [Mood.neutral, `Er nothing really.`],
    guard => [Mood.neutral, `Okay... so move along and get on with your work.`],
];
const anotherArea = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I'd like to mine in a different area.`],
    guard => [
        Mood.happy,
        `Oh, you want to work in another area of the mine eh? <col=0000ff>--The guard seems pleased with his rhetorical question.--</col> Well, I can understand that! A change is as good as a rest they say.`,
    ],
    options => [
        `Huh, fat chance of a rest for me.`,
        [
            player => [Mood.neutral, `Huh, fat chance of a rest for me.`],
            execute(() => {
                player.sendMessage('The guard cuffs you around head.');
                dealDamage(player, { damage: 1 });
            }),
            guard => [Mood.angry, `You miserable whelp! Get back to work!`],
        ],
        `Yes sir, you're quite right sir.`,
        [
            player => [Mood.neutral, `Yes sir, you're quite right sir.`],
            guard => [
                Mood.happy,
                `Of course I'm right. And what goes around comes around as they say. And it's been absolutely ages since I've had anything different to eat.`,
            ],
            guard => [
                Mood.happy,
                `What I wouldn't give for some whole, fresh, ripe and juicy pineapple for a change. And those Tenti's have the best pineapple in this entire area.`,
            ],
            text => `The guard winks at you.`,
            guard => [Mood.neutral, `I'm sure you get my meaning...`],
            execute(() => reaches(player, Stage.wantsPineapple)),
            options => [
                `How am I going to get some pineapples around here?`,
                [leadTo(whereFromPineapples)],
                `Yes sir, we understand each other perfectly.`,
                [leadTo(weUnderstand)],
                `What are the Tenti's?`,
                [leadTo(whatAreTentis)],
            ],
        ],
    ],
];
const whereFromPineapples = (): DialogueTree => [
    player => [Mood.neutral, `How am I going to get some pineapples around here?`],
    guard => [
        Mood.neutral,
        `Well, that's not my problem is it? Also, I know that you slaves trade your items down here. I'm sure that if you're resourceful enough, you'll come up with the goods.`,
    ],
    guard => [
        Mood.neutral,
        `Now, get along and do some work, before we're both in for it. And remember, I prefer my pineapples whole, not chopped up with all the juice gone.`,
    ],
];
const weUnderstand = (): DialogueTree => [
    player => [Mood.neutral, `Yes sir, we understand each other perfectly.`],
    guard => [Mood.neutral, `Okay, good then. And remember, I prefer my pineapples whole, not chopped up with all the juice gone.`],
    text => `The guard moves back to his post and winks at you knowingly.`,
];
const whatAreTentis = (): DialogueTree => [
    player => [Mood.neutral, `What are the Tenti's?`],
    guard => [
        Mood.neutral,
        `Well! You don't come from around here do you? The Tenti's are the nomadic people west of here. They live in tents, so we call them the Tenti's. They have great pineapples! I'm sure you get my meaning?`,
    ],
    options => [
        `How am I going to get some pineapples around here?`,
        [leadTo(whereFromPineapples)],
        `Yes sir, we understand each other perfectly.`,
        [leadTo(weUnderstand)],
    ],
];
const whatIsThing = (): DialogueTree => [
    player => [Mood.quiz, `What is this thing?`],
    guard => [Mood.bored, `It is quite clearly a lift. Any fool can see that it's used to transport rock to the surface.`],
    options => [`Can I use this?`, [leadTo(mayUseIt)], `Ok, thanks.`, [leadTo(okThanks)]],
];
const okThanks = (): DialogueTree => [player => [Mood.neutral, `Ok, thanks.`]];
const mayUseIt = (): DialogueTree => [
    player => [Mood.neutral, `Can I use this?`],
    guard => [
        Mood.bored,
        `Of course not, you'd be doing me out of a job. Anyway, you haven't got any barrels that need to go to the surface.`,
    ],
    guard => [Mood.bored, `Now, move along and get some work done before you get a good beating.`],
    options => [`What is this thing?`, [leadTo(whatIsThing)], `Ok, thanks.`, [leadTo(okThanks)]],
];
const offersHand = (player: Player): DialogueTree => [
    text => `The guard notices the barrel (with Ana in it) that you're carrying.`,
    guard => [Mood.quiz, `Hey, that Barrel looks heavy, do you need a hand?`],
    options => [
        `Yes please.`,
        [
            player => [Mood.neutral, `Yes please.`],
            text => `The guard comes over and helps you. He takes one end of the barrel.`,
            guard => [Mood.neutral, `Blimey! This is heavy!`],
            ana => [Mood.angry, `Why you cheeky....!`],
            guard => [Mood.shock, `<col=0000ff>~ The guard looks around, surprised at Ana's outburst. ~</col> What was that?`],
            player => [Mood.shifty, `Oh, it was nothing.`],
            guard => [Mood.confused, `I could have sworn I heard something!`],
            ana => [Mood.angry, `Yes you did you ignoramus.`],
            guard => [Mood.angry, `What was that you said?`],
            options => [
                `I said you were very gregarious!`,
                [
                    player => [Mood.happy, `I said you were very gregarious!`],
                    ana => [Mood.angry, `You creep!`],
                    guard => [Mood.happy, `Oh, right, how very nice of you to say so. <col=000080>-- The guard seems flattered. --</col>`],
                    guard => [Mood.neutral, `Anyway, let's get this barrel up to the surface, plenty more work for you to do!`],
                    text => `The guard places the barrel carefully on the lift platform.`,
                    execute(() => putsOnLift(player)),
                    guard => [
                        Mood.neutral,
                        `Oh, there's no one operating the lift up top, hope this barrel isn't urgent? You'd better get back to work!`,
                    ],
                ],
                `Oh, nothing.`,
                [
                    player => [Mood.shifty, `Oh, nothing.`],
                    guard => [Mood.angry, `I heard you say something, now spit it out!`],
                    comesTo(player, () => isFoundOut(player)),
                ],
            ],
        ],
        `No thanks, I can manage.`,
        [player => [Mood.neutral, `No thanks, I can manage.`], guard => [Mood.bored, `Ok, fair enough, I was only offering.`]],
    ],
];

// --- Pineapples ---

const enjoys = (player: Player): DialogueTree => [
    player => [Mood.shifty, `Hey... I have something for you!`],
    item => [PINEAPPLE, `You show the Tenti pineapple to the guard.`],
    execute(() => {
        takeExactly(player, [PINEAPPLE, 1]);
        reaches(player, Stage.gavePineapple);
    }),
    guard => [
        Mood.happy,
        `Great! Just what I've been looking for! Mmmmmmm... Delicious!! This is soo nice! Mmmmm, *SLURP* Yummmm... Oh yes, this is great.`,
    ],
    player => [Mood.quiz, `So, can I go through now please?`],
    guard => [Mood.happy, `Yes, yes, of course... a deal's a deal!`],
];
const spitsOut = (player: Player, key: string): DialogueTree => [
    guard => [Mood.happy, `Oh great!`],
    execute(() => takeExactly(player, [key, 1])),
    item => [
        key,
        `The guard rolls his eyes in glee and takes a bite of the pineapple. His face turns from pleasure to pain as he spits the mouthful of pineapple out.`,
    ],
    guard => [
        Mood.angry,
        `Yeuch! That's awful! That's not Tenti pineapple! It's got no juice! Get me some Tenti pineapple if you know what's good for you. A whole one so I can see that it's good!`,
    ],
];
export const FRUIT = [PINEAPPLE, 'rs:pineapple', 'rs:pineapple_ring', 'rs:pineapple_chunks'];
/** The two before the cave, by the tile they keep to. */
const isBeforeCave = ({ initialPosition: { x, y } }: Npc): boolean => x >= 3276 && x <= 3281 && y >= 9412 && y <= 9418;
export const holdsOutFruit = async ({ player, npc, item }: ItemOnNpcAction): Promise<void> => {
    const { key } = findItem(item.itemId)!;
    const stage = stageOf(player);
    if (!isBeforeCave(npc)) {
        await talkToGuard({ player, npc });
        return;
    }
    const isWanted = stage >= Stage.learnedDarts && stage < Stage.gavePineapple;
    await dialogue(
        [player, { npc, key: 'guard' }],
        stage >= Stage.gavePineapple || (key === PINEAPPLE && !isWanted)
            ? [guard => [Mood.angry, `Yeah, whaddya want... get out of here!`]]
            : key === PINEAPPLE
              ? enjoys(player)
              : spitsOut(player, key),
    );
};

// --- Who stands where ---

const beforeCave = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (stage >= Stage.gavePineapple) {
        return [
            guard => [
                Mood.happy,
                `That pineapple was just delicious, many thanks. I don't suppose you could get me another? <col=000080>-- The guard looks at you pleadingly.</col>`,
            ],
            player => [
                Mood.angry,
                `You must be joking! The last one I gave you cost me double shifts working copper ore! You should be grateful you got one at all.`,
            ],
            guard => [Mood.angry, `Alright, alright, I was only asking!`],
        ];
    }
    if (stage === Stage.learnedDarts && carries(player, PINEAPPLE)) {
        return enjoys(player);
    }
    return [
        guard => [Mood.angry, `Yeah, what do you want?`],
        options => [`Er nothing really.`, [leadTo(nothingReally)], `I'd like to mine in a different area.`, [leadTo(anotherArea)]],
    ];
};
const byLift = (player: Player): DialogueTree =>
    holdsAna(player)
        ? offersHand(player)
        : [
              guard => [Mood.neutral, `Yes, what do you want?`],
              options => [
                  `Nothing thanks - sorry for disturbing you.`,
                  [
                      player => [Mood.shifty, `Nothing thanks - sorry for disturbing you.`],
                      guard => [Mood.angry, `Well... I guess that's okay, get on your way though.`],
                  ],
                  `Your head on a stick.`,
                  [
                      player => [Mood.neutral, `Your head on a stick.`],
                      guard => [Mood.angry, `Why you ungrateful whelp.. I'll teach you some manners.`],
                      comesTo(player, () => locksUp(player)),
                  ],
              ],
          ];
const byPrison: DialogueTree = [
    guard => [Mood.angry, `Yeah, what do you want?`],
    options => [
        `What are you guarding?`,
        [
            player => [Mood.neutral, `What are you guarding?`],
            guard => [
                Mood.neutral,
                `I'm guarding troublesome prisoners. They think they can get away with attacking the guards. Well, we taught them a thing or two.`,
            ],
        ],
        `Oh, nothing sorry for disturbing you.`,
        [
            player => [Mood.neutral, `Oh, nothing sorry for disturbing you.`],
            guard => [Mood.neutral, `I should think so too, now get back to work.`],
        ],
    ],
];
const near = ({ initialPosition }: Npc, x: number, y: number): boolean => initialPosition.x === x && initialPosition.y === y;

/** Those who go their rounds ask what one is looking at (Old School's Transcript:Guard (Desert Mining Camp)). */
export const talkToGuard = async ({ player, npc }: Pick<NpcInteractionAction, 'player' | 'npc'>): Promise<void> => {
    if (!looksLikeSlave(player) && !isDone(player)) {
        await isSeenThrough(player, npc);
        return;
    }
    const isAtCave = isBeforeCave(npc);
    const isAtLift = near(npc, 3291, 9423);
    if (isAtCave) {
        player.sendMessage(`This guard looks as if he's been down here a while.`);
    } else if (!isBelow(npc.position)) {
        player.sendMessage(`This guard looks as if he's been in the sun for a while.`);
    }
    await talks(
        [player, { npc, key: 'guard' }, BOXED_ANA],
        isAtCave
            ? beforeCave(player)
            : isAtLift
              ? byLift(player)
              : near(npc, 3293, 9435)
                ? byPrison
                : [guard => (isBelow(npc.position) ? [Mood.angry, `What are you looking at?`] : [Mood.neutral, `Move along now...`])],
    );
};

// --- The lift ---

export const BUCKET = 18951;
const LIFTMAN_WITHIN = 8;
export const looksAtBucket = async ({ player }: ObjectInteractionAction): Promise<void> => {
    await dialogue(
        [player],
        [
            text =>
                `This looks like a lift of some sort. You see barrels of rocks being placed on the lift and they're hauled up to the surface.`,
        ],
    );
};
export const usesBucket = async ({ player }: ObjectInteractionAction | ItemOnObjectAction): Promise<void> => {
    const npc = nearest(player, GUARDS, LIFTMAN_WITHIN);
    if (!npc) {
        return;
    }
    await talks(
        [player, { npc, key: 'guard' }, BOXED_ANA],
        stateOf(player).ana === 'lift'
            ? [
                  guard => [
                      Mood.neutral,
                      `Hey, you'd better go and operate that lift yourself if you want that big heavy barrel to go anywhere.`,
                  ],
              ]
            : holdsAna(player)
              ? offersHand(player)
              : [
                    guard => [Mood.quiz, `Hey there, what do you want?`],
                    options => [`What is this thing?`, [leadTo(whatIsThing)], `Can I use this?`, [leadTo(mayUseIt)]],
                ],
    );
};

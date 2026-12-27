import type { NpcDefeatAction } from '@engine/action/pipe/npc-defeat.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { schedule } from '@engine/world/task';
import { callOffFight, endFightsWith } from '@plugins/combat/core/call-off';
import { combatStateOf, topDamageDealer } from '@plugins/combat/core/combat-state';
import { die } from '@plugins/combat/core/death';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { ARMADYLS_PENDANT, DONE, IN_BOX, LUCIENS_PENDANT, STAFF, Stage, completes, goesFrom, isDone, owns, stageOf } from './stages';

/** Lucien, who wants the Staff of Armadyl: lucien.rs2. */
const givesPendant = (player: Player): void => giveOrDrop(player, { itemId: gameId(LUCIENS_PENDANT), amount: 1 });

const thatIsALaugh = (player: Player): DialogueTree => [
    player => [Mood.happy, `That sounds like a laugh!`],
    lucien => [
        Mood.sad,
        `It's not as easy as it sounds.\nThe monster can only be killed with a weapon of ice.\nThere are many other dangers.`,
    ],
    player => [Mood.happy, `I'm up for it!`],
    lucien => [Mood.neutral, `Take this pendant. Without it you will not be able to enter the Chamber of Fear.`],
    execute(() => {
        if (stageOf(player) === Stage.notStarted) {
            goesFrom(player, Stage.notStarted, Stage.started);
            givesPendant(player);
        }
    }),
    item => [LUCIENS_PENDANT, `Lucien has given you a pendant!`, IN_BOX],
    lucien => [Mood.sad, `I cannot stay here much longer.`],
    lucien => [Mood.neutral, `I will be in the forest north of Varrock.\nI have a small holding up there.`],
];

const farTooDangerous = (): DialogueTree => [
    player => [Mood.sad, `Oh no! Sounds far too dangerous!`],
    lucien => [Mood.angry, `Wimp! Call yourself a hero?! My daughter is more of a hero than you!`],
];

const theReward = (): DialogueTree => [
    player => [Mood.happy, `What's the reward?`],
    lucien => [Mood.neutral, `I see you are the mercenary type.`],
    player => [Mood.neutral, `It's a living.`],
    lucien => [Mood.happy, `I will reward you well if you bring me the staff.`],
    options => [
        `That sounds like a laugh!`,
        [leadTo(thatIsALaugh)],
        `I'll pass this time.`,
        [player => [Mood.neutral, `I'll pass this time.`], lucien => [Mood.sad, `Hmph.`]],
    ],
];

const seeksHero: DialogueTree = [
    lucien => [Mood.neutral, `I seek a hero to go on an important mission!`],
    options => [
        `I'm a mighty hero!`,
        [
            player => [Mood.angry, `I am a mighty hero!`],
            lucien => [
                Mood.neutral,
                `I require the Staff of Armadyl. It is in the deserted Temple of Ikov, near Hemenster, north east of here.`,
            ],
            lucien => [Mood.angry, `Take care hero! There is a dangerous monster somewhere in the temple!`],
            options => [
                `Why can't you get it yourself?`,
                [
                    player => [Mood.confused, `Why can't you get it yourself?`],
                    lucien => [Mood.angry, `The guardians of the Staff of Armadyl fear me!`],
                    lucien => [Mood.sad, `They have set up a magical barrier which even my power cannot overcome!`],
                    options => [
                        `That sounds like a laugh!`,
                        [leadTo(thatIsALaugh)],
                        `Oh no! Sounds far too dangerous!`,
                        [leadTo(farTooDangerous)],
                        `What's the reward?`,
                        [leadTo(theReward)],
                    ],
                ],
                `That sounds like a laugh!`,
                [leadTo(thatIsALaugh)],
                `Oh no! Sounds far too dangerous!`,
                [leadTo(farTooDangerous)],
                `What's the reward?!`,
                [leadTo(theReward)],
            ],
        ],
        `Yep, lots of heros about these days.`,
        [
            player => [Mood.neutral, `Yep, lots of heros about these days.`],
            lucien => [Mood.neutral, `Well if you see any be sure to point them in my direction.`],
        ],
    ],
];

const givesAnother = (player: Player, mood: (typeof Mood)[keyof typeof Mood], says: string): DialogueTree => [
    player => [Mood.sad, `I've lost the pendant you gave me.`],
    lucien => [mood, says],
    execute(() => {
        if (!owns(player, LUCIENS_PENDANT)) {
            givesPendant(player);
        }
    }),
    item => [LUCIENS_PENDANT, `Lucien has given you another pendant!`, IN_BOX],
];

const isStillHere = (player: Player): DialogueTree => [
    lucien => [Mood.angry, `I told you not to meet me here again!`],
    ...(!owns(player, LUCIENS_PENDANT)
        ? givesAnother(player, Mood.angry, `Imbecile!`)
        : isDone(player)
          ? []
          : [
                player => [Mood.confused, `Sorry! Can you remind me of my mission?`],
                lucien => [Mood.angry, `My patience grows thin hero!`],
                lucien => [Mood.neutral, `I need the Staff of Armadyl. It's in the Temple of Ikov, near Hemenster, north east of here.`],
            ]),
];

const wasThoughtDead = (player: Player): DialogueTree => [
    player => [Mood.angry, `I thought I killed you?!`],
    lucien => [Mood.evillaugh, `Ha! Ha! Ha!`],
    lucien => [Mood.angry, `You can not kill me human!`],
    ...(owns(player, LUCIENS_PENDANT) ? [] : givesAnother(player, Mood.angry, `Have another, it will remind you of my power!`)),
];

export const talkAtInn = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const stage = stageOf(player);
    const tree = stage === Stage.notStarted ? seeksHero : stage === DONE.forArmadyl ? wasThoughtDead(player) : isStillHere(player);
    await dialogue([player, { npc, key: 'lucien' }], tree);
};

const NOT_YET: DialogueTree[number] = player => [Mood.neutral, `No, not yet.`];
const COMPLETED = 'You have completed the Temple of Ikov quest.';

export const talkAtHouse = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    if (isDone(player)) {
        player.sendMessage(COMPLETED);
        return;
    }
    let isGiven = false;
    const mayGive = stageOf(player) === Stage.crossedLava && player.inventory.has(STAFF);
    const over = await dialogue(
        [player, { npc, key: 'lucien' }],
        [
            lucien => [Mood.neutral, `Have you got the Staff of Armadyl yet?`],
            ...(!mayGive
                ? [NOT_YET]
                : [
                      options => [
                          `Yes! Here it is.`,
                          [
                              player => [Mood.happy, `Yes! Here it is.`],
                              item => [STAFF, `You give Lucien the Staff of Armadyl.`, IN_BOX],
                              lucien => [Mood.angry, `Muhahahhahahaha!`],
                              lucien => [
                                  Mood.angry,
                                  `I can feel the power of the staff running through me! I will be more powerful and they shall bow down to me!`,
                              ],
                              lucien => [Mood.happy, `I suppose you want your reward? I shall grant you much power!`],
                              execute(() => (isGiven = true)),
                          ],
                          `No, not yet.`,
                          [NOT_YET],
                      ],
                  ]),
        ],
    );
    if (over && isGiven && player.removeFirstItem(STAFF) !== -1) {
        completes(player, 'forLucien');
    }
};

const TRICKS_THE_MIND = 805;

/** Nobody fights him but who has been asked to and wears Armadyl's pendant: whether this one may. */
export const mayAttackLucien = (player: Player): boolean =>
    stageOf(player) === Stage.helpsArmadyl && player.isItemEquipped(ARMADYLS_PENDANT);

export const refusesFight = async (player: Player, lucien: Npc): Promise<void> => {
    if (isDone(player)) {
        player.sendMessage(COMPLETED);
        return;
    }
    await dialogue([player, { npc: lucien, key: 'lucien' }], [lucien => [Mood.neutral, `You don't want to attack me. I am your friend.`]]);
    // However the box was shut
    if (!(await waitsThere(player, 0))) {
        return;
    }
    lucien.playAnimation(TRICKS_THE_MIND);
    if (await waitsThere(player, 1)) {
        await dialogue([player], [text => `You decide not to attack Lucien. He is your friend.`]);
    }
};

const speaksHisLast = new WeakSet<Npc>();
/**
 * Whoever leaves his last words unclicked has the quest done and keeps them on the screen, but he falls, so that others need not wait for them.
 * UNVERIFIED (CQ-117): ours; in Lost City he stands there until the click.
 */
const WAITS_FOR_CLICK = 100;

/** Beaten by who was asked to, he stands and speaks; the quest ends with that, and then he falls. Not lost by leaving meanwhile. */
export const isBeaten = async ({ npc, killer, spare }: NpcDefeatAction): Promise<void> => {
    const hero = topDamageDealer(combatStateOf(npc)) ?? killer;
    if (!hero || !isPlayer(hero) || stageOf(hero) !== Stage.helpsArmadyl) {
        return;
    }
    spare();
    if (speaksHisLast.has(npc)) {
        return;
    }
    speaksHisLast.add(npc);
    // His own fight as well: his next blow would shut the box he speaks in
    endFightsWith(npc);
    callOffFight(npc, hero);
    const ends = evenIfTheyLeave(hero, () => {
        completes(hero, 'forArmadyl');
        speaksHisLast.delete(npc);
        void die(npc, hero, { atOnce: true });
    });
    // One struck in this very tick lands in the next
    await schedule(1);
    if (hero.inWorld) {
        const speaks = dialogue(
            [hero, { npc, key: 'lucien' }],
            [lucien => [Mood.angry, `You have defeated me for now! I shall reappear in the North!`]],
        ).catch(() => false);
        await Promise.race([speaks, schedule(WAITS_FOR_CLICK)]);
    }
    ends();
};

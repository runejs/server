import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { COMPLETE, MARK, SCROLL, Stage, isForHazeel, stageOf } from './stages';

/**
 * Butler Jones, whom nobody but the player suspects: butler_jones.rs2. The words are in the later games' transcripts too, but for four lines; the faces are
 * Lost City's.
 */
const howLong: DialogueTree = [
    player => [Mood.quiz, `How long have you worked here?`],
    jones => [Mood.neutral, `Long enough to know the Carnilleans are not as innocent or noble as they seem.`],
];

const says = (player: Player): DialogueTree => {
    const forHazeel = isForHazeel(player);
    switch (stageOf(player)) {
        case COMPLETE:
            return forHazeel
                ? [
                      player => [Mood.neutral, `Hello there.`],
                      jones => [Mood.neutral, `It's an honour to be in your presence again, adventurer. I hope things are well?`],
                      player => [Mood.neutral, `Not bad, thanks. Yourself?`],
                      jones => [
                          Mood.neutral,
                          `Unfortunately, I am still forced to deal with this insufferable family. Many generations have passed, but they are still the enemy. As such, they must be kept a close eye on.`,
                      ],
                      jones => [
                          Mood.neutral,
                          `Still, I have no doubt that the time will soon come for me to leave this place. Our lord will certainly have need of me elsewhere once his current work is complete.`,
                      ],
                      player => [Mood.neutral, `I see. Well good luck with it all.`],
                  ]
                : [
                      player => [Mood.neutral, `Hello stranger.`],
                      jones => [Mood.neutral, `Why hello there.`],
                      player => [Mood.quiz, `I take it you're the new butler...?`],
                      jones => [Mood.neutral, `That's right. I hear that they had some problems with the last one.`],
                      player => [Mood.neutral, `Yes, you could say that...`],
                  ];
        case Stage.gaveOrFound:
            if (!forHazeel) {
                return [
                    jones => [
                        Mood.angry,
                        `Cretin. Did you think you could 'save the day' just by accusing me? We've been planning this for YEARS. your meddling has been nothing more than a minor inconvenience.`,
                    ],
                    jones => [
                        Mood.angry,
                        `When Lord Hazeel returns, the likes of you and the arrogant Carnilleans will be first to suffer his vengeance.`,
                    ],
                    player => [Mood.angry, `Not if I can help it!`],
                    jones => [Mood.angry, `That's basically my point. You cannot help it. Now begone!`],
                ];
            }
            return [
                player => [Mood.neutral, `Hello Jones.`],
                jones => [Mood.neutral, `Have you recovered the scroll?`],
                ...(player.inventory.has(SCROLL)
                    ? [
                          player => [Mood.happy, `I have it right here.`],
                          jones => [Mood.shock, `Incredible!`],
                          jones => [
                              Mood.neutral,
                              `Quick, get it back to our hideout! These are glorious times indeed adventurer, when the mighty Hazeel returns things are REALLY going to change around here!`,
                          ],
                      ]
                    : [
                          player => [Mood.confused, `Uh... yeah... about that.. I don't exactly have it right now...`],
                          jones => [
                              Mood.angry,
                              `Incompetent fool! The future of our entire plans relies on that scroll! You MUST find it and take it back to our hideout as soon as possible!`,
                          ],
                      ]),
            ];
        case Stage.didTask:
            if (!forHazeel) {
                return [
                    player => [Mood.neutral, `Jones. We need to talk.`],
                    jones => [Mood.quiz, `Yes? You need some help with your quest?`],
                    player => [Mood.angry, `Drop the act Jones. I know you're in league with the cultists.`],
                    jones => [Mood.shock, `W-what? N-no I'm not, don't be silly!`],
                    player => [Mood.angry, `Listen pal, I went to your hideout, I heard them talking about you. You're fooling nobody.`],
                    jones => [
                        Mood.angry,
                        `You think you're so smart don't you? You might think you know what's going on but you have no idea.`,
                    ],
                    player => [Mood.neutral, `I know all I need to know and when I reveal the truth you're going directly to jail.`],
                    jones => [
                        Mood.angry,
                        `Oh, you think so do you? You think that silly old fool Ceril will take YOUR word over MINE? He trusts me completely!`,
                    ],
                    player => [Mood.neutral, `We'll see about that.`],
                    jones => [Mood.angry, `This is your last warning adventurer: keep your nose out of our business.`],
                ];
            }
            return [
                ...(player.isItemEquipped(MARK)
                    ? [
                          jones => [Mood.happy, `Hello again friend. I see you have the mark now; You should keep it covered up.`],
                          player => [Mood.confused, `That? Oh, it's nothing. Just an old amulet.`],
                      ]
                    : [
                          jones => [Mood.happy, `Hello again friend. I see you decided to keep the mark of Hazeel discreetly about you.`],
                          player => [Mood.confused, `Mark of Hazeel? I'm sure I don't know what you mean.`],
                      ]),
                jones => [
                    Mood.happy,
                    `You don't have to pretend with me, friend! Our cause is one and the same; the sooner Lord Hazeel is avenged the better for this city... and for us!`,
                ],
                player => [Mood.quiz, `So do you have any idea where the scroll with the enchantment is?`],
                jones => [
                    Mood.neutral,
                    `No idea I'm afraid. I KNOW it's somewhere in this house, but for the life of me I can't find it anywhere. I've searched high and low for it!`,
                ],
                player => [Mood.quiz, `And Sir Ceril doesn't suspect a thing?`],
                jones => [Mood.neutral, `Ha! That silly old fool? He can't see the forest for the trees.`],
                player => [Mood.neutral, `I'll keep on looking then...`],
            ];
        case Stage.pouredPoison:
            return [
                player => [Mood.neutral, `Hello there.`],
                jones => [
                    Mood.neutral,
                    `Hello friend. I heard about your handiwork. Quite amusing really. I'm sure Hazeel will be pleased anyway; Keep up the good work!`,
                ],
            ];
        case Stage.tookSide:
            return howLong;
        case Stage.started:
            return [
                player => [Mood.quiz, `Hello. What is this building?`],
                jones => [
                    Mood.neutral,
                    `This is the home of Sir Ceril Carnillean of the noble Carnillean family. You're welcome to look around, but I'm afraid I'll have to keep an eye on you.`,
                ],
                jones => [
                    Mood.neutral,
                    `Recently we've been having a real problem with thieves and strange cultists coming out of the forest for some reason.`,
                ],
                player => [Mood.neutral, `That's a shame.`],
                jones => [Mood.neutral, `Yes, well, these things are bound to happen when you're as wealthy as the Carnilleans.`],
                options => [
                    `Have you any more info on the Carnilleans?`,
                    [
                        player => [Mood.quiz, `Have you any more info on the Carnilleans?`],
                        jones => [
                            Mood.neutral,
                            `There's a lot I could tell you about the Carnillean family history. However, I'm afraid if I did speak about such matters I would be at risk of losing my job.`,
                        ],
                    ],
                    `How long have you worked here?`,
                    howLong,
                    `Ok then, take care.`,
                    [player => [Mood.neutral, `Ok then, take care.`], jones => [Mood.neutral, `You too.`]],
                ],
            ];
        default:
            return [
                player => [Mood.neutral, `Hello there.`],
                jones => [Mood.neutral, `Hello. How are you today?`],
                player => [Mood.neutral, `Good thank you, and yourself?`],
                jones => [Mood.neutral, `Fine and dandy.`],
            ];
    }
};

export const talkToJones = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await dialogue([player, { npc, key: 'jones' }], says(player));
};

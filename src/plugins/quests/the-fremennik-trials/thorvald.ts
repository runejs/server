import { NOTHING_INTERESTING } from '@engine/action/nothing-interesting';
import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { isFremennik, isUnderWay, takesOn, trialOf } from './stages';
import { bothAs, orOfTheFlower } from './trades';

/** Thorvald the Warrior: viking_thorvald.rs2. */
export const THORVALD = 'rs:thorvald_the_warrior';

const takesPart = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello!`],
    thorvald => [Mood.neutral, `Hello yourself, outerlander. What brings you to dare speak to a mighty Fremennik warrior such as myself?`],
    player => [Mood.quiz, `Erm... are you a member of the council?`],
    thorvald => [
        Mood.neutral,
        `The Fremennik council of elders? Why, of course I am. I am recognised as one the clans mightiest warriors. What is it to you outerlander?`,
    ],
    player => [Mood.quiz, `Well... I was wondering if you could vote for me to become a Fremennik.`],
    thorvald => [Mood.laugh, `An outerlander wishes to become a Fremennik!?!? Ha! That is priceless!`],
    thorvald => [
        Mood.neutral,
        `Well, let us say that I am not totally against this concept. As a warrior, I appreciate the value of brave and powerful warriors to our clan,`,
    ],
    thorvald => [
        Mood.neutral,
        `and even though you may be an outerlander, I will not hold this against you if you can prove yourself to be fierce of heart in a combat situation to me.`,
    ],
    player => [Mood.neutral, `So how can I prove that? You want to fight me? Come on then, bring it on! Right here, right now, buddy!`],
    thorvald => [Mood.laugh, `Hahahahaha! You certainly show some spirit for an outerlander!`],
    thorvald => [
        Mood.neutral,
        `But spirit does not always make a good warrior. It takes both skill and spirit to be so. I have a test that I give all Fremenniks on their path to be a member of the clan.`,
    ],
    thorvald => [
        Mood.neutral,
        `My test will challenge both your combat prowess and your bravery equally. Should you pass it you will earn my vote at the council, and more importantly my respect for you as a warrior.`,
    ],
    thorvald => [Mood.quiz, `So what say you, outerlander? Are you prepared for the battle?`],
    options => [
        `Yes`,
        [
            execute(() => takesOn(player, 'thorvald')),
            player => [Mood.neutral, `Am I prepared? I'll show you what combat's all about, you big sissy barbarian type guy!`],
            thorvald => [Mood.laugh, `Hahahahaha! I'm beginning to like you already, outerlander!`],
            thorvald => [
                Mood.neutral,
                `Then allow me to present you with my challenge; This ladder here will take you to a place of combat. I have placed a special warrior down there to challenge you.`,
            ],
            thorvald => [
                Mood.neutral,
                `Battle him to the death, and you will pass my challenge. If at any point you wish to leave combat, simply climb back up the ladder, to leave that place.`,
            ],
            thorvald => [
                Mood.neutral,
                `You must defeat him three times to prove that you are worthy. The fourth time that you fight him will be to the death, so do not show cowardice.`,
            ],
            player => [Mood.quiz, `Is that all? It will be easy!`],
            thorvald => [Mood.neutral, `No, there is one more important rule;`],
            thorvald => [Mood.neutral, `You may not enter the battleground with any armour or weaponry of any kind.`],
            thorvald => [
                Mood.neutral,
                `If you need to place your equipment into your bank account, I recommend that you speak to the seer, who knows a spell that will do that for you.`,
            ],
        ],
        `No`,
        [
            player => [Mood.neutral, `No thanks, I'm pretty sure that I can find someone else to vote for me.`],
            thorvald => [
                Mood.neutral,
                `Hmm, not so brave after all, outerlander? Perhaps it is for the best. I doubt you have what it takes to pass my challenge.`,
            ],
        ],
    ],
];

const ofTheFight: DialogueTree = [
    options => [
        `What do I have to do again?`,
        [
            player => [Mood.quiz, `So what do I have to do to earn your vote at the council again?`],
            thorvald => [
                Mood.neutral,
                `I will not offer my vote to anybody whose bravery in combat I do not trust completely. You must go down that ladder and fight your foe to the death.`,
            ],
        ],
        `Who is my opponent?`,
        [
            player => [Mood.quiz, `So, who is my opponent?`],
            thorvald => [
                Mood.neutral,
                `Ah, a wise question before entering combat. His name is Koschei the deathless. He is something of a mystery, even to us.`,
            ],
            thorvald => [
                Mood.neutral,
                `On one of our regular raiding parties, our longship discovered a man in the frozen waters far north-east of here. We took him aboard our ship, thinking he must be dead.`,
            ],
            thorvald => [
                Mood.neutral,
                `To our amazement he was perfectly healthy, even though he must have been in those deadly icey waters for many weeks.`,
            ],
            thorvald => [
                Mood.neutral,
                `He has no memory of who he is, or how he came to be there, except for his own name: Koschei. We named him 'The Deathless' because he is seemingly unkillable!`,
            ],
            thorvald => [
                Mood.shock,
                `Any combat technique used against him, he learns instantly! He also apparently can heal himself from any wound at will! When he attacks, his weapon moves like a whirlwind!`,
            ],
            thorvald => [
                Mood.neutral,
                `He can hide his combat level from his opponents at will as well! He is truly a horribly fierce opponent to face! I am only glad that he has chosen to stay here with us!`,
            ],
            thorvald => [
                Mood.neutral,
                `The daylight makes him feel weak, so we have built him his own battleground beneath this building, where he can train his fiercesome skills without being disturbed.`,
            ],
            player => [Mood.quiz, `But he can't REALLY be unkillable...  ...can he?`],
            thorvald => [
                Mood.neutral,
                `Some say he cannot die, for he has hidden his heart outside of his body to be kept forever safe in a duck egg.`,
            ],
            thorvald => [
                Mood.neutral,
                `Others say he has been cursed by the gods to wander this land forever, never knowing any peace in his life, but only combat.`,
            ],
            thorvald => [
                Mood.neutral,
                `Some claim that the sword he carries is the source of all his power, and if he should lose it, then exactly one minute later, he will turn back into his true form;`,
            ],
            thorvald => [Mood.neutral, `A weakened, lame, old man.`],
            player => [Mood.quiz, `And what do you believe?`],
            thorvald => [
                Mood.angry,
                `I believe you shouldn't look a gift horse in the mouth. He is a fearfully powerful warrior, but more importantly; He is on OUR side, not against us.`,
            ],
            thorvald => [
                Mood.neutral,
                `He is content testing the battle skills of anyone taking their Fremennik trials of manhood, and I am content knowing that should an enemy ever invade our town,`,
            ],
            thorvald => [
                Mood.neutral,
                `while our warriors are out on a raiding party, Koschei will be able to hold off ANY invader long enough for us to make our return.`,
            ],
        ],
        `Can't I do something else?`,
        [
            player => [
                Mood.sad,
                `I don't really like fighting that much... Isn't there something else I can do to earn your vote at the council of elders?`,
            ],
            thorvald => [Mood.neutral, `Yes of course outerlander! If you bring me five raw sardines then I will vote for you instead!`],
            player => [Mood.happy, `REALLY?!?!?`],
            thorvald => [Mood.laugh, `HAHAHAHAHAHA! No, of course not! You are stupid, even by outerlander standards!`],
            thorvald => [Mood.neutral, `If you want my vote, you must pass my trial. It is as simple as that.`],
        ],
    ],
];

const ofThorvald = (player: Player): DialogueTree => {
    if (isFremennik(player)) {
        return [
            player => [Mood.neutral, `Howdy Thorvald!`],
            thorvald => [
                Mood.neutral,
                `And greetings to you too. It is good to see new blood entering the Fremennik; we gain our strength by bringing new warriors into the tribe.`,
            ],
        ];
    }
    if (!isUnderWay(player)) {
        return [thorvald => [Mood.angry, `Leave me be, outerlander. I have nothing to say to the likes of you.`]];
    }
    const state = trialOf(player, 'thorvald');
    return orOfTheFlower(
        player,
        THORVALD,
        state === 'won'
            ? [
                  player => [Mood.quiz, `So can I count on your vote at the council of elders now Thorvald?`],
                  thorvald => [
                      Mood.neutral,
                      `Absolutely! I watched the entire battle, and was extremely impressed with your bravery in combat!`,
                  ],
              ]
            : state
              ? ofTheFight
              : [leadTo(takesPart)],
    );
};

export const talkToThorvald: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, ...bothAs(npc, 'thorvald')], ofThorvald(player));
};

export const sardineOnThorvald: itemOnNpcActionHandler = async ({ player, npc }) => {
    if (trialOf(player, 'thorvald') !== 'started') {
        player.sendMessage(NOTHING_INTERESTING);
        return;
    }
    await dialogue(
        [player, { npc, key: 'thorvald' }],
        [
            thorvald => [Mood.quiz, `I was only joking about the raw sardines outerlander.`],
            player => [Mood.sad, `Oh. Really? Oh. So I have to pass your combat trial?`],
            thorvald => [Mood.neutral, `Yes.`],
        ],
    );
};

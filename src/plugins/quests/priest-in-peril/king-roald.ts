import { type DialogueTree, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { COMPLETE, Stage, setStage, stageOf } from './stages';

/**
 * King Roald on Drezel: Lost City 377's roald_priestperil_dialogue, two words of it as Nhgp_fe9Ld4 (9 March 2013) shows them. To
 * anybody who has not finished the quest he says this in place of asking whether they have anything of importance to say. `king` is
 * the caller's key for him, and the player has greeted him.
 */
export const roaldOnDrezel = (player: Player): DialogueTree | null => {
    const stage = stageOf(player);
    if (stage >= COMPLETE) {
        return null;
    }
    if (stage >= Stage.meetBelow) {
        return [
            king => [Mood.quiz, `Have you ensured Misthalin's border is fully secured?`],
            player => [Mood.neutral, `Not yet. I'm working on it though.`],
            king => [Mood.neutral, `Good, good.`],
        ];
    }
    return LINES[stage](player);
};

const WHY_HE_CARES: DialogueTree = [
    king => [Mood.neutral, `Well, that is a slightly impertinent question to ask of your King, but I shall overlook it this time.`],
    king => [
        Mood.neutral,
        `As you are no doubt aware, this kingdom worships Saradomin, and is a peaceful place to live and prosper. The temple where Drezel lives stands`,
    ],
    king => [
        Mood.neutral,
        `on the Eastern border of Misthalin, and further East lie the evil lands of Morytania, a fearful land of undead monsters and Zamorakians.`,
    ],
    king => [
        Mood.neutral,
        `The sacred river Salve marks a natural border between our kingdoms, and the temple prevents any invasions to this land from Morytania.`,
    ],
    king => [
        Mood.neutral,
        `By keeping the water of the river blessed, our defences remain strong, as the fiends that inhabit Morytania cannot cross such a holy barrier.`,
    ],
    king => [
        Mood.neutral,
        `Drezel is the descendant of one of the original Saradominist priests who first blessed the river, and built the temple there.`,
    ],
    king => [
        Mood.neutral,
        `His job is to ensure nothing happens to the river at the source that might allow the evil Morytanians to invade this land. This is the reason`,
    ],
    king => [
        Mood.neutral,
        `why the lack of communication from him bothers me somewhat, although I am sure nobody would dare to try and attack our kingdom!`,
    ],
];

const LINES: { [stage: number]: (player: Player) => DialogueTree } = {
    [Stage.notStarted]: player => [
        king => [Mood.quiz, `Well hello there. What do you want?`],
        player => [Mood.neutral, `I am looking for a quest!`],
        king => [
            Mood.neutral,
            `A quest you say? Hmm, what an odd request to make of the king. It's funny you should mention it though, as there is something you can do for me.`,
        ],
        king => [
            Mood.quiz,
            `Are you aware of the temple east of here? It stands on the river Salve and guards the entrance to the lands of Morytania?`,
        ],
        player => [Mood.confused, `No, I don't think I know it...`],
        king => [
            Mood.neutral,
            `Hmm, how strange that you don't. Well anyway, it has been some days since last I heard from Drezel, the priest who lives there.`,
        ],
        king => [Mood.neutral, `Be a sport and go make sure that nothing untoward has happened to the silly old codger for me, would you?`],
        options => [
            `Sure.`,
            [
                execute(() => setStage(player, Stage.started)),
                player => [Mood.neutral, `Sure. I don't have anything better to do right now.`],
                king => [Mood.happy, `Many thanks adventurer! I would have sent one of my squires but they wanted payment for it!`],
            ],
            `No, that sounds boring.`,
            [
                player => [Mood.neutral, `No. That sounds boring.`],
                king => [
                    Mood.neutral,
                    `Yes, I dare say it does. I wouldn't even have mentioned it had you not seemed to be looking for something to do anyway.`,
                ],
            ],
        ],
    ],
    [Stage.started]: () => [
        king => [Mood.quiz, `Well hello there. What do you want?`],
        king => [Mood.neutral, `You have news of Drezel for me?`],
        // UNVERIFIED (CQ-121): the four choices and their faces. Both games have them, so August 2007 had; the words are RuneScape's, which are the older.
        // Lost City 377 has the second asked without a choice.
        options => [
            `Who's Drezel?`,
            [
                player => [Mood.quiz, `Who's Drezel?`],
                king => [
                    Mood.neutral,
                    `Drezel is the priest who lives in the Temple to the east of here. You're supposed to go make sure nothing's happened to him. Remember?`,
                ],
                player => [Mood.neutral, `Ooooooooh, THAT Drezel. Yup, I'll go do that then.`],
            ],
            `Where am I supposed to go again?`,
            [
                player => [Mood.quiz, `Where am I supposed to go again?`],
                king => [
                    Mood.neutral,
                    `The temple where Drezel lives is but a short journey east from here. It lies south of the cliffs, on the source of the river Salve.`,
                ],
                king => [Mood.neutral, `Don't worry, you can't miss it.`],
            ],
            `Why do you care about Drezel anyway?`,
            [player => [Mood.quiz, `Why do you care about Drezel anyway?`], ...WHY_HE_CARES],
            `Do I get a reward for this?`,
            [
                player => [Mood.quiz, `Do I get a reward for this?`],
                king => [
                    Mood.neutral,
                    `You will be rewarded in the knowledge that you have done the right thing and assisted the King of Misthalin.`,
                ],
                player => [Mood.neutral, `Soooooo...... that would be a 'no' then?`],
                king => [Mood.neutral, `That is correct.`],
            ],
        ],
    ],
    [Stage.agreedToKillDog]: () => [
        king => [Mood.neutral, `You have news of Drezel for me?`],
        player => [Mood.confused, `Well... I went to the temple like you asked me to... and I spoke to someone inside...`],
        king => [Mood.neutral, `Ah, well that must have been Drezel then. What did he say?`],
        player => [Mood.confused, `Well... he seemed to be having some kind of trouble. He asked for my help.`],
        king => [Mood.neutral, `Well I expect you to offer him your full assistance in whatever he needs.`],
        player => [Mood.neutral, `Well... okay then.`],
    ],
    [Stage.killedDog]: player => [
        king => [Mood.quiz, `Well hello there. What do you want?`],
        king => [Mood.neutral, `You have news of Drezel for me?`],
        player => [
            Mood.happy,
            `Yeah, I spoke to the guys at the temple and they said they were being bothered by that dog in the crypt, so I went and killed it for them. No problem.`,
        ],
        king => [Mood.shock, `YOU DID WHAT???`],
        king => [
            Mood.angry,
            `Are you mentally deficient??? That guard dog was protecting the route to Morytania! Without it we could be in severe peril of attack!`,
        ],
        player => [Mood.sad, `Did I make a mistake?`],
        king => [
            Mood.angry,
            `YES YOU DID!!!!! You need to get there right now and find out what is happening! Before it is too late for us all!`,
        ],
        player => [Mood.sad, `B-but Drezel TOLD me to...!`],
        king => [
            Mood.angry,
            `No, you absolute cretin! Obviously some fiend has done something to Drezel and tricked your feeble intellect into helping them kill that guard dog!`,
        ],
        execute(() => setStage(player, Stage.returnToDrezel)),
        king => [
            Mood.angry,
            `You get back there and do whatever is necessary to safeguard my kingdom from attack, or I will see you beheaded for high treason!`,
        ],
        player => [Mood.sad, `Y-yes your Highness.`],
    ],
    [Stage.returnToDrezel]: () => [
        king => [Mood.angry, `YOU! Why haven't you ensured the border with Morytania is secure yet?`],
        player => [Mood.sad, `Okay, okay... I'm going, I'm going... There's no need to shout...`],
        king => [Mood.angry, `NO NEED TO SHOUT???`],
        king => [
            Mood.angry,
            `Listen, and listen well, and see if your puny mind can comprehend this: if the border is not protected, then we are all at the mercy of the vampires!`,
        ],
        king => [Mood.angry, `I would say that me shouting at you for your incompetence is the LEAST of your worries right now. NOW GO!`],
    ],
    [Stage.findKey]: () => [
        king => [Mood.quiz, `You have news of Drezel for me?`],
        player => [Mood.sad, `I do indeed, sire. He has been imprisoned by some Zamorakian monks.`],
        king => [Mood.angry, `What? This is wholly unacceptable! I order you to do all that you can to free Drezel immediately!`],
        player => [Mood.neutral, `I was doing that anyway.`],
        king => [Mood.neutral, `Ah, I see. In that case keep up the good work.`],
    ],
    [Stage.unlockedCell]: () => [
        king => [Mood.quiz, `Have you freed Drezel yet?`],
        player => [Mood.neutral, `Well, I found the key to his cell and unlocked it, but there's a vampire in there stopping him leaving.`],
        king => [Mood.shock, `A vampire? Well, I order you to do something about it at once!`],
        player => [Mood.neutral, `Yeah, I was planning on doing that anyway.`],
        king => [Mood.neutral, `Good work! Always a place for quick thinkers in my kingdom!`],
    ],
    [Stage.pouredWater]: () => [
        king => [Mood.quiz, `Have you freed Drezel yet?`],
        player => [Mood.neutral, `Yes sire.`],
        king => [Mood.quiz, `Aha! Good work adventurer! What news of the border defences against Morytania?`],
        player => [Mood.confused, `I, uh, don't know about that...`],
        king => [
            Mood.angry,
            `Well get back and find out at once! This is a matter of national security and if I find out we are vulnerable I will hold you personally responsible!`,
        ],
        player => [Mood.neutral, `Yes sire.`],
    ],
};

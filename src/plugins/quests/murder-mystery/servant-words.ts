import type { DialogueTree } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/** What each of the mansion's six servants says to a helper of the guards: Lost City 377's scripts of theirs, the game's own misprints with them. */
export interface ServantWords {
    greets: DialogueTree;
    /** Asked who did it. */
    suspects: DialogueTree;
    wasWhere: DialogueTree;
    /** Asked for suspicious noises. */
    heard: DialogueTree;
    knowsOfPoison: DialogueTree;
}

export const SERVANTS: Record<string, ServantWords> = {
    'rs:donovan_the_family_handyman': {
        greets: [
            player => [Mood.neutral, `I'm here to help the guards with their investigation.`],
            servant => [Mood.neutral, `How can I help?`],
        ],
        suspects: [
            player => [Mood.neutral, `Who do you think is responsible?`],
            servant => [
                Mood.neutral,
                `Oh... I really couldn't say. I wouldn't really want to point any fingers at anybody. If I had to make a guess I'd have to say it was probably Bob though.`,
            ],
            servant => [
                Mood.neutral,
                `I saw him arguing with Lord Sinclair about some missing silverware from the Kitchen. It was a very heated argument.`,
            ],
        ],
        wasWhere: [
            player => [Mood.neutral, `Where were you at the time of the murder?`],
            servant => [
                Mood.confused,
                `Me? I was sound asleep here in the servants Quarters. It's very hard work as a handyman around here, There's always something to do!`,
            ],
        ],
        heard: [
            player => [Mood.neutral, `Did you hear any suspicious noises at all?`],
            servant => [Mood.confused, `Hmmm..... No, I didn't, but I sleep very soundly at night.`],
            player => [
                Mood.confused,
                `So you didn't hear any sounds of a struggle or any barking from the guard dog next to his study window?`,
            ],
            servant => [
                Mood.confused,
                `Now you mention it, no. It is odd I didn't hear anything like that. But I do sleep very soundly as I said and wouldn't necessarily have heard it if there was any such noise.`,
            ],
        ],
        knowsOfPoison: [
            player => [Mood.neutral, `Do you know why so much poison was bought recently?`],
            servant => [Mood.neutral, `Well, I do know Frank bought some poison recently to clean the family crest that's outside.`],
            servant => [
                Mood.neutral,
                `It's very old and rusty, and I couldn't clean it myself, so he said he would buy some cleaner and clean it himself. He probably just got some from that Poison Salesman who`,
            ],
            servant => [Mood.neutral, `You'd really have to ask him though.`],
        ],
    },
    'rs:hobbes': {
        greets: [
            player => [Mood.neutral, `I'm here to help the guards with their investigation.`],
            servant => [Mood.neutral, `How can I help?`],
        ],
        suspects: [
            player => [Mood.neutral, `Who do you think is responsible?`],
            servant => [
                Mood.neutral,
                `Well, in my considered opinion it must be David. The man is nothing more than a bully And I happen to know that poor Lord Sinclair and David had a massive argument in the living`,
            ],
            servant => [
                Mood.neutral,
                `room about the way he treats the staff, the other day. I did not intend to overhear their conversation, but they were shouting so loudly I could not help but Overhear it. David definitely used the words`,
            ],
            servant => [
                Mood.confused,
                `'I am going to kill you!' as well. I think he should be the prime suspect. He has a nasty temper that one.`,
            ],
        ],
        wasWhere: [
            player => [Mood.confused, `Where were you at the time of the murder?`],
            servant => [
                Mood.neutral,
                `I was assisting the cook with the evening meal. I gave Mary His Lordships' dinner, and sent her to take it to him, then heard the scream as she found the body.`,
            ],
        ],
        heard: [
            player => [Mood.neutral, `Did you hear any suspicious noises at all?`],
            servant => [Mood.confused, `How do you mean 'suspicious'?`],
            player => [Mood.neutral, `Any sounds of a struggle with Lord Sinclair?`],
            servant => [Mood.confused, `No, I definitely didn't hear anything like that.`],
            player => [Mood.neutral, `How about the guard dog barking at all?`],
            servant => [
                Mood.neutral,
                `You know, now you come to mention it I don't believe I did. I suppose that is Proof enough that it could not have been an intruder who is responsible.`,
            ],
        ],
        knowsOfPoison: [
            player => [Mood.neutral, `Do you know why so much poison was bought recently?`],
            servant => [
                Mood.neutral,
                `Well, I do know that Elizabeth was extremely annoyed by the mosquito nest under the fountain in the garden, and was going to do something about it. I suspect any poison she bought would have be`,
            ],
            servant => [Mood.neutral, `enough to get rid of it. A Good job too, I hate mosquitos.`],
            player => [Mood.angry, `Yeah, so do I.`],
            servant => [Mood.neutral, `You'd really have to ask her though.`],
        ],
    },
    'rs:louisa': {
        greets: [
            player => [Mood.neutral, `I'm here to help the guards with their investigation.`],
            servant => [Mood.neutral, `How can I help?`],
        ],
        suspects: [
            player => [Mood.neutral, `Who do you think is responsible?`],
            servant => [Mood.neutral, `Elizabeth.`],
            servant => [
                Mood.neutral,
                `Her father confronted her about her constant petty thieving, and was devestated to find she had stolen a silver needle which had meant a lot to him.`,
            ],
            servant => [Mood.sad, `You could hear their argument from Lumbridge!`],
        ],
        wasWhere: [
            player => [Mood.confused, `Where were you at the time of the murder?`],
            servant => [Mood.confused, `I was right here with Hobbes and Mary. You can't suspect me surely!`],
        ],
        heard: [
            player => [Mood.neutral, `Did you hear any suspicious noises at all?`],
            servant => [Mood.neutral, `suspicious? what do you mean suspicious?`],
            player => [Mood.neutral, `Any sounds of a struggle with an intruder for example?`],
            servant => [Mood.confused, `No, I'm sure I don't recall any such thing.`],
            player => [Mood.neutral, `How about the guard dog barking at an intruder?`],
            servant => [
                Mood.neutral,
                `No, I didn't. If you don't have anything else to ask can You go and leave me alone now? I have a lot of cooking to do for this evening.`,
            ],
        ],
        knowsOfPoison: [
            player => [Mood.neutral, `Do you know why so much poison was bought recently?`],
            servant => [
                Mood.neutral,
                `I told Carol to buy some from that strange poison salesman and clean the drains before they began to smell any worse. She was the one who blocked them in the first place with a load`,
            ],
            servant => [
                Mood.neutral,
                `of beans that she bought for some reason. There were far too many to eat, and they were almost rotten when she bought them anyway! You'd really have to ask her though.`,
            ],
        ],
    },
    'rs:mary': {
        greets: [
            player => [Mood.neutral, `I'm here to help the guards with their investigation.`],
            servant => [Mood.confused, `How can I help?`],
        ],
        suspects: [
            player => [Mood.confused, `Who do you think is responsible?`],
            servant => [
                Mood.neutral,
                `Oh I don't know... Frank was acting kind of funny... After that big argument him and the Lord had the other day by the beehive... so`,
            ],
            servant => [
                Mood.confused,
                `I guess maybe him... but it's really scary to think someone here might have been responsible. I actually hope it was a burglar...`,
            ],
        ],
        wasWhere: [
            player => [Mood.confused, `Where were you at the time of the murder?`],
            servant => [
                Mood.sad,
                `I was with Hobbes and Louisa in the Kitchen helping to prepare Lord Sinclair's meal, and then when I took it to his study... I saw... oh, it was horrible... he was....`,
            ],
            text => `She seems to be on the verge of crying. You decide not to push her anymore for details.`,
        ],
        heard: [
            player => [Mood.neutral, `Did you hear any suspicious noises at all?`],
            servant => [Mood.neutral, `I don't really remember hearing anything out of the ordinary.`],
            player => [Mood.neutral, `No sounds of a struggle then?`],
            servant => [Mood.confused, `No, I don't remember hearing anything like that.`],
            player => [Mood.neutral, `How about the guard dog barking?`],
            servant => [Mood.neutral, `Oh that horrible dog is always barking at nothing but I don't think I did...`],
        ],
        knowsOfPoison: [
            player => [Mood.neutral, `Do you know why so much poison was bought recently?`],
            servant => [
                Mood.neutral,
                `I overheard Anna saying to Stanford that if he didn't do something about the state of his compost heap, she was going to.`,
            ],
            servant => [
                Mood.neutral,
                `She really doesn't get on well with Stanford. I really have no idea why. You'd really have to ask her though.`,
            ],
        ],
    },
    'rs:pierre': {
        greets: [
            player => [Mood.neutral, `I'm here to help the guards with their investigation.`],
            servant => [Mood.neutral, `How can I help?`],
        ],
        suspects: [
            player => [Mood.neutral, `Who do you think is responsible?`],
            servant => [Mood.confused, `Honestly? I think it was Carol.`],
            servant => [
                Mood.neutral,
                `I saw her in a huge argument with Lord Sinclair in the library the other day. It was something to do with stolen books. She definitely seemed upset enough to have done it afterwards.`,
            ],
        ],
        wasWhere: [
            player => [Mood.confused, `Where were you at the time of the murder?`],
            servant => [
                Mood.neutral,
                `I was in town at the Inn. When I got back the house was swarming with guards who told me what had happened. Sorry.`,
            ],
        ],
        heard: [
            player => [Mood.confused, `Did you hear any suspicious noises at all?`],
            servant => [Mood.confused, `Well, like what?`],
            player => [Mood.neutral, `Any sounds of a struggle with Lord Sinclair?`],
            servant => [Mood.confused, `No, I don't remember hearing anything like that.`],
            player => [Mood.neutral, `How about the guard dog barking at all?`],
            servant => [
                Mood.neutral,
                `I hear him bark all the time. It's one of his favorite things to do. I can't say I did the night of the murder though as I wasn't close enough to hear either way.`,
            ],
        ],
        knowsOfPoison: [
            player => [Mood.neutral, `Do you know why so much poison was bought recently?`],
            servant => [
                Mood.neutral,
                `Well, I know David said that he was going to do something about the spiders' nest that's between the two servants' quarters upstairs.`,
            ],
            servant => [
                Mood.neutral,
                `He made a big deal about it to Mary the Maid, calling her useless and incompetent. I felt quite sorry for her actually. You'd really have to ask him though.`,
            ],
        ],
    },
    'rs:stanford': {
        greets: [
            player => [Mood.neutral, `I'm here to help the guards with their investigation.`],
            servant => [Mood.neutral, `How can I help?`],
        ],
        suspects: [
            player => [Mood.neutral, `Who do you think is responsible?`],
            servant => [
                Mood.angry,
                `It was Anna. She is seriously unbalanced. She trashed the garden once then tried to blame it on me! I bet it was her. It's just the kind of thing she'd do!`,
            ],
            servant => [Mood.neutral, `She really hates me and was arguing with Lord Sinclair about trashing the garden a few days ago.`],
        ],
        wasWhere: [
            player => [Mood.confused, `Where were you at the time of the murder?`],
            servant => [Mood.neutral, `Right here, by my little shed. It's very cosy to sit and think in.`],
        ],
        heard: [
            player => [Mood.confused, `Did you hear any suspicious noises at all?`],
            servant => [Mood.confused, `Not that I remember.`],
            player => [Mood.confused, `So no sounds of a struggle between Lord Sinclair and an intruder?`],
            servant => [Mood.neutral, `Not to the best of my recollection.`],
            player => [Mood.neutral, `How about the guard dog barking?`],
            servant => [Mood.neutral, `Not that I can recall.`],
        ],
        knowsOfPoison: [
            player => [Mood.neutral, `Do you know why so much poison was bought recently?`],
            servant => [
                Mood.neutral,
                `Well, Bob mentioned to me the other day he wanted to get rid of the bees in that hive over there. I think I saw him buying poison`,
            ],
            servant => [
                Mood.neutral,
                `from that poison salesman the other day. I assume it was to sort out those bees. You'd really have to ask him though.`,
            ],
        ],
    },
};

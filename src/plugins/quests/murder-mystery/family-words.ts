import type { DialogueTree } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import type { Suspect } from './case';

/** What each of Lord Sinclair's six children says to a helper of the guards: Lost City 377's scripts of theirs, the game's own misprints with them. */
export interface SuspectWords {
    greets: DialogueTree;
    /** Asked who did it. */
    suspects: DialogueTree;
    wasWhere: DialogueTree;
    shownThread: DialogueTree;
    ofOwnThread: DialogueTree;
    ofOtherThread: DialogueTree;
    boughtPoison: DialogueTree;
}

export const FAMILY: Record<Suspect, SuspectWords> = {
    anna: {
        greets: [
            player => [Mood.neutral, `I'm here to help the guards with their investigation.`],
            suspect => [Mood.neutral, `Oh really? What do you want to know then?`],
        ],
        suspects: [
            player => [Mood.neutral, `Who do you think is responsible?`],
            suspect => [Mood.neutral, `It was clearly an intruder.`],
            player => [Mood.confused, `Well, I don't think it was.`],
            suspect => [Mood.angry, `It was one of our lazy servants then.`],
        ],
        wasWhere: [
            player => [Mood.neutral, `Where were you when the murder happened?`],
            suspect => [Mood.neutral, `In the library. No one else was there so\nyou'll just have to take my word for it.`],
        ],
        shownThread: [player => [Mood.confused, `Do you recognise this thread?`], text => `You show Anna the thread from the study.`],
        ofOwnThread: [
            suspect => [
                Mood.neutral,
                `It's some Green thread. It's not exactly uncommon is it? My trousers are made of the same material.`,
            ],
        ],
        ofOtherThread: [suspect => [Mood.neutral, `Not really, no. Thread is fairly common.`]],
        boughtPoison: [
            player => [Mood.neutral, `Why'd you buy poison the other day?`],
            suspect => [
                Mood.angry,
                `That useless Gardener Stanford has let his compost heap fester. It's an eyesore to the garden! So I bought some poison from a travelling salesman so that I could kill off some of the wildlife living in it.`,
            ],
        ],
    },
    bob: {
        greets: [
            player => [Mood.neutral, `I'm here to help the guards with their investigation.`],
            suspect => [Mood.neutral, `I suppose I had better talk to you then.`],
        ],
        suspects: [
            player => [Mood.neutral, `Who do you think is responsible?`],
            suspect => [
                Mood.neutral,
                `I don't really care as long as no one thinks it's me. Maybe it was that strange poison seller who headed towards the seers village.`,
            ],
        ],
        wasWhere: [
            player => [Mood.neutral, `Where were you when the murder happened?`],
            suspect => [Mood.neutral, `I was walking by myself in the garden.`],
            player => [Mood.neutral, `And can anyone vouch for that?`],
            suspect => [Mood.neutral, `No. But I was.`],
        ],
        shownThread: [player => [Mood.confused, `Do you recognise this thread?`], text => `You show him the thread you discovered.`],
        ofOwnThread: [
            suspect => [
                Mood.confused,
                `It's some red thread. I suppose you think that's some kind of clue? It looks like the material my trousers are made of`,
            ],
        ],
        ofOtherThread: [suspect => [Mood.confused, `It's some thread. great clue. No, really.`]],
        boughtPoison: [
            player => [Mood.neutral, `Why'd you buy poison the other day?`],
            suspect => [Mood.confused, `What's it to you anyway?`],
            suspect => [
                Mood.angry,
                `If you absolutely must know, we had a problem with the beehive in the garden, and as all of our servants are so pathetically useless, I decided I would deal with it myself. So I did.`,
            ],
        ],
    },
    carol: {
        greets: [
            player => [Mood.neutral, `I'm here to help the guards with their investigation.`],
            suspect => [Mood.neutral, `Well, ask what you want to know then.`],
        ],
        suspects: [
            player => [Mood.neutral, `Who do you think is responsible?`],
            suspect => [
                Mood.neutral,
                `I don't know. I think it's very convenient\nthat you have arrived here so soon after it happened.\nMaybe it was you.`,
            ],
        ],
        wasWhere: [
            player => [Mood.neutral, `Where were you when the murder happened?`],
            suspect => [
                Mood.angry,
                `Why? Are you accusing me of something?\nYou seem to have a very high opinion of yourself\nI was in my room if you must know, alone.`,
            ],
        ],
        shownThread: [
            player => [Mood.confused, `Do you recognise this thread?`],
            text => `You show Carol the thread found at the crime scene.`,
        ],
        ofOwnThread: [
            suspect => [
                Mood.neutral,
                `It's some red thread... it kind of looks like the\nSame material as my trousers. But obviously it's not.`,
            ],
        ],
        ofOtherThread: [
            suspect => [Mood.confused, `It's some thread. Sorry, do you have a point here? Or do you just enjoy wasting peoples time?`],
        ],
        boughtPoison: [
            player => [Mood.neutral, `Why'd you buy poison the other day?`],
            suspect => [Mood.confused, `I don't see what on earth it has to\ndo with you, but the drain outside was`],
            suspect => [
                Mood.angry,
                `blocked, and as nobody else here has the\nintelligence to even unblock a simple drain\nI felt I had to do it myself.`,
            ],
        ],
    },
    david: {
        greets: [
            player => [Mood.neutral, `I'm here to help the guards with their investigation.`],
            suspect => [Mood.neutral, `And? Make this quick, I have better things to do\nthan be interrogated by halfwits all day.`],
        ],
        suspects: [
            player => [Mood.neutral, `Who do you think is responsible?`],
            suspect => [Mood.neutral, `I don't really know or care.\nFrankly, the old man deserved to die.`],
            suspect => [
                Mood.neutral,
                `There was a suspicious red headed man who came\nto the house the other day selling poison now I\nthink about it. Last I saw he was headed towards\nthe tavern in the Seers village.`,
            ],
        ],
        wasWhere: [
            player => [Mood.neutral, `Where were you when the murder happened?`],
            suspect => [
                Mood.angry,
                `That is none of your business.\nAre we finished now, or are you just going\nto stand there irritating me with your\nidiotic questions all day?`,
            ],
        ],
        shownThread: [
            player => [Mood.confused, `Do you recognise this thread?`],
            text => `You show him the thread you found on the study window`,
        ],
        ofOwnThread: [
            suspect => [
                Mood.angry,
                `It's some Green thread, like my trousers are made of.\nAre you finished? I'm not sure which I dislike more\nabout you, your face or your general bad odour`,
            ],
        ],
        ofOtherThread: [suspect => [Mood.confused, `No. Can I go yet? Your face irritates me.`]],
        boughtPoison: [
            player => [Mood.neutral, `Why'd you buy poison the other day?`],
            suspect => [
                Mood.angry,
                `There was a nest of spiders upstairs between the two servants' quarters. Obviously I had to kill them before our pathetic servants whined at my father some more.`,
            ],
            suspect => [
                Mood.confused,
                `Honestly, it's like they expect to be treated like royalty! If I had my way I would fire the whole workshy lot of them!`,
            ],
        ],
    },
    elizabeth: {
        greets: [
            player => [Mood.neutral, `I'm here to help the guards with their investigation.`],
            suspect => [Mood.neutral, `What's so important you need to bother me with then?`],
        ],
        suspects: [
            player => [Mood.neutral, `Who do you think is responsible?`],
            suspect => [Mood.neutral, `Could have been anyone. The old man was an idiot. He's been asking for it for years.`],
        ],
        wasWhere: [
            player => [Mood.neutral, `Where were you when the murder happened?`],
            suspect => [Mood.neutral, `I was out.`],
            player => [Mood.neutral, `Care to be any more specific?`],
            suspect => [
                Mood.angry,
                `Not really. I don't have to justify myself to the likes of you, you know. I know the King personally you know. Now are we finished here?`,
            ],
        ],
        shownThread: [player => [Mood.confused, `Do you recognise this thread?`], text => `You show her the thread from the study window.`],
        ofOwnThread: [
            suspect => [
                Mood.neutral,
                `Looks like Blue thread to me. If you can't work that out for yourself I don't hold much hope of you solving this crime.`,
            ],
            player => [Mood.neutral, `It looks a lot like the material your trousers are made of doesn't it?`],
            suspect => [Mood.angry, `I suppose it does. So what?`],
        ],
        ofOtherThread: [suspect => [Mood.confused, `It's some thread. You're not very good at this whole investigation thing are you?`]],
        boughtPoison: [
            player => [Mood.neutral, `Why'd you buy poison the other day?`],
            suspect => [
                Mood.neutral,
                `There was a nest of mosquitos under the fountain\nin the garden, which I killed with poison the other day.\nYou can see for yourself if you're capable\nof managing that, which I somehow doubt.`,
            ],
            player => [Mood.angry, `I hate mosquitos!`],
            suspect => [Mood.neutral, `Doesn't everyone?`],
        ],
    },
    frank: {
        greets: [
            player => [Mood.neutral, `I'm here to help the guards with their investigation.`],
            suspect => [Mood.neutral, `Good for you. Now what do you want?`],
            suspect => [Mood.sad, `...And can you spare me any money? I'm a little short...`],
        ],
        suspects: [
            player => [Mood.neutral, `Who do you think is responsible?`],
            suspect => [Mood.neutral, `I don't know.`],
            suspect => [
                Mood.neutral,
                `You don't know how long it takes an inheritance to come through do you? I could really use that money pretty soon...`,
            ],
        ],
        wasWhere: [
            player => [Mood.neutral, `Where were you when the murder happened?`],
            suspect => [Mood.neutral, `I don't know, somewhere around here probably.`],
            suspect => [
                Mood.angry,
                `Could you spare me a few coins? I'll be able to pay you double tomorrow it's just there's this poker night tonight in town...`,
            ],
        ],
        shownThread: [
            player => [Mood.confused, `Do you recognise this thread?`],
            text => `Frank examines the thread from the crime scene.`,
        ],
        ofOwnThread: [
            suspect => [
                Mood.neutral,
                `It kind of looks like the same material as my trousers are made of... same colour anyway. Think it's worth anything? Can I have it? Or just some money?`,
            ],
        ],
        ofOtherThread: [
            suspect => [
                Mood.confused,
                `It looks like thread to me, but I'm not exactly an expert. Is it worth something? Can I have it? Actually, can you spare me a few gold?`,
            ],
        ],
        boughtPoison: [
            player => [Mood.neutral, `Why'd you buy poison the other day?`],
            suspect => [
                Mood.neutral,
                `Would you like to buy some? I'm kind of strapped for cash right now, I'll sell it to you cheap, it's hardly been used at all.`,
            ],
            suspect => [
                Mood.neutral,
                `I just used a bit to clean that family crest outside up a bit. Do you think I can get much money For the family crest, actually? It's cleaned up a bit now.`,
            ],
        ],
    },
};

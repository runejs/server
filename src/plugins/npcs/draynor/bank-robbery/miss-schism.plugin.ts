import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { plainTalk } from '@plugins/npcs/talk/plain-talk';
import { Mood } from '@plugins/quests/mesanim';
import { hasWatchedTape } from './robbery-state';

/**
 * Miss Schism, Draynor Village's gossip, who sends whoever has not heard of the robbery to the bank's guard, and tells whoever has seen its recording
 * whom she takes for the robber: OSRS's Transcript:Miss Schism.
 *
 * UNVERIFIED (MF-188): that the words are of 2006 (both games have 30 of its 36 sentences, so of August 2007 or before), and the faces. And two pictures are
 * missing: OSRS shows the old man's house poor ("Here, look at this
 * picture:", a line left out with it) before "Also he always seemed so poor", and rich after "just you look in there now!". A film of 2006
 * of her talk would settle all of it.
 */
const herStory: DialogueTree = [
    player => [Mood.neutral, `Well, I know of him.`],
    npc => [
        Mood.neutral,
        `When he first moved here, he didn't bring much. From the window you could see he just had some old furniture and a few dusty ornaments.`,
    ],
    npc => [
        Mood.neutral,
        `Also he always seemed so poor. When I went round to collect donations for the Draynor Manor Restoration Fund, he couldn't spare them a penny!`,
    ],
    player => [Mood.quiz, `So he's redecorated?`],
    npc => [Mood.happy, `Well, just you look in there now!`],
    npc => [
        Mood.neutral,
        `You see? It's full of jewellery and decorations! And all those expensive things appeared just after the bank got robbed.`,
    ],
    npc => [
        Mood.neutral,
        `He changed his hat too - he used to wear a scruffy old black thing, but suddenly he was wearing that party hat!`,
    ],
    player => [Mood.quiz, `So that's why you're telling people he was the bank robber?`],
    npc => [
        Mood.happy,
        `Oooh, my dear, I'm SURE of it! I went upstairs in his house once, while he was out walking, and do you know what I found?`,
    ],
    player => [Mood.quiz, `A sign saying 'Trespassers will be prosecuted'?`],
    npc => [
        Mood.shock,
        `No, it was a telescope! It was pointing right at the bank! He was spying on the bankers, planning the big robbery!`,
    ],
    npc => [
        Mood.neutral,
        `I bet if you go and look through it now, you'll find it's pointing somewhere different now he's finished with the bank.`,
    ],
    player => [Mood.neutral, `I'd like to go now.`],
    npc => [Mood.neutral, `Oh, really? Well, do keep an eye on him - I just KNOW he's planning something...`],
];

const newsToWhoSawIt: DialogueTree = [
    player => [Mood.neutral, `Ok, tell me about the news.`],
    npc => [Mood.sad, `It's terrible, absolutely terrible! Those poor people!`],
    player => [Mood.neutral, `Ok, yeah.`],
    npc => [Mood.shock, `And who'd have ever thought such a sweet old gentleman would do such a thing?`],
    player => [Mood.quiz, `Are we talking about the bank robbery?`],
    npc => [Mood.shock, `Oh yes, my dear. It was terrible! TERRIBLE!`],
    npc => [Mood.quiz, `But tell me - have you been around here before, or are you new to these parts?`],
    options => [
        `I'm quite new.`,
        [
            player => [Mood.neutral, `I'm quite new.`],
            npc => [Mood.neutral, `Aah, perhaps you missed the excitement. It's that old man in this house here. Do you know him?`],
            leadTo(() => herStory),
        ],
        `I've been around here for ages.`,
        [
            player => [Mood.neutral, `I've been around here for ages.`],
            npc => [Mood.neutral, `Ah, so you'd have seen the changes here. It's that old man in this house here. Do you know him?`],
            leadTo(() => herStory),
        ],
        `I've had enough of talking to you.`,
        [player => [Mood.neutral, `I've had enough of talking to you.`], npc => [Mood.neutral, `Maybe another time, my dear.`]],
    ],
];

const newsToWhoDidNot: DialogueTree = [
    player => [Mood.neutral, `Okay, tell me about the news.`],
    npc => [Mood.sad, `It's terrible, absolutely terrible! Those poor people!`],
    player => [Mood.neutral, `Okay, yeah.`],
    npc => [Mood.shock, `And who'd have ever thought such a sweet old gentleman would do such a thing?`],
    player => [Mood.confused, `I really don't know what you're talking about.`],
    npc => [Mood.quiz, `Oooh, my dear, had you not heard?`],
    player => [Mood.neutral, `At this rate I don't think I want to know...`],
    npc => [
        Mood.happy,
        `Oh, you must quickly go and speak to the bank guard outside the bank. He'll tell you all about it, oooh, such a shock it was...`,
    ],
    player => [Mood.neutral, `...`],
];

const gossip = (player: Player): DialogueTree => [
    options => [
        `Ok, tell me about the news.`,
        [leadTo(() => (hasWatchedTape(player) ? newsToWhoSawIt : newsToWhoDidNot))],
        `Who are you?`,
        [
            player => [Mood.quiz, `Who are you?`],
            npc => [
                Mood.happy,
                `I, my dear, am a concerned citizen of Draynor Village. Ever since the Council allowed those farmers to set up their stalls here, we've had a constant flow of thieves and murderers through our fair village, and I decided`,
            ],
            npc => [Mood.happy, `that someone HAD to stand up and keep an eye on the situation.`],
            npc => [
                Mood.neutral,
                `I also do voluntary work for the Draynor Manor Restoration Fund. We're campaigning to have Draynor Manor turned into a museum before the wet-rot destroys it completely.`,
            ],
            player => [Mood.neutral, `Right...`],
            leadTo(() => gossip(player)),
        ],
        `I'm not talking to you, you horrible woman.`,
        [player => [Mood.angry, `I'm not talking to you, you horrible woman.`], npc => [Mood.shock, `Oooh.`]],
    ],
];

export default {
    pluginId: 'rs:miss_schism',
    hooks: [
        plainTalk('rs:miss_schism', player => [
            npc => [Mood.happy, `Oooh, my dear, have you heard the news?`],
            leadTo(() => gossip(player)),
        ]),
    ],
} satisfies ContentPlugin;

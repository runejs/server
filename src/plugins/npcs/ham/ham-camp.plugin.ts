import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, goto } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { HAM_CLOTHING } from '@plugins/skills/thieving/ham-members.plugin';
import { byItself, pick, unturned, waits } from '../by-itself';
import { plainTalk } from '../talk/plain-talk';
import { AMENS, VERSES } from './sermon';

/**
 * The camp of the Humans Against Monsters, which goes on by itself: a deacon preaches to six who kneel before him, one of whom answers each verse, and five eat round
 * two fires. All of it is OSRS's, recorded in 1723, 3199, 3202 and 3275: 79 verses, each with a line every three ticks and the answer three ticks after the last,
 * another verse 9 to 13 ticks on; and 358 bites, 10 to 20 ticks apart.
 *
 * UNVERIFIED (MF-179): what the members and guards say to a click, which is the RuneScape wiki's transcript of the members and the OSRS wiki's of the guards, word for
 * word the same; what Johanhus and Jimmy say, the OSRS wiki's; every face in these talks; and that those who eat or kneel do not turn to the player. A film of 2006-07
 * of somebody who talks to them would settle it.
 */
const DEACON = 'rs:h_a_m_deacon';
const LISTENING = 'rs:h_a_m_member:1717';
const EATING = 'rs:h_a_m_member:1716';
const STANDING = ['rs:h_a_m_member', 'rs:h_a_m_member:1715', 'rs:h_a_m_guard', 'rs:h_a_m_guard:1711', 'rs:h_a_m_guard:1712'];
const JOHANHUS = 'rs:johanhus_ulsbrecht';
const JIMMY = 'rs:jimmy_the_chisel';

/** One of these with each line, whichever. */
const GESTURES = [1670, 1671, 1672];
const LINE_TICKS = 3;
const BETWEEN_VERSES = [9, 13] as const;
/** As far from the deacon as they kneel, with the two tiles he goes to and fro. */
const HEARS_WITHIN = 10;

/** sitting_eating */
const EATS = 1145;
const EATS_TICKS = [10, 20] as const;

/** He stands still for as long as he speaks, and goes on when he has his answer. */
const preaches = async (deacon: Npc): Promise<void> => {
    deacon.haltRandomMovement();
    try {
        for (const line of pick(VERSES)) {
            deacon.say(line);
            deacon.playAnimation(pick(GESTURES));
            await waits(deacon, LINE_TICKS);
        }
    } finally {
        deacon.resumeWandering();
    }
    const flock = activeWorld
        .findNearbyNpcs(deacon.position, HEARS_WITHIN * 2 + 1, deacon.instance.instanceId)
        .filter(({ key }) => key === LISTENING);
    if (flock.length) {
        pick(flock).say(pick(AMENS));
    }
};

const kin = (player: Player): string => (player.appearance.gender === 0 ? 'brother' : 'sister');

const WHY = [
    "Many of us disagree with the king about what freedoms the local monster population should have. We're taking a stand and mobilising our forces against the monstrous hordes.",
    "I'm totally in awe of Johanhus, he really knows what's what. I know he keeps going on about monsters and it's clear there are too many of them, so hey, I agree with whatever Johanhus says.",
    "We're against the monsters..like Johanhus says...we don't like them...you know.",
];
const follower = (player: Player): DialogueTree => {
    const correctly: DialogueTree = [
        npc => [
            Mood.happy,
            `Hello, ${kin(player)}, you fit in much better now that you're correctly attired. Before you stuck out like a sore thumb! Keep your eyes peeled though; I've heard there are thieves amongst us!`,
        ],
    ];
    return [
        ...(HAM_CLOTHING.every(piece => player.isItemEquipped(piece)) ? correctly : []),
        (options, tag_asks) => [
            'What are all you people doing here?',
            [player => [Mood.quiz, 'What are all you people doing here?'], npc => [Mood.neutral, pick(WHY)], goto('tag_asks')],
            'Who are you and what do you do here?',
            [
                player => [Mood.quiz, 'Who are you and what do you do here?'],
                npc => [
                    Mood.neutral,
                    "I'm a strong believer in the non-monsters policy...we should really get rid of them...and if that means I have to live in a cave like a monster, so be it!",
                ],
                goto('tag_asks'),
            ],
            "What do you think you're going to achieve?",
            [
                player => [Mood.quiz, "What do you think you're going to achieve?"],
                npc => [
                    Mood.neutral,
                    'We want a world without monsters, to live in safety and without fear of being attacked by these ferocious beasts.',
                ],
                player => [Mood.confused, "But there aren't that many ferocious beasts in the towns and cities."],
                npc => [
                    Mood.neutral,
                    "That's not enough, we want to get rid of them totally, we want to enjoy the surrounding lands and not worry about our children playing in caves and so on.",
                ],
                goto('tag_asks'),
            ],
            'Where did all you people come from?',
            [
                player => [Mood.quiz, 'Where did all you people come from?'],
                npc => [
                    Mood.neutral,
                    "Most of us came from small towns that had been attacked by monsters. We all got fed up with it and so decided to join this movement. We're hoping to return to the towns and cities when we've cleaned up the areas",
                ],
                npc => [Mood.neutral, 'that these monsters live in.'],
            ],
            'Ok, thanks.',
            [player => [Mood.neutral, 'Ok, thanks.']],
        ],
    ];
};

const johanhus = (player: Player): DialogueTree => [
    npc => [
        Mood.neutral,
        `Welcome ${kin(player)}... to our organisation... Ours is a fight for humanity in all its shapes and forms... and to rid mankind of the monsters that exist in our world.`,
    ],
    (options, tag_asks) => [
        'What kind of organisation is this?',
        [
            player => [Mood.quiz, 'What kind of organisation is this?'],
            npc => [
                Mood.neutral,
                "We're a proactive organisation working towards the cessation of monsters in normal civilised human society. There seems to be no backbone in this land so we're stepping up to the challenge.",
            ],
            player => [Mood.confused, 'Hmm, how do you propose to do that? I mean, I see people everyday killing goblins around here!'],
            npc => [
                Mood.neutral,
                "We're mobilising people and we're starting our own society...cleaning out the caves once inhabited by these foul creatures and defending them so that they can never again shelter sub human species.",
            ],
            player => [Mood.neutral, "That sounds kind of strange, but hey it's your choice."],
            goto('tag_asks'),
        ],
        'Who are you and what do you do here?',
        [
            player => [Mood.quiz, 'Who are you and what do you do here?'],
            npc => [
                Mood.neutral,
                "My name is Johanhus and I lead these glorious people on a courageous mission called, 'Humans against Monsters', we mean to make this land free of monsters so we can all live in peace.",
            ],
            goto('tag_asks'),
        ],
        'Ok, thanks.',
        [player => [Mood.neutral, 'Okay, thanks.']],
    ],
];

export default {
    pluginId: 'rs:ham_camp',
    hooks: [
        { type: 'npc_init', npcs: DEACON, handler: byItself(BETWEEN_VERSES, preaches) },
        { type: 'npc_init', npcs: EATING, handler: byItself(EATS_TICKS, member => member.playAnimation(EATS)) },
        plainTalk(STANDING, follower),
        // They go on with what they do
        unturned([EATING, LISTENING], async ({ player, npc }) => {
            await dialogue([player, { npc, key: 'npc', minds: 'no' }], follower(player));
        }),
        plainTalk(JOHANHUS, johanhus),
        plainTalk(JIMMY, [npc => [Mood.happy, 'Hello mate!']]),
    ],
} satisfies ContentPlugin;

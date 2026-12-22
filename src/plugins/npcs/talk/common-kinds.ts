import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { hitpointsOf, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { Mood } from '@plugins/quests/mesanim';
import { giveOrDrop } from '@plugins/items/give-or-drop';

/**
 * The common kinds of NPC that have a conversation of their own: monks, barbarians, gnomes and gnome women. Lines from
 * the OSRS wiki's transcripts (Transcript:Monk, Barbarian, Gnome, Gnome woman); the moods from Lost City 377's scripts
 * for the same lines (monk.rs2, gnomes.rs2, which agree with OSRS but for the gnome woman's, where Lost City mixes two
 * conversations up and leaves one out).
 */

/** Seqs, spot animations and sounds, by Jagex's names in the 435 cache. */
const HEAL_CASTING = { id: 84, height: 120 };
const HUMAN_CASTHEAL = 709;

/** The monk's healing: two hitpoints and a fifth of the player's level, no higher than it (2004Scape's stat_heal). */
const monkHeals = (player: Player, npc: Npc): void => {
    player.playSound('rs:sound/heal');
    player.playGraphics(HEAL_CASTING);
    npc.playAnimation(HUMAN_CASTHEAL);
    const most = maxHitpointsOf(player);
    const now = hitpointsOf(player);
    setHitpoints(player, Math.max(now, Math.min(most, now + 2 + Math.floor(most / 5))));
    player.sendMessage('You feel a little better.');
};

/** The Edgeville monastery, where its monks send a player to the abbot. */
const atEdgevilleMonastery = (npc: Npc): boolean =>
    npc.position.x >= 3040 && npc.position.x <= 3065 && npc.position.y >= 3480 && npc.position.y <= 3510;

export const monkTalk = (player: Player, npc: Npc): DialogueTree => [
    npc => [Mood.neutral, `Greetings traveller.`],
    options => [
        `Can you heal me? I'm injured.`,
        [player => [Mood.quiz, `Can you heal me? I'm injured.`], npc => [Mood.neutral, `Ok.`], execute(() => monkHeals(player, npc))],
        `Isn't this place built a bit out of the way?`,
        [
            player => [Mood.quiz, `Isn't this place built a bit out of the way?`],
            npc => [
                Mood.neutral,
                `We like it that way actually! We get disturbed less. We still get rather a large amount of travellers looking for sanctuary and healing here as it is!`,
            ],
        ],
        ...(atEdgevilleMonastery(npc)
            ? [
                  `How do I get further into the monastery?`,
                  [
                      player => [Mood.quiz, `How do I get further into the monastery?`],
                      npc => [
                          Mood.neutral,
                          `You'll need to talk to Abbot Langley about that. He's usually to be found walking the halls of the monastery.`,
                      ],
                  ],
              ]
            : []),
    ],
];

/** A barbarian's one line, at random; the sixth sends it at the player. */
export const barbarianTalk = (player: Player, npc: Npc): DialogueTree[] => [
    [npc => [Mood.angry, `Wanna fight?`]],
    [npc => [Mood.quiz, `Ah, you come for fight, ja?`]],
    [npc => [Mood.laugh, `You look funny.`]],
    [npc => [Mood.angry, `Grrr!`]],
    [npc => [Mood.quiz, `What you want?`]],
    [npc => [Mood.angry, `Go Away!`], execute(() => turnOn(npc, player))],
];

/**
 * A Tree Gnome Stronghold troop's one exchange, at random (2004scape's and LC 377's gnome_troop.rs2, the same; the OSRS
 * wiki has the last line in the Stronghold).
 */
export const gnomeTroopTalk = (): DialogueTree[] => [
    [player => [Mood.neutral, `Hello.`], npc => [Mood.angry, `Death to Khazard, and all who serve him.`]],
    [player => [Mood.neutral, `Hi.`], npc => [Mood.angry, `Draw your sword warrior, and fight along side us.`]],
    [player => [Mood.neutral, `Hello.`], npc => [Mood.angry, `I can't talk now, can't you see we're trying to win a battle here.`]],
];

export const gnomeTalk = (): DialogueTree[] => [
    [npc => [Mood.neutral, `Can't stop sorry! Busy, busy, busy!`], text => `The gnome is too busy to talk.`],
    [
        npc => [Mood.neutral, `Hello traveller. Are you enjoying your stay?`],
        player => [Mood.happy, `It's a nice place.`],
        npc => [Mood.neutral, `Yes, we try to keep it that way.`],
    ],
    [
        player => [Mood.confused, `Are you OK?`],
        text => `The gnome seems a little drunk.`,
        npc => [Mood.drunk, `Youssh go gesshh em.`],
        player => [Mood.confused, `Pardon?`],
        npc => [Mood.drunk, `Gessh ush a cosshtail.`],
        player => [Mood.neutral, `A what?`],
        npc => [Mood.drunk, `Blurssh berry.`],
        text => `I think he's had enough!`,
    ],
    [
        npc => [Mood.sad, `I don't think I can take much more!`],
        player => [Mood.confused, `What's wrong?`],
        npc => [Mood.sad, `It's just the wife, she won't stop moaning!`],
        player => [Mood.neutral, `Maybe you should give her less to moan about.`],
        npc => [Mood.sad, `She'll always find something.`],
    ],
    [
        npc => [Mood.neutral, `How's life treating you?`],
        player => [Mood.happy, `Not bad, not bad at all.`],
        npc => [Mood.sad, `It's good to see a human with a positive attitude.`],
    ],
];

export const gnomeWomanTalk = (player: Player): DialogueTree[] => [
    [
        npc => [Mood.neutral, `Hello adventurer, here's some wise words.`],
        player => [Mood.neutral, `OK.`],
        npc => [Mood.neutral, `Happiness is inward and not outward. So it does not depend on what we have but on what we are!`],
    ],
    [
        npc => [Mood.neutral, `Some people grumble because roses have thorns. I'm thankful that thorns have roses!`],
        player => [Mood.happy, `Good attitude!`],
    ],
    [
        npc => [Mood.neutral, `Well good day to you. Are you new to these parts?`],
        player => [Mood.confused, `Kind of.`],
        npc => [Mood.happy, `Well if you're looking for a good night out: Blurberry's cocktail bar is great!`],
    ],
    [
        npc => [Mood.neutral, `Hi. I've never seen so many humans in my life.`],
        player => [Mood.happy, `I've never seen so many gnomes!`],
        npc => [Mood.laugh, `So we're both learning.`],
    ],
    [
        player => [Mood.neutral, `How are you?`],
        npc => [Mood.neutral, `Not bad, a little worn out.`],
        player => [Mood.neutral, `Maybe you should have a lie down.`],
        npc => [Mood.neutral, `With three kids to feed I've no time for naps!`],
        player => [Mood.neutral, `Sounds like hard work!`],
        npc => [Mood.neutral, `It is but they're worth it.`],
    ],
    [
        npc => [Mood.neutral, `Hello traveller. Are you eating properly? You look tired.`],
        player => [Mood.neutral, `I think so.`],
        npc => [Mood.neutral, `Here get this worm down you. It'll do you the world of good.`],
        execute(() => giveOrDrop(player, { itemId: gameId('rs:king_worm'), amount: 1 })),
        item => ['rs:king_worm', `The gnome gives you a worm.`],
        player => [Mood.neutral, `Thanks!`],
    ],
];

export const MONKS = ['rs:monk', 'rs:monk:281', 'rs:monk:651', 'rs:monk:803'];
/**
 * Those of the Long Hall, and the men and women Barbarian Village got when it was rebuilt (3246 to 3263, `fai_barbarian_*`):
 * the OSRS wiki's Transcript:Barbarian (rev 15430777) is one page for them all. 3254 is Hunding.
 */
const VILLAGE_BARBARIANS = Array.from({ length: 18 }, (_, i) => 3246 + i).filter(id => id !== 3254);
export const BARBARIANS = ['rs:barbarian', ...VILLAGE_BARBARIANS.map(id => `rs:barbarian:${id}`)];
export const GNOMES = ['rs:gnome', 'rs:gnome:67', 'rs:gnome:68'];
/** The Stronghold's troops (479, and 480 the darker-skinned); the Battlefield's 2247/2248 offer no Talk-to. */
export const GNOME_TROOPS = ['rs:gnome_troop', 'rs:gnome_troop:480'];
export const GNOME_WOMEN = ['rs:gnome_woman', 'rs:gnome_woman:169'];

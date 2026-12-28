import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { shopkeeperTalk } from '../shops/shopkeeper-talk-to';

/**
 * Tostig, the barman of the Toad and Chicken in Burthorpe. The words are the OSRS wiki's Transcript:Tostig (rev 14309843), which
 * 2009scape has too; the moods, and that he serves across the bar, are Lost City 377's tostig.rs2. Trade is the shops plugin's.
 *
 * The password to the Rogues' Den and its three answers are recorded (OSRS 3247 t543 to t774), as Lost City leaves them to be found.
 *
 * UNVERIFIED (MR-25): that it was there in 2006, which follows from the Den's opening on 22 June 2005; and its faces, which that recording was
 * kept without. A film of 2005-07 of a drink declined would settle both.
 */
const tostig = (shop: DialogueTree, player: Player): DialogueTree => [
    player => [Mood.quiz, `Hi, what ales are you serving?`],
    keeper => [
        Mood.happy,
        `Well ${player.appearance.gender === 1 ? 'miss' : 'mister'}, our speciality is Asgarnian Ale, we also serve Wizard's Mind Bomb and Dwarven Stout.`,
    ],
    keeper => [Mood.neutral, `Would you like to buy a drink?`],
    options => [
        `Yes, please.`,
        [player => [Mood.neutral, `Yes, please.`], ...shop],
        `No, thanks.`,
        [
            player => [Mood.neutral, `No, thanks.`],
            keeper => [Mood.neutral, `Ah well... so um... does the grey squirrel sing in the grove?`],
            options => [
                `Huh?`,
                [player => [Mood.neutral, `Huh?`], keeper => [Mood.neutral, `Er... nevermind.`]],
                `Yes, and the black cat dances in the sink.`,
                [
                    player => [Mood.neutral, `Yes, and the black cat dances in the sink.`],
                    keeper => [Mood.neutral, `Ah you'll be wanting the trapdoor behind the bar.`],
                ],
                `No, squirrels can't sing.`,
                [player => [Mood.neutral, `No, squirrels can't sing.`], keeper => [Mood.neutral, `No... of course they can't...`]],
            ],
        ],
    ],
];

export default {
    pluginId: 'rs:tostig',
    hooks: [shopkeeperTalk('rs:tostig', tostig)],
} satisfies ContentPlugin;

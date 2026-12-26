import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { BOOK, Stage, carries, stageOf } from './stages';

/** Hadley, the tourist guide of Hemenster, whose books tell of Baxtorian: hadley.rs2. What he says goes by whether Hudon has been found. */
const isNewHere = (player: Player): boolean => stageOf(player) <= Stage.started;

const Ask = {
    king: `What happened to the elf king?`,
    kingLater: `Can you tell me what happened to the elf king?`,
    visit: `Where else is worth visiting around here?`,
    visitAgain: `What else is worth visiting around here?`,
    nature: `I don't like nature, it gives me a rash!`,
    treasure: `Is there treasure under the waterfall?`,
    bye: `Thanks then, goodbye.`,
} as const;

const opening = (player: Player): DialogueTree => {
    const sirOrLady = player.appearance.gender === 0 ? 'Sir' : 'Lady';
    if (carries(player, BOOK)) {
        return [
            player => [Mood.neutral, `Hello there.`],
            hadley => [
                Mood.neutral,
                `I hope you're enjoying your stay,\nthere should be lots of useful infomation in that book you've got.\nPlaces to go, people to see.`,
            ],
            leadTo(asksLater),
        ];
    }
    return isNewHere(player)
        ? [
              player => [Mood.neutral, `Hello there.`],
              hadley => [
                  Mood.neutral,
                  `Well hello, come in, come in, my name's Hadley, I'm head of tourism here in Hemenster. There's some of the most unspoilt wildlife and scenery in RuneScape here.`,
              ],
              hadley => [Mood.neutral, `People come from miles around to fish in the clear lakes or to wander the beautiful hill sides`],
              player => [Mood.neutral, `It is quite pretty.`],
              hadley => [
                  Mood.neutral,
                  `Surely pretty is an understatement kind ${sirOrLady}. Beautiful, amazing or possibly life-changing would be more suitable wording. Have you seen the Baxtorian Waterfall? Named after the elf king who was buried beneath.`,
              ],
              options => [
                  Ask.king,
                  [leadTo(elfKing)],
                  Ask.visit,
                  [leadTo(worthVisiting)],
                  Ask.nature,
                  [leadTo(nature)],
                  Ask.bye,
                  [leadTo(bye)],
              ],
          ]
        : [
              player => [Mood.neutral, `Hello there.`],
              hadley => [
                  Mood.neutral,
                  `Are you on holiday? If so you've come to the right place. I'm Hadley the tourist guide, anything you need to know just ask me. We have some of the most unspoilt wildlife and scenery in RuneScape.`,
              ],
              hadley => [Mood.neutral, `People come from miles around to fish in the clear lakes or to wander the beautiful hill sides`],
              player => [Mood.neutral, `It is quite pretty.`],
              hadley => [
                  Mood.neutral,
                  `Surely pretty is an understatement kind ${sirOrLady}. Beautiful, amazing or possibly life-changing would be more suitable wording. Have you seen the Baxtorian Waterfall? Named after the elf king who was buried beneath.`,
              ],
              leadTo(asksLater),
          ];
};

const asksLater = (): DialogueTree => [
    options => [
        Ask.kingLater,
        [leadTo(elfKing)],
        Ask.visit,
        [leadTo(worthVisiting)],
        Ask.treasure,
        [leadTo(treasure)],
        Ask.bye,
        [leadTo(bye)],
    ],
];

const elfKing = (player: Player): DialogueTree =>
    isNewHere(player)
        ? [
              player => [Mood.neutral, `What happened to the elf king?`],
              hadley => [
                  Mood.sad,
                  `Baxtorian, I guess he died a long long time ago, it's quite sad really. After defending his kingdom against the invading dark forces from the west, Baxtorian returned to find his beautiful wife, Glarial, had been captured by the enemy.`,
              ],
              hadley => [
                  Mood.sad,
                  `This destroyed Baxtorian, after years of searching he became a recluse. In the secret home he had made for Glarial under the waterfall, he never came out and to this day no one has managed to get in.`,
              ],
              player => [Mood.neutral, `What happened to him?`],
              hadley => [Mood.neutral, `No one knows.`],
              options => [Ask.visit, [leadTo(worthVisiting)], Ask.nature, [leadTo(nature)], Ask.bye, [leadTo(bye)]],
          ]
        : [
              player => [Mood.neutral, `Can you tell me what happened to the elf king?`],
              hadley => [
                  Mood.neutral,
                  `There are many myths about Baxtorian. One popular story is that after defending his kingdom against the invading dark forces from the west, Baxtorian returned to find his wife Glarial had been captured by the enemy!`,
              ],
              hadley => [
                  Mood.neutral,
                  `This destroyed Baxtorian, after years of searching he became a recluse. In the secret home he had made for Glarial under the waterfall, he never came out and it is told that only Glarial could enter.`,
              ],
              player => [Mood.neutral, `What happened to him?`],
              hadley => [
                  Mood.neutral,
                  `Oh, I don't know. I believe we have some pages on him upstairs in our archives. If you wish to look at them please be careful, they're all pretty delicate.`,
              ],
              options => [Ask.visit, [leadTo(worthVisiting)], Ask.treasure, [leadTo(treasure)], Ask.bye, [leadTo(bye)]],
          ];

const worthVisiting = (player: Player): DialogueTree =>
    isNewHere(player)
        ? [
              player => [Mood.neutral, `What else is worth visiting around here?`],
              hadley => [
                  Mood.neutral,
                  `Well, there's a wide variety of wildlife, although unfortunately most of it's quite dangerous.\nPlease don't feed the goblins.`,
              ],
              player => [Mood.neutral, `OK.`],
              hadley => [
                  Mood.neutral,
                  `There is a lovely spot for a picnic on the hill to the north east, there's a monument to the deceased elven queen Glarial. It really is quite pretty.`,
              ],
              options => [Ask.king, [leadTo(elfKing)], Ask.nature, [leadTo(nature)], Ask.bye, [leadTo(bye)]],
          ]
        : [
              player => [Mood.neutral, `What else is worth visiting around here?`],
              hadley => [
                  Mood.neutral,
                  `There is a lovely spot for a picnic on the hill to the north east, there's a monument to the deceased elven queen Glarial. It really is quite pretty.`,
              ],
              player => [Mood.neutral, `Who was queen Glarial?`],
              hadley => [
                  Mood.neutral,
                  `Baxtorian's wife, the only other person who could also enter the waterfall. She was queen when this land was inhabited by elven kind. Glarial was kidnapped while`,
              ],
              hadley => [Mood.neutral, `Baxtorian was away, but they eventually recovered her body and brought her home to rest.`],
              player => [Mood.sad, `That's sad.`],
              hadley => [
                  Mood.neutral,
                  `True, I believe there's some information about her upstairs, if you look at them please be careful.`,
              ],
              options => [Ask.kingLater, [leadTo(elfKing)], Ask.treasure, [leadTo(treasure)], Ask.bye, [leadTo(bye)]],
          ];

const treasure = (): DialogueTree => [
    player => [Mood.neutral, `Is there treasure under the waterfall?`],
    hadley => [
        Mood.neutral,
        `Ha ha... Another treasure hunter. Well if there is no one's been able to get to it. They've been searching that river for decades, all to no avail.`,
    ],
    options => [Ask.kingLater, [leadTo(elfKing)], Ask.visitAgain, [leadTo(worthVisiting)], Ask.bye, [leadTo(bye)]],
];

const nature = (): DialogueTree => [
    player => [Mood.neutral, `I don't like nature, it gives me a rash!`],
    hadley => [Mood.neutral, `That's just silly talk.`],
];

const bye = (): DialogueTree => [player => [Mood.neutral, `Thanks then, goodbye.`], hadley => [Mood.neutral, `Enjoy your visit.`]];

export const talkToHadley: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'hadley' }], opening(player));
};

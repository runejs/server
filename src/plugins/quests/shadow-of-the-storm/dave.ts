import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { stateOf as golemStateOf } from '@plugins/quests/the-golem/stages';
import { isTakenIn } from './entrance';
import { BLACK_SILVERLIGHT, SIGIL, Stage, carries, stageOf } from './stages';
import { walksOff } from './walks-off';

/**
 * Evil Dave, at the portal while Denath prepares, and in the passage after Eric's death: 572 t816 to 827 and t1213 to 1221, 3333 t1795 to
 * 1807 and t2203 to 2211.
 */

/**
 * What counts as evil, by tip.it's guide of 22 September 2006, which leaves out the black beret by name. Of black dragonhide it says so in
 * its list of what one needs.
 */
const EVIL = [
    // Black mystic clothes
    'rs:mystic_hat:4099',
    'rs:mystic_robe_top:4101',
    'rs:mystic_robe_bottom:4103',
    'rs:mystic_gloves:4105',
    'rs:mystic_boots:4107',
    'rs:priest_gown',
    'rs:priest_gown:428',
    'rs:shade_robe',
    'rs:shade_robe:548',
    'rs:ghostly_boots',
    'rs:ghostly_robe',
    'rs:ghostly_robe:6108',
    'rs:ghostly_hood',
    'rs:ghostly_gloves',
    'rs:ghostly_cloak',
    'rs:farseer_helm',
    'rs:black_wizard_hat',
    'rs:black_robe',
    'rs:black_skirt',
    // Black armour, not trimmed
    'rs:black_platelegs',
    'rs:black_plateskirt',
    'rs:black_chainbody',
    'rs:black_platebody',
    'rs:black_med_helm',
    'rs:black_full_helm',
    'rs:black_sq_shield',
    'rs:black_kiteshield',
    'rs:mime_boots',
    'rs:cape:1019',
    'rs:black_desert_shirt',
    'rs:black_desert_robe',
    'rs:black_d_hide_vamb',
    'rs:black_d_hide_chaps',
    'rs:black_d_hide_body',
] as const;
/** Besides the sword, which counts as the third of what the transcript calls three (settled, coordinator, 25 December 2026). */
const PIECES_WANTED = 2;

const evilPieces = (player: Player): number => EVIL.filter(itemKey => player.equipment.has(itemKey)).length;
export const looksEvil = (player: Player): boolean => evilPieces(player) >= PIECES_WANTED;

const takesIn = new WeakSet<Player>();

const isEvil = (player: Player): DialogueTree => {
    if (!looksEvil(player)) {
        return [
            player => [Mood.happy, `I'm evil!`],
            dave => [Mood.confused, `You don't look evil. You certainly don't dress evil!`],
            player => [Mood.shifty, `I'm evil in disguise?`],
            dave => [Mood.angry, `There's no need for the disguise here! We're all evil!`],
        ];
    }
    const seesIt: DialogueTree = [
        player => [Mood.happy, `I'm evil!`],
        dave => [Mood.happy, `Yeah, I can see that. That outfit is totally evil!`],
    ];
    if (!carries(player, BLACK_SILVERLIGHT)) {
        return [
            ...seesIt,
            dave => [Mood.angry, `But what's that sword? It's far too shiny to be evil. We won't have any silver glowing swords in here!`],
        ];
    }
    return [
        ...seesIt,
        dave => [Mood.happy, `And I love that evil black sword!`],
        dave => [Mood.neutral, `Okay, I'll take you through to see Denath.`],
        execute(() => takesIn.add(player)),
    ];
};

const joins: [string, DialogueTree] = [
    `I want to join your group.`,
    [
        player => [Mood.neutral, `I want to join your group.`],
        dave => [Mood.shifty, `Well we do need one more person now, since... um.`],
        dave => [Mood.angry, `But we're an evil group! To join, you have to be evil!`],
        options => [
            `I'm evil!`,
            [leadTo(isEvil)],
            `Never mind, I'm not evil.`,
            [player => [Mood.sad, `Never mind, I'm not evil.`], dave => [Mood.angry, `Well get out of our evil temple then!`]],
        ],
    ],
];

const whatDoYouWant = (player: Player): DialogueTree => [
    dave => [Mood.quiz, `What do you want?`],
    options => [
        `I want to go through the portal.`,
        [player => [Mood.neutral, `I want to go through the portal.`], dave => [Mood.angry, `Go away! This is OUR portal now!`]],
        ...(stageOf(player) >= Stage.infiltrates ? joins : []),
        `Oh, nothing.`,
        [player => [Mood.neutral, `Oh, nothing.`], dave => [Mood.angry, `Go away then!`]],
        `Where did you get those robes?`,
        [
            player => [Mood.quiz, `Where did you get those robes?`],
            dave => [
                Mood.happy,
                `Yeah, evil, aren't they? One of the group made them. He said he found some mushrooms in the ruins that could dye things really black.`,
            ],
        ],
    ],
];

const throneIsBare: DialogueTree = [
    dave => [Mood.happy, `And we've got such an evil throne room to do our ritual in!`],
    dave => [Mood.angry, `It's just a pity someone's removed the gems from the throne. That kind of vandalism is TOTALLY NOT EVIL.`],
    player => [Mood.shifty, `Um... Yeah, who would do a thing like that?`],
];

const oneOfUs = (player: Player, as = player.appearance.gender === 0 ? 'brother' : 'sister'): DialogueTree => [
    // UNVERIFIED (CQ-110 c): "sister" alone is in Old School's transcript, whose player it was; a man is "brother" by us
    dave => [Mood.happy, `Welcome, ${as}! Soon we'll summon the great demon! Aren't we evil?`],
    options => [
        `Yeah!`,
        [player => [Mood.happy, `Yeah!`], dave => [Mood.happy, `Yeah!`], ...(golemStateOf(player).gems ? throneIsBare : [])],
        `But isn't evil, you know, bad?`,
        [player => [Mood.quiz, `But isn't evil, you know, bad?`], dave => [Mood.happy, `Yeah! We're BAD!`]],
        `Do you have the demonic sigil mould?`,
        [player => [Mood.quiz, `Do you have the demonic sigil mould?`], dave => [Mood.neutral, `No. Last I heard, Matthew had it.`]],
        `Do you know what happened to Josef?`,
        [
            player => [Mood.quiz, `Do you know what happened to Josef?`],
            dave => [Mood.neutral, `I didn't see anything. He left last night, and Denath only posted me here this morning.`],
        ],
    ],
];

const ericIsDead = (player: Player, npc: Npc): DialogueTree => [
    dave => [Mood.shock, `Eric's dead! Agrith-Naar killed him! That's EVIL!`],
    dave => [Mood.shock, `I mean, it's bad! In a BAD way!`],
    leadTo(() => whatNow(player, npc)),
];
const whatNow = (player: Player, npc: Npc): DialogueTree => [
    options => [
        `What happened?`,
        [
            player => [Mood.quiz, `What happened?`],
            dave => [Mood.scared, `The ceiling collapsed without warning! When I moved towards the staircase the walls started to shake.`],
            dave => [Mood.scared, `I'm scared of what will happen to me if I try to leave!`],
            leadTo(() => whatNow(player, npc)),
        ],
        `You've got to get back to the throne room!`,
        [
            player => [Mood.neutral, `You've got to get back to the throne room!`],
            dave => [Mood.confused, `But the portal is closing! We'll be trapped!`],
            player => [Mood.neutral, `Our only hope is to summon Agrith-Naar again so I can kill him! But I need eight people.`],
            dave => [Mood.happy, `You can kill him?`],
            // He is off as he says it (572 t1221)
            execute(() => {
                giveOrDrop(player, { itemId: gameId(SIGIL), amount: 1 });
                void walksOff(player, npc, 'dave');
            }),
            dave => [Mood.neutral, `You'd better take this then. It was Eric's sigil. Everyone in the ritual will need one!`],
        ],
        `By using 'evil' as a term of praise...`,
        [
            player => [Mood.angry, `By using 'evil' as a term of praise you have left yourself without a word to describe real evil!`],
            dave => [Mood.scared, `There's no time for that! Eric's DEAD!`],
            leadTo(() => whatNow(player, npc)),
        ],
    ],
];

export const talkToDaveAtDoor: npcInteractionActionHandler = async ({ player, npc }) => {
    takesIn.delete(player);
    const tree = stageOf(player) < Stage.inGroup ? whatDoYouWant(player) : oneOfUs(player);
    if ((await dialogue([player, { npc, key: 'dave' }], tree)) && takesIn.delete(player)) {
        await isTakenIn(player);
    }
};

export const talkToDaveInPassage: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'dave' }], ericIsDead(player, npc));
};

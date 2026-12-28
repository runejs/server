import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { takeItems } from '@plugins/travel/fare';
import { begins } from './game';
import { levelFor } from './rooms';
import { TREASURES, type Treasure } from './treasures';

/**
 * What the Guardian Mummy, Tarik and Simon Templeton say of the tomb: the OSRS wiki's transcripts as they stood before 27 April 2022, when they were rewritten,
 * which RuneScape's bear out; "I know what I'm doing - let's get on with it." is on a film of 13 January 2007. Two of the mummy's faces are recorded, the time's
 * end (552) and the sceptre's finding (549), and Tarik's first three (331).
 *
 * UNVERIFIED (PP-23): the other faces, which are ours. A film of 2006-07 with these talks would settle them.
 */
const CHARGED_SCEPTRE = 'rs:pharoah_s_sceptre';
const SCEPTRES = [CHARGED_SCEPTRE, 'rs:pharoah_s_sceptre:9046', 'rs:pharoah_s_sceptre:9048', 'rs:pharoah_s_sceptre:9050'];
const EMPTY_SCEPTRE = 'rs:pharoah_s_sceptre:9050';

/** What the mummy takes for the three charges: Jagex's manual (2701, 21 October 2006) and the RuneScape wiki of 28 August 2006. */
interface Offering {
    option: string;
    what: string;
    treasures: Treasure[];
    takes: number;
}
const OFFERINGS: Offering[] = [
    { option: 'Gold artefacts?', what: 'gold', treasures: ['rs:gold_seal', 'rs:golden_scarab', 'rs:golden_statuette'], takes: 6 },
    { option: 'Stone artefacts?', what: 'stone', treasures: ['rs:stone_seal', 'rs:stone_scarab', 'rs:stone_statuette'], takes: 12 },
    {
        option: 'Pottery and Ivory artefacts?',
        what: 'pottery or ivory',
        treasures: ['rs:ivory_comb', 'rs:pottery_scarab', 'rs:pottery_statuette'],
        takes: 24,
    },
];

/** Notes will do, by the transcript. */
const held = (player: Player, { treasures }: Offering): string[] =>
    treasures.flatMap(key => [key, `${key}:noted`]).filter(key => player.inventory.has(gameId(key)));
const countOf = (player: Player, offering: Offering): number =>
    held(player, offering).reduce((sum, key) => sum + player.inventory.amount(gameId(key)), 0);

const recharges = (player: Player, offering: Offering): DialogueTree => {
    if (countOf(player, offering) < offering.takes || !player.inventory.has(EMPTY_SCEPTRE)) {
        return [mummy => [Mood.neutral, `You need to have ${offering.takes} ${offering.what} artefacts to recharge your sceptre.`]];
    }
    let left = offering.takes;
    for (const key of held(player, offering)) {
        left -= takeItems(player, gameId(key), left);
    }
    player.removeFirstItem(EMPTY_SCEPTRE);
    player.giveItem(CHARGED_SCEPTRE);
    return [text => `You recharge your sceptre with ${offering.what.split(' ')[0]} artefacts.`];
};

const goesPlundering = (player: Player) => execute(() => startsGame(player));

const asksForCharges = (player: Player): DialogueTree => [
    player => [Mood.sad, 'This sceptre seems to have run out of charges.'],
    mummy => [Mood.angry, "You shouldn't have that thing in the first place, thief!"],
    player => [Mood.quiz, "If I gave you back some of the artefacts I've taken from the tomb, would you recharge the sceptre for me."],
    mummy => [Mood.neutral, "*sigh* Oh alright. But only if the sceptre is fully empty, I'm not wasting the King's magic..."],
    options => [
        ...OFFERINGS.flatMap(offering => [offering.option, [leadTo(player => recharges(player, offering))]]),
        "Actually, I'm more interested in plundering the tombs.",
        [goesPlundering(player)],
    ],
];

const GIVE_IT_A_GO = "I'm ready to give it a go now.";
const HOW_TO_LEAVE = 'How do I leave the game?';
const CHESTS = 'What about the chests and sarcophagi?';
const ARTEFACTS = 'Tell me more about these artefacts.';

const holdsWhat: DialogueTree = [
    mummy => [Mood.neutral, 'The artefacts are in the urns, chests and sarcophagi.'],
    mummy => [Mood.neutral, 'Urns contain snakes that guard them.'],
    mummy => [Mood.neutral, 'The sarcophagi take some strength to open. They take a while to open.'],
    mummy => [Mood.neutral, 'Of course, Mummies have been known to take a nap in the sarcophagi, so beware.'],
    mummy => [Mood.neutral, 'The golden chests generally contain better artefacts, but are also trapped with scarabs!'],
];
const whatTheyAre: DialogueTree = [
    mummy => [
        Mood.neutral,
        'There are a number of different artefacts, of three main types. The least valuable are the pottery statuettes and scarabs, and the ivory combs.',
    ],
    mummy => [Mood.neutral, 'Next are the stone scarabs, statuettes and seals, and finally the gold versions of those artefacts.'],
    mummy => [Mood.neutral, 'They are not old, but are well made.'],
    player => [Mood.quiz, "What do I do with artefacts once I've collected them?"],
    mummy => [Mood.neutral, 'That Simon Simpleton, I mean Templeton, will probably give you some money for them.'],
    mummy => [Mood.laugh, "He couldn't spot a real artefact if it came up to him and bit him in the face."],
    mummy => [
        Mood.neutral,
        "He usually slinks about near the pyramid north-east of Sophanem. I expect he's trying to get some poor fools to steal things from that pyramid as well.",
    ],
    mummy => [Mood.neutral, "I expect he'll give you more gold for some than others."],
];

/** The three questions, and what each leads on to. */
const asksOn = (player: Player, last: 'sceptre' | 'artefacts' = 'artefacts'): DialogueTree => [
    options => [
        HOW_TO_LEAVE,
        [
            player => [Mood.quiz, HOW_TO_LEAVE],
            mummy => [Mood.neutral, 'If at any point you decide you need to leave just use a glowing door.'],
            mummy => [Mood.neutral, 'The game will end and you will be taken out of the pyramid.'],
            leadTo(player => asksOn(player)),
        ],
        CHESTS,
        [player => [Mood.quiz, CHESTS], ...holdsWhat, leadTo(player => asksOn(player))],
        ...(last === 'sceptre'
            ? [
                  "What's this I hear about a Golden Sceptre?",
                  [
                      player => [Mood.quiz, "What's this I've heard about a Golden Sceptre?"],
                      mummy => [Mood.angry, 'Where did you hear about that?'],
                      player => [Mood.shifty, "I couldn't possibly say."],
                      mummy => [Mood.neutral, "It's the only genuinely valuable artefact in this place."],
                      mummy => [Mood.neutral, 'It links all the great pyramids in the area, and can be used to travel between them.'],
                      mummy => [
                          Mood.neutral,
                          "It requires charging with offerings of fine craftsmanship, that's why we have so many spare artefacts lying around.",
                      ],
                      mummy => [Mood.angry, "Anyway, I won't let you get your grubby little hands on the sceptre."],
                      leadTo(player => asksOn(player, 'sceptre')),
                  ],
              ]
            : [ARTEFACTS, [player => [Mood.quiz, ARTEFACTS], ...whatTheyAre, leadTo(player => asksOn(player, 'sceptre'))]]),
        GIVE_IT_A_GO,
        [goesPlundering(player)],
    ],
];

const explains = (player: Player): DialogueTree => [
    player => [Mood.quiz, 'That sounds like fun, what do I do?'],
    mummy => [Mood.neutral, 'You have five minutes to explore the treasure rooms and collect as many artefacts as you can.'],
    mummy => [Mood.neutral, 'The artefacts are in the urns, chests and sarcophagi found in each room.'],
    mummy => [
        Mood.neutral,
        'There are eight treasure rooms, each subsequent room requires higher thieving skills to both enter the room and thieve from the urns and other containers.',
    ],
    mummy => [Mood.neutral, 'The rewards also become more lucrative the further into the tomb you go.'],
    mummy => [Mood.neutral, 'You will also have to deactivate a trap in order to enter the main part of each room.'],
    mummy => [Mood.neutral, 'When you want to move onto the next room you need to find the correct door first.'],
    mummy => [Mood.neutral, 'There are four possible exits, you must open the door before finding out whether it is the exit or not.'],
    mummy => [Mood.neutral, 'Opening the doors require picking their locks. Having a lockpick will make this easier.'],
    options => [
        HOW_TO_LEAVE,
        [
            player => [Mood.quiz, HOW_TO_LEAVE],
            mummy => [Mood.neutral, 'If at any point you decide you need to leave just use a glowing door.'],
            mummy => [Mood.neutral, 'The game will end and you will be taken out of the pyramid.'],
            leadTo(player => asksOn(player)),
        ],
        'How do I get the artefacts?',
        [player => [Mood.quiz, 'How do I get the artefacts?'], ...holdsWhat, leadTo(player => asksOn(player))],
        'What do I do with the artefacts I collect?',
        [player => [Mood.quiz, 'What do I do with the artefacts I collect?'], ...whatTheyAre, leadTo(player => asksOn(player))],
        GIVE_IT_A_GO,
        [goesPlundering(player)],
    ],
];

const holdsASceptre = (player: Player): boolean => SCEPTRES.some(key => player.inventory.has(key));

const startsGame = (player: Player): void => {
    if (player.skills.getLevel('thieving') >= levelFor(0)) {
        begins(player);
    }
};

/** Its third option, which puts one in the first chamber in the same tick. */
export const startsAtOnce = ({ player }: NpcInteractionAction): void => startsGame(player);

export const talksToMummy = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await dialogue(
        [player, { npc, key: 'mummy' }],
        [
            mummy => [Mood.bored, '*sigh* Not another one.'],
            player => [Mood.quiz, 'Another what?'],
            mummy => [Mood.bored, "Another 'archaeologist'."],
            mummy => [Mood.angry, "I'm not going to let you plunder my Master's tomb you know."],
            player => [Mood.quiz, "That's a shame, have you got anything else I could do while I'm here?"],
            mummy => [Mood.bored, 'If it will keep you out of mischief I suppose I could set something up for you...'],
            mummy => [
                Mood.neutral,
                'I have a few rooms full of some things you humans might consider valuable, do you want to give it a go?',
            ],
            options => [
                'That sounds like fun, what do I do?',
                [leadTo(explains)],
                'Not right now.',
                [player => [Mood.neutral, 'Not right now.'], mummy => [Mood.neutral, 'Well, get out of here then.']],
                "I know what I'm doing - let's get on with it.",
                [
                    player => [Mood.happy, "I know what I'm doing - let's get on with it."],
                    mummy => [Mood.bored, "Fine, I'll take you to the first room now..."],
                    goesPlundering(player),
                ],
                ...(holdsASceptre(player) ? ['I want to charge my sceptre.', [leadTo(chargesSceptre)]] : []),
            ],
        ],
    );
};

const chargesSceptre = (player: Player): DialogueTree =>
    player.inventory.has(EMPTY_SCEPTRE)
        ? asksForCharges(player)
        : [mummy => [Mood.angry, "You shouldn't have that thing in the first place, thief!"]];

/** "Just 'use' the sceptre on the Mummy, who will complain about you owning it" (the RuneScape wiki, 14 June 2008). */
export const sceptreOnMummy = async ({ player, npc }: ItemOnNpcAction): Promise<void> => {
    await dialogue([player, { npc, key: 'mummy' }], chargesSceptre(player));
};
export const ANY_SCEPTRE = SCEPTRES;

const aboutPyramid: DialogueTree = [
    player => [Mood.quiz, "So what's in the pyramid?"],
    tarik => [Mood.confused, "Well, I'm not sure. First of all there's something odd about the doors on the place."],
    tarik => [Mood.neutral, "There's four of them - but three of them lead to an empty tomb."],
    tarik => [Mood.sad, 'The other one is guarded by something - I keep getting knocked out.'],
    tarik => [Mood.neutral, "If I make it through the door there's a Mummy waiting."],
    tarik => [Mood.confused, "But which door the right one is seems to change, it's all quite confusing."],
    player => [Mood.quiz, 'What about this Mummy?'],
    tarik => [
        Mood.neutral,
        "I don't think he likes people. However he does allow you to enter some of the rooms in the tomb. They are dangerous though.",
    ],
    player => [Mood.laugh, 'Bah, I laugh in the face of danger!'],
    tarik => [
        Mood.scared,
        "Well, if you go into that pyramid then you'll be laughing a lot then. It's full of poisonous snakes and scarabs, and rather nasty Mummies as well. You could die in there.",
    ],
    tarik => [
        Mood.sad,
        "I managed to get into one room, but the next room was harder. My lockpicking skills weren't good enough, maybe I should have brought a lockpick.",
    ],
    text =>
        'The first room in the pyramid requires a thieving level of 21. Each subsequent room requires an extra 10 levels of thieving skill to enter.',
    tarik => [
        Mood.neutral,
        "There are also lots of poisonous snakes in the urns. They'll bite you if they can. You might be able to charm them if you know how. I'd bring some antipoison anyway if I were you.",
    ],
    player => [Mood.happy, 'It all sounds like fun to me. So is there anything valuable in there?'],
    tarik => [
        Mood.shifty,
        'There are lots of artefacts, you should be able to sell them on the black market, I mean, to a legitimate trader, for some money.',
    ],
    player => [Mood.quiz, 'You mean Simon Templeton?'],
    tarik => [Mood.neutral, "Well, he's as 'legitimate' as you can get, if you can get out of this city and get to him."],
    player => [Mood.neutral, "I'll find a way. Is there anything else of value in there?"],
    tarik => [Mood.neutral, 'I have heard a rumour that there is a valuable magic sceptre in there as well.'],
    player => [Mood.quiz, 'Ah, now you have piqued my interest. What do you know about this sceptre?'],
    tarik => [
        Mood.neutral,
        "Not a lot. It is apparently made of gold and covered in jewels, and used to be owned by one of Tumeken's sons.",
    ],
    player => [Mood.quiz, 'Tumeken?'],
    tarik => [Mood.neutral, 'Tumeken, the sun god and head of the gods. His sons were the rulers, chosen by him to rule in his name.'],
    player => [Mood.happy, 'So these sons were rich and powerful then? This sceptre should be pretty good then.'],
    tarik => [Mood.neutral, 'Hmmm. Well it is supposed to have some magical powers.'],
    player => [Mood.happy, 'Magical powers? This sounds good. What are they?'],
    tarik => [Mood.neutral, "I'll let you know when I find it!"],
    player => [Mood.laugh, 'Not if I find it first!'],
    tarik => [Mood.angry, "Hey! If you find it I deserve a share of the profits! You wouldn't have known it existed without my help."],
    player => [Mood.shifty, "I'll think about it.... Right, I think I'd better investigate this place."],
];

export const talksToTarik = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await dialogue(
        [player, { npc, key: 'tarik' }],
        [
            tarik => [Mood.scared, 'Ouch!'],
            player => [Mood.quiz, 'Are you alright?'],
            tarik => [Mood.neutral, "I'm fine, I'm fine. Just a scratch."],
            options => [
                'Who are you then?',
                [
                    player => [Mood.quiz, 'Who are you then?'],
                    tarik => [Mood.quiz, "Me? I'm Tarik."],
                    player => [Mood.quiz, "That hat you're wearing doesn't look like it comes from around here?"],
                    tarik => [
                        Mood.neutral,
                        "It was a present, my employer thought it would suit me. I'm not sure it does, though it does keep the sun off very well.",
                    ],
                    player => [Mood.quiz, 'Who is your employer then?'],
                    tarik => [Mood.neutral, "Simon Templeton, though I haven't seen him since the town gates were closed off."],
                    player => [Mood.confused, 'Simon Templeton ... that name seems familiar?'],
                    tarik => [Mood.neutral, "He's an archaeologist, I worked as an assistant for him. Though I work for myself now."],
                    player => [Mood.quiz, 'So what have you been up to?'],
                    tarik => [Mood.neutral, 'Simon suggested that there might be riches to be found in that pyramid over there.'],
                    ...aboutPyramid,
                ],
                'How did you injure yourself?',
                [
                    player => [Mood.quiz, 'So how did you get injured?'],
                    tarik => [Mood.neutral, "I've been investigating that pyramid over there."],
                    ...aboutPyramid,
                ],
                'Do you know anything about this pyramid?',
                aboutPyramid,
            ],
        ],
    );
};

export const treasureOnTarik = async ({ player, npc }: ItemOnNpcAction): Promise<void> => {
    await dialogue(
        [player, { npc, key: 'tarik' }],
        [
            tarik => [Mood.quiz, "I see you've found some artefacts, where's my cut?"],
            player => [Mood.shifty, "Ah, yes - I left it in the bank. I'll bring it round later."],
            tarik => [Mood.neutral, "I'll be waiting..."],
        ],
    );
};

export const sceptreOnTarik = async ({ player, npc }: ItemOnNpcAction): Promise<void> => {
    await dialogue(
        [player, { npc, key: 'tarik' }],
        [
            player => [Mood.happy, 'Hey, look at this sceptre I found!'],
            tarik => [Mood.shock, 'Wow. It looks very valuable. You come to give me my share?'],
            player => [Mood.neutral, 'Actually, given the work I had to go through to get this, I think I earned it all by myself.'],
            tarik => [Mood.angry, "Hey, that's not fair. I told you about it!"],
            player => [Mood.neutral, 'The world is a harsh place Tarik. Live and learn.'],
        ],
    );
};

/** What Simon Templeton pays (Jagex's manual, 2701, 21 October 2006). */
export const SIMON_PAYS: Record<Treasure, number> = {
    'rs:ivory_comb': 50,
    'rs:pottery_scarab': 75,
    'rs:pottery_statuette': 100,
    'rs:stone_seal': 150,
    'rs:stone_scarab': 175,
    'rs:stone_statuette': 200,
    'rs:gold_seal': 750,
    'rs:golden_scarab': 1_000,
    'rs:golden_statuette': 1_250,
};
const COINS = 'rs:coins';
const isPlunder = (itemId: number): Treasure | undefined => TREASURES.find(key => gameId(key) === itemId);
export const holdsPlunder = (player: Player): boolean => TREASURES.some(key => player.inventory.has(key));

/** All that is sold in one go, or the one that was shown to him. */
const sells = (player: Player, treasures: readonly Treasure[], most = Number.POSITIVE_INFINITY): void => {
    let pays = 0;
    for (const key of treasures) {
        for (let sold = 0; sold < most && player.removeFirstItem(key) !== -1; sold++) {
            pays += SIMON_PAYS[key];
        }
    }
    if (pays > 0) {
        giveOrDrop(player, { itemId: gameId(COINS), amount: pays });
    }
};

/** The sceptre he takes for a fake, up to his last word on it. */
const REFUSES_SCEPTRE: DialogueTree = [
    simon => [Mood.quiz, "You sellin' me this gold coloured stick thing. Looks fake to me. I'll give you 100 gold for it."],
    player => [
        Mood.shock,
        "What! This is a genuine pharaoh's sceptre - made out of solid gold and finely jewelled with precious gems by the finest craftsmen in the area.",
    ],
    simon => [Mood.laugh, "Strewth! I can tell a pile of croc when I hear it! You've got the patter mate, but I'm no mug. That's a fake."],
    player => [Mood.angry, 'It has magical powers!'],
    simon => [
        Mood.laugh,
        "Oh, magical powers ... yeah, yeah, yeah. Heard it all before mate. I'll give you a 100 gold, or some 'magic beans'. Take it or leave it.",
    ],
    player => [Mood.angry, "I don't think so! I'll find someone who'll give me what it's worth."],
];

/** With things from the tomb in one's pack that is what one talks to him about; a sceptre among them he takes for a fake, and asks after the rest. */
export const offersPlunder = async (player: Player, npc: Npc): Promise<void> => {
    const sellsAll: DialogueTree = [
        execute(() => sells(player, TREASURES)),
        simon => [Mood.happy, 'Fair Dinkum mate, Bonzer doing business with you mate.'],
    ];
    const besidesSceptre: DialogueTree = [
        ...REFUSES_SCEPTRE,
        simon => [Mood.quiz, 'Suit yerself.. You wanna sell the other artefacts you have?'],
        options =>
            titled('Sell other artefacts?', [
                'Yes, as long as I get a decent price for them.',
                [player => [Mood.happy, 'Yes, as long as I get a decent price for them.'], ...sellsAll],
                "Nah, I've changed my mind.",
                [player => [Mood.neutral, "Nah, I've changed my mind."]],
            ]),
    ];
    await dialogue(
        [player, { npc, key: 'simon' }],
        [
            player => [Mood.happy, "I have some interesting artefacts I'd like you to look at."],
            simon => [Mood.happy, "Bonzer! Let's have a Butcher's mate."],
            simon => [Mood.quiz, "Do you want to flog the lot of 'em?"],
            options => [
                'Yes, show me the money.',
                [player => [Mood.happy, 'Yes, show me the money.'], leadTo(() => (holdsASceptre(player) ? besidesSceptre : sellsAll))],
                'No, let me think about it.',
                [
                    player => [Mood.neutral, 'No, let me think about it.'],
                    simon => [Mood.neutral, 'No probs mate. Just give me the items you want to sell and we can do them one by one.'],
                ],
            ],
        ],
    );
};

export const treasureOnSimon = async ({ player, npc, item }: ItemOnNpcAction): Promise<void> => {
    const treasure = isPlunder(item.itemId);
    if (!treasure) {
        return;
    }
    await dialogue(
        [player, { npc, key: 'simon' }],
        [
            simon => [Mood.happy, 'You wanna sell that mate?'],
            options => [
                'Yes, show me the money.',
                [
                    player => [Mood.happy, 'Yes, show me the money.'],
                    execute(() => sells(player, [treasure], 1)),
                    simon => [Mood.happy, 'Cheers mate!'],
                ],
                "No, I think I'll keep it.",
                [player => [Mood.neutral, "No, I think I'll keep it."]],
            ],
        ],
    );
};

export const sceptreOnSimon = async ({ player, npc }: ItemOnNpcAction): Promise<void> => {
    await dialogue([player, { npc, key: 'simon' }], [...REFUSES_SCEPTRE, simon => [Mood.neutral, 'Suit yerself..']]);
};

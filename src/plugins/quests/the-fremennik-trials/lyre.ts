import { NOTHING_INTERESTING } from '@engine/action/nothing-interesting';
import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { keptFromTeleporting } from '@plugins/buttons/magic-teleports.plugin';
import { freeTileAround } from '@plugins/combat/core/squares';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { teleportAsSpell } from '@plugins/items/teleports/spell-teleport';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { mesbox } from '@plugins/skills/thieving/thieving';
import { bestAxe } from '@plugins/skills/woodcutting/axes';
import { takeItems } from '@plugins/travel/fare';
import { LyreStep, fremennikName, isFremennik, isUnderWay, lyreStep, reachesStep, stateOf, takesOn, trialOf, update } from './stages';
import { bothAs, orOfTheFlower } from './trades';

/** Olaf the Bard and the lyre his trial asks for: from the swaying tree to the blessing of the lake's spirit. viking_olaf.rs2. */
export const OLAF = 'rs:olaf_the_bard';
const FOSSEGRIMEN = 'rs:fossegrimen';

export const BRANCH = 'rs:branch';
export const UNSTRUNG = 'rs:unstrung_lyre';
export const LYRE = 'rs:lyre';
/** Blessed, to be played on the stage. */
export const BLESSED_LYRE = 'rs:enchanted_lyre';
/** By how often each still takes its player to Rellekka. */
export const TELEPORT_LYRES = ['rs:enchanted_lyre_1', 'rs:enchanted_lyre_2', 'rs:enchanted_lyre_3', 'rs:enchanted_lyre_4'];
export const WOOL = 'rs:golden_wool';

export const Seq = { READY: 1318, PUTS_AWAY: 1319, PLAYS_ONCE: 1320, PLAYS: 1321 } as const;
export const Jingle = { OPENING: 'rs:refrain_start', REFRAIN: 'rs:refrain_loop', TUNED: 'rs:refrain_end' } as const;

const reminders = (player: Player): DialogueTree => [
    options => [
        `Remind me about crafting a lyre`,
        [leadTo(ofCrafting)],
        `Remind me about Fossegrimen`,
        [leadTo(ofFossegrimen)],
        `Remind me about playing on stage`,
        [leadTo(ofTheStage)],
        `I don't need a reminder`,
        [leadTo(noReminder)],
    ],
];
const ofCrafting = (): DialogueTree => [
    player => [Mood.quiz, `Can you remind me about making a lyre again, please Olaf?`],
    olaf => [
        Mood.neutral,
        `There are three parts to making the lyre; First you need to cut some special wood from the special musical tree which can be found just east of Rellekka.`,
    ],
    olaf => [
        Mood.neutral,
        `When you have the wood, you will need to use a knife to craft it into a Lyre. When you have an unstrung lyre, you will need to string it before you can play it.`,
    ],
    olaf => [
        Mood.neutral,
        `I would not use anything other than the golden string of Lalli, a troll who lives in a cave just to the South-east.`,
    ],
    olaf => [Mood.neutral, `Is that clear enough, outerlander? Would you like me to repeat anything?`],
    options => [
        `Remind me about Fossegrimen`,
        [leadTo(ofFossegrimen)],
        `Remind me about playing on stage`,
        [leadTo(ofTheStage)],
        `I don't need a reminder`,
        [leadTo(noReminder)],
    ],
];
const ofFossegrimen = (): DialogueTree => [
    player => [Mood.quiz, `Can you remind me about getting a blessing from Fossegrimen again?`],
    olaf => [
        Mood.neutral,
        `Certainly outerlander! Fossegrimen is a lake spirit who lives in the lake just to the South-west of here. She will bless you so that you may play your lyre,`,
    ],
    olaf => [
        Mood.neutral,
        `if you give her a worthy offering. She will only accept raw fish, so place a raw fish on her pedestal, and she will bless you. The better the offering, the longer`,
    ],
    olaf => [
        Mood.neutral,
        `the amount of time you will be blessed for. You will not be able to perform on stage without the blessing of the Fossegrimen.`,
    ],
    olaf => [Mood.neutral, `Is that clear enough, outerlander? Would you like me to repeat anything?`],
    options => [
        `Remind me about crafting a lyre`,
        [leadTo(ofCrafting)],
        `Remind me about playing on stage`,
        [leadTo(ofTheStage)],
        `I don't need a reminder`,
        [leadTo(noReminder)],
    ],
];
const ofTheStage = (): DialogueTree => [
    player => [Mood.quiz, `Can you remind me about how to perform at the longhall again please?`],
    olaf => [
        Mood.neutral,
        `He will not let you pass unless he believes you are ready to perform on stage. Simply go past him and onto the stage and use your lyre, and you will`,
    ],
    olaf => [
        Mood.neutral,
        `begin to play to entertain the revellers. If all has gone well, you will feel the music come to your mind, unbidden, as you sing an epic of your exploits.`,
    ],
    olaf => [
        Mood.neutral,
        `I will watch your performance from backstage, and also study how much the crowd likes you, and if I believe you have enough talent, then I will vote for you at the council.`,
    ],
    olaf => [Mood.neutral, `Is that clear enough, outerlander? Would you like me to repeat anything?`],
    options => [
        `Remind me about crafting a lyre`,
        [leadTo(ofCrafting)],
        `Remind me about Fossegrimen`,
        [leadTo(ofFossegrimen)],
        `I don't need a reminder`,
        [leadTo(noReminder)],
    ],
];
const noReminder = (): DialogueTree => [
    player => [Mood.neutral, `No thanks, I think that's all pretty straight forward. I'll go and make my lyre now.`],
];

const takesPart = (player: Player): DialogueTree => [
    olaf => [Mood.quiz, `Hello? Yes? You want something, outerlander?`],
    player => [Mood.quiz, `Are you a member of the council?`],
    olaf => [
        Mood.happy,
        `Why, indeed I am, outerlander! My talents as an exemplary musician made it difficult for them not to accept me! Why do you wish to know this?`,
    ],
    player => [
        Mood.neutral,
        `Well, I ask because I am currently doing the Fremennik trials so as to join your clan. I need seven of the twelve council of elders to vote for me.`,
    ],
    olaf => [
        Mood.neutral,
        `Ahhh... and you wish to earn my vote? I will gladly accept you as a Fremennik should you be able to prove yourself to have a little musical ability!`,
    ],
    player => [Mood.neutral, `So how would I do that?`],
    olaf => [
        Mood.neutral,
        `Why, by playing in our longhall! All you need to do is impress the revellers there with a few verses of an epic of your own creation!`,
    ],
    olaf => [Mood.quiz, `So what say you outerlander? Are you up for the challenge?`],
    options => [
        `Yes`,
        [
            execute(() => {
                takesOn(player, 'olaf');
                reachesStep(player, LyreStep.begun);
            }),
            player => [Mood.happy, `Sure! This certainly sounds pretty easy to accomplish - I'll have your vote in no time!`],
            olaf => [Mood.happy, `That is great news outerlander! We always need more music lovers here!`],
        ],
        `No`,
        [
            player => [
                Mood.angry,
                `Forget it! This all sounds like way too much work for a stupid vote at a meeting! I'll find someone else instead.`,
            ],
        ],
    ],
];

const whatToDo = (player: Player): DialogueTree =>
    stateOf(player).knowsOfEpic
        ? [
              player => [Mood.neutral, `What do I have to do to earn your vote at the council of elders again?`],
              olaf => [
                  Mood.neutral,
                  `Ah, it but a small thing outerlander. Simply make yourself an instrument, get the blessing of Fossegrimen, and then sing your own ballad at the longhall.`,
              ],
              olaf => [Mood.neutral, `Is that clear enough, outerlander? Would you like me to repeat anything?`],
              leadTo(reminders),
          ]
        : [
              player => [Mood.quiz, `So how would I go about writing this epic?`],
              olaf => [
                  Mood.neutral,
                  `Well, first of all you are going to need an instrument. Like all true bards you are going to have to make this yourself.`,
              ],
              player => [Mood.quiz, `How do I make an instrument?`],
              olaf => [
                  Mood.neutral,
                  `Well, it is a long and drawn-out process. Just east of this village there is an unusually musical tree that can be used to make very high quality instruments.`,
              ],
              olaf => [
                  Mood.neutral,
                  `Cut a piece from it, and then carve it into a special shape that will allow you to string it. Using a knife as you would craft any other wooden object would be best for this.`,
              ],
              player => [Mood.quiz, `Then what do I need to do?`],
              olaf => [
                  Mood.neutral,
                  `Next you will need to string your lyre. There is a troll to the South-east who has some golden wool. I would not recommend using anything else to string your lyre with.`,
              ],
              player => [Mood.quiz, `Anything else?`],
              olaf => [
                  Mood.neutral,
                  `Well, when you have crafted your lyre you will need the blessing of the Fossegrimen to tune your lyre to perfection before you even consider a public performance.`,
              ],
              player => [Mood.quiz, `Who or what is Fossegrimen?`],
              olaf => [
                  Mood.neutral,
                  `Fossegrimen is a lake spirit that lives just a little way South-west of this village. Make her an offering of fish, and you will then be ready for your performance.`,
              ],
              olaf => [
                  Mood.neutral,
                  `Make sure you give her a suitable offering however. If the offering is found to be unworthy, then you may find yourself unable to play your lyre with any skill at all!`,
              ],
              player => [Mood.quiz, `So what would be a worthy offering?`],
              olaf => [Mood.neutral, `A raw shark, manta ray, or sea turtle should be sufficient as an offering.`],
              player => [Mood.quiz, `Okay, what else do I need to do?`],
              olaf => [
                  Mood.neutral,
                  `When you have crafted your lyre and been blessed by Fossegrimen, then you will finally be ready to make your performance to the revellers at the longhall.`,
              ],
              olaf => [
                  Mood.neutral,
                  `Head past the bouncers and onto the stage, and then begin to play. If all goes well, you should find the music spring to your mind and sing your own epic on the spot.`,
              ],
              olaf => [
                  Mood.neutral,
                  `I will observe both you and the audience, and if you show enough talent, I will happily vote in your favour at the council of elders.`,
              ],
              execute(() => update(player, { knowsOfEpic: true })),
              olaf => [Mood.neutral, `Is that clear enough, outerlander? Would you like me to repeat anything?`],
              leadTo(reminders),
          ];

const ofOlaf = (player: Player): DialogueTree => {
    if (isFremennik(player)) {
        return [
            olaf => [Mood.quiz, `Hello again to you ${fremennikName(player)}. Us bards should stick together, what?`],
            options => [
                `I was wondering...`,
                [
                    player => [Mood.quiz, `I was wondering... Can I learn to play my lyre again?`],
                    olaf => [
                        Mood.neutral,
                        `Well, that is an interesting question. Let me let you into a little secret. If you make another offering to Fossegrimen you will learn a secret melody.`,
                    ],
                    player => [Mood.quiz, `What kind of melody?`],
                    olaf => [
                        Mood.neutral,
                        `It is the song of Rellekka. When you play it, it will bring you back to this town wherever you are in this world.`,
                    ],
                    olaf => [
                        Mood.neutral,
                        `We often go adventuring with bards for precisely this reason; No matter where we have ended up we can return safe and sound to home.`,
                    ],
                    player => [Mood.happy, `Thanks Olaf!`],
                ],
                `I forget now...`,
                [player => [Mood.confused, `I forget now...`]],
            ],
        ];
    }
    if (!isUnderWay(player)) {
        return [
            player => [Mood.neutral, `Hello there. So you're a bard?`],
            olaf => [Mood.neutral, `I am afraid I cannot speak to outerlanders. Besides, I am busy composing an epic.`],
        ];
    }
    const state = trialOf(player, 'olaf');
    return state === 'won'
        ? [
              player => [Mood.quiz, `So can I rely on your vote with the council of elders in my favour?`],
              olaf => [
                  Mood.happy,
                  `You have a truly poetic soul! Anyone who can compose such a beautiful epic, and then perform it so flawlessly can only bring good to our clan!`,
              ],
              player => [Mood.quiz, `Erm... so that's a yes, then?`],
              olaf => [Mood.happy, `Absolutely! We must collaborate together on a duet sometime, don't you think?`],
          ]
        : state === 'started'
          ? whatToDo(player)
          : takesPart(player);
};

export const talkToOlaf: npcInteractionActionHandler = async ({ player, npc }) => {
    const own = ofOlaf(player);
    await dialogue([player, ...bothAs(npc, 'olaf')], isUnderWay(player) ? orOfTheFlower(player, OLAF, own) : own);
};

const WOODCUTTING_NEEDED = 40;
const CRAFTING_NEEDED = 40;
const FLETCHING_NEEDED = 25;
const CARVES = 1248;

/**
 * UNVERIFIED (FT-14): that a black axe does not cut it is a guide's of 28 August 2006 (tip.it, 79: "black doesn't work!"), and what is said to one who
 * has no other, the line of one who has none. A film of somebody trying would settle both.
 */
const axeForIt = (player: Player) => {
    const axe = bestAxe(player);
    return axe?.metal === 'black' ? null : axe;
};

export const cutsBranch: objectInteractionActionHandler = async ({ player }) => {
    if (player.skills.getLevel('woodcutting') < WOODCUTTING_NEEDED) {
        mesbox(player, 'You are not a high enough Woodcutting level to chop a branch from this tree. You need a Woodcutting level of 40.');
        return;
    }
    const axe = axeForIt(player);
    if (!axe) {
        player.sendMessage('You need an axe to chop down this tree.');
        player.sendMessage('You do not have an axe that you have the Woodcutting level to use.');
        return;
    }
    if (player.inventory.isFull()) {
        mesbox(player, 'You do not have enough free space in your inventory to chop this tree.');
        return;
    }
    player.sendMessage('You swing your axe at the tree.');
    player.playAnimation(axe.animationId);
    if (!(await waitsThere(player, 2))) {
        return;
    }
    player.sendMessage('You cut a branch from the strangely musical tree.');
    player.stopAnimation();
    giveOrDrop(player, { itemId: gameId(BRANCH), amount: 1 });
    player.skills.addExp('woodcutting', 1);
};

export const carvesLyre: itemOnItemActionHandler = async ({ player }) => {
    if (player.skills.getLevel('crafting') < CRAFTING_NEEDED) {
        mesbox(player, 'You need to have a Crafting level of 40 to make a lyre.');
        return;
    }
    player.sendMessage('You craft an unstrung lyre out of the branch.');
    player.playAnimation(CARVES);
    if ((await waitsThere(player, 0)) && player.removeFirstItem(BRANCH) !== -1) {
        player.giveItem(UNSTRUNG);
        player.skills.addExp('crafting', 1);
    }
};

export const stringsLyre: itemOnItemActionHandler = ({ player }) => {
    if (player.skills.getLevel('fletching') < FLETCHING_NEEDED) {
        mesbox(player, 'You need to have a Fletching level of 25 to string the lyre.');
        return;
    }
    if (!player.inventory.has(WOOL) || !player.inventory.has(UNSTRUNG)) {
        return;
    }
    player.sendMessage('You attach the golden strings to the lyre.');
    player.removeFirstItem(WOOL);
    player.removeFirstItem(UNSTRUNG);
    player.giveItem(LYRE);
    player.skills.addExp('fletching', 1);
};

/** What she takes, and how often the lyre then takes its player home: Jagex's manual, 2326, of 2 November 2006. */
const WORTHY: Record<string, number> = { 'rs:raw_shark': 2, 'rs:raw_sea_turtle': 3, 'rs:raw_manta_ray': 4 };
const TOO_SMALL = [
    'rs:raw_shrimp',
    'rs:raw_anchovies',
    'rs:raw_sardine',
    'rs:raw_salmon',
    'rs:raw_trout',
    'rs:raw_giant_carp',
    'rs:raw_cod',
    'rs:raw_herring',
    'rs:raw_pike',
    'rs:raw_mackerel',
    'rs:raw_tuna',
    'rs:raw_bass',
    'rs:raw_swordfish',
    'rs:raw_lobster',
    'rs:raw_karambwan',
    'rs:raw_karambwanji',
];
export const FISH = [...Object.keys(WORTHY), ...TOO_SMALL];
const SHE_RISES_AT = new Position(2626, 3596, 0);
const SHE_STAYS = 80;

const risesToSee = async (player: Player): Promise<Npc> => {
    const here = activeWorld
        .findNpcsByKey(FOSSEGRIMEN, player.instance.instanceId)
        .find(npc => npc.exists && npc.position.equals(SHE_RISES_AT));
    const spirit = here ?? (await activeWorld.spawnNpc(FOSSEGRIMEN, SHE_RISES_AT.copy(), 'NORTH', 0, player.instance, { respawn: false }));
    if (!here) {
        void schedule(SHE_STAYS).then(() => spirit.exists && spirit.kill(false));
    }
    spirit.face(player.position);
    return spirit;
};

export const offersFish: itemOnObjectActionHandler = async ({ player, item }) => {
    if (!player.inventory.has(LYRE)) {
        player.sendMessage('You need a strung lyre before you can make an offering to Fossegrimen.');
        return;
    }
    const isOfTheTribe = isFremennik(player);
    const fish = FISH.find(key => gameId(key) === item.itemId);
    if (!fish || !(isOfTheTribe || trialOf(player, 'olaf') === 'started')) {
        player.sendMessage(NOTHING_INTERESTING);
        return;
    }
    const homeward = WORTHY[fish];
    if (homeward === undefined) {
        player.sendMessage('Fossegrimen requires a greater offering to enchant your lyre.');
        return;
    }
    const spirit = await risesToSee(player);
    if (!takeItems(player, item.itemId, 1) || player.removeFirstItem(LYRE) === -1) {
        return;
    }
    player.giveItem(isOfTheTribe ? TELEPORT_LYRES[homeward - 1] : BLESSED_LYRE);
    if (isOfTheTribe) {
        player.sendMessage('Your lyre is now enchanted. You can use it to teleport to Rellekka.');
        player.sendMessage('When the enchantment wears off you will need to re-enchant it.');
    } else {
        player.sendMessage('Fossegrimen has enchanted your lyre so that you may play it.');
    }
    await dialogue(
        [player, { npc: spirit, key: 'fossegrimen' }],
        isOfTheTribe
            ? [fossegrimen => [Mood.happy, `I offer you this enchantment for your worthy offering.`]]
            : [
                  fossegrimen => [
                      Mood.neutral,
                      `Many thanks for the offering outerlander. Please accept as a gift the ability to play your lyre...`,
                  ],
              ],
    );
};

export const triesPlainLyre: itemInteractionActionHandler = async ({ player }) => {
    await dialogue([player], [player => [Mood.sad, `I really wouldn't know where to begin playing anything on this...`]]);
};

/** map_findsquare(0_41_56_38_60, 0, 2, lineofwalk), at the town's southern gate. */
const HOME = new Position(2662, 3644, 0);
const WITHIN = 2;

export const playsHome: itemInteractionActionHandler = async ({ player, itemId, itemSlot }) => {
    const landing = freeTileAround(player, HOME, 0, WITHIN) ?? HOME;
    if (player.delayManager.isDelayed() || keptFromTeleporting(player, landing)) {
        return;
    }
    player.playAnimation(Seq.PLAYS_ONCE);
    player.music.jingle(Jingle.TUNED);
    if (!(await waitsThere(player, 2)) || !(await teleportAsSpell(player, landing))) {
        return;
    }
    player.sendMessage('Your lyre teleports you to Rellekka.');
    if (player.inventory.items[itemSlot]?.itemId === itemId) {
        const left = TELEPORT_LYRES.findIndex(key => gameId(key) === itemId);
        player.inventory.set(itemSlot, { itemId: gameId(left > 0 ? TELEPORT_LYRES[left - 1] : LYRE), amount: 1 });
    }
};

/** Each with the ticks it lasts: the script's weakqueue(n), which its engine runs n + 1 ticks on. */
const SCALES: [line: string, jingle: string, then: number][] = [
    ['Doh Ray Me So.', Jingle.OPENING, 4],
    ['Fah La Ti Doh.', Jingle.REFRAIN, 4],
    ['La La La La.', Jingle.REFRAIN, 4],
    ['De-Doo-De-Doo.', Jingle.REFRAIN, 3],
];

/** Away from the stage the blessed lyre only gives a scale, for as long as its player stands still. */
export const tunesLyre = async (player: Player): Promise<void> => {
    const passes = (ticks: number): Promise<void> => player.tickQueue.requestTicks({ ticks, type: QueueType.WEAK });
    player.sendMessage('You withdraw your lyre.');
    player.playAnimation(Seq.READY);
    try {
        await passes(1);
        for (const [line, jingle, then] of SCALES) {
            player.playAnimation(Seq.PLAYS);
            player.overhead(line);
            player.music.jingle(jingle);
            await passes(then);
        }
        player.playAnimation(Seq.PLAYS_ONCE);
        player.music.jingle(Jingle.TUNED);
        await passes(3);
        player.sendMessage('Your lyre is perfectly tuned.');
    } catch {
        // They have gone about something else
    }
};

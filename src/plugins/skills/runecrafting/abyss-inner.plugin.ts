import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { anotherSmallPouch, hasDegradedPouches, hasSmallPouch, repairPouches } from '@plugins/skills/runecrafting/essence-pouches.plugin';
import { altars } from '@plugins/skills/runecrafting/runecrafting-constants';
import { carriesWeaponryOrArmour } from '@plugins/travel/entrana-search';

/**
 * The Abyss's inner ring (13 June 2005): a rift to every altar but the Astral, no talisman or tiara needed (OSRS wiki:
 * Abyss); the rifts are the 435's objects 7129-7141, "Exit-through". The cosmic rift needs Lost City, the law rift
 * Troll Stronghold and the death rift Mourning's End Part II (OSRS wiki: Abyss), and the law rift lets nobody through with weapons or armour,
 * as Entrana does ("All restrictions still apply", RuneScape wiki, 30 November 2006). The altars' own ruins ask for no quest. The blood and soul
 * rifts could not be used until 2016: "A strange power blocks your exit." (OSRS wiki: Transcript:Blood rift, historical).
 * Which tile a rift puts a player on is not recorded either; they arrive where the ruins put them.
 *
 * UNVERIFIED (CB-108): what whoever may not pass is told. For want of the quest it is what a rift of the Guardians of the Rift says (2024, OSRS 1840
 * t2527); for weapons and armour the first words of Entrana's monks (OSRS 312 t5469). Somebody turned away in the Abyss would settle both.
 */
const RIFTS: Record<string, string> = {
    'rs:object/7129': 'fire',
    'rs:object/7130': 'earth',
    'rs:object/7131': 'body',
    'rs:object/7132': 'cosmic',
    'rs:object/7133': 'nature',
    'rs:object/7134': 'chaos',
    'rs:object/7135': 'law',
    'rs:object/7136': 'death',
    'rs:object/7137': 'water',
    'rs:object/7138': 'soul',
    'rs:object/7139': 'air',
    'rs:object/7140': 'mind',
    'rs:object/7141': 'blood',
};
const RIFT_QUESTS: Record<string, { id: string; name: string }> = {
    cosmic: { id: 'rs:lost_city', name: 'Lost City' },
    law: { id: 'rs:troll_stronghold', name: 'Troll Stronghold' },
    death: { id: 'rs:mournings_ends_part_2', name: "Mourning's End Part II" },
};
const SHUT = ['blood', 'soul'];

const exitThrough: objectInteractionActionHandler = async ({ player, object }) => {
    const name = RIFTS[`rs:object/${object.objectId}`];
    if (!name) {
        return;
    }
    if (SHUT.includes(name)) {
        player.sendMessage('A strange power blocks your exit.');
        return;
    }
    const quest = RIFT_QUESTS[name];
    if (quest && !player.getQuest(quest.id).complete) {
        await dialogue([player], [text => `You must complete ${quest.name} before you can enter this rift.`]);
        return;
    }
    if (name === 'law' && carriesWeaponryOrArmour(player)) {
        await dialogue([player], [text => `NO WEAPONS OR ARMOUR are permitted on holy Entrana AT ALL.`]);
        return;
    }
    const entrances = altars.get(name)!.entrances;
    player.teleport(entrances[randomBetween(0, entrances.length - 1)]);
};

/**
 * The Dark mage at the centre of the inner ring (OSRS wiki: Dark Mage (Abyss), 3039 4834), holding the rift open. His
 * lines are the RuneScape wiki's Transcript:Dark mage (revision 33701725, from before OSRS rewrote them); the pouch
 * repair's are Lost City 377's, which cites a video of it (youtube lVqdhR0n0CA at 1:02). He offers help when a pouch
 * is worn, or the Abyssal book or the small pouch is lost, from the inventory and the bank alike.
 */
const BOOK = 'rs:abyssal_book';

const ownsBook = (player: Player): boolean =>
    player.inventory.has(gameId(BOOK)) || player.bank.items.some(item => item?.itemId === gameId(BOOK));

const talkToDarkMage: npcInteractionActionHandler = async ({ player, npc }) => {
    const degraded = hasDegradedPouches(player);
    const lostBook = !ownsBook(player);
    const lostPouch = !hasSmallPouch(player);

    const okSorry: DialogueTree = [
        player => [Mood.sad, `Ok, sorry.`],
        mage => [
            Mood.angry,
            `I am attempting to subdue the elemental mechanisms of the universe to my will. Inane chatter from random idiots is not helping me achieve this!`,
        ],
    ];
    const whyNot = (): DialogueTree => [
        player => [Mood.quiz, `Why not?`],
        mage => [
            Mood.neutral,
            `Well, if my concentration is broken while keeping this gate open, then, if we are lucky, everyone within a one mile radius will either have their heads explode, or will be consumed internally by the creatures of the Abyss.`,
        ],
        player => [Mood.confused, `Erm... And if we are unlucky?`],
        mage => [
            Mood.neutral,
            `If we are unlucky, then the entire universe will begin to fold in upon itself, and all reality as we know it will be annihilated in a single stroke.`,
        ],
        mage => [Mood.angry, `So leave me alone!`],
        options => [`What are you doing here?`, whatDoing(), `Ok, Sorry.`, okSorry],
    ];
    const whatDoing = (): DialogueTree => [
        player => [Mood.quiz, `What are you doing here?`],
        mage => [
            Mood.neutral,
            `Do you mean what am I doing here in Abyssal space, or are you asking me what I consider my ultimate role to be in this voyage that we call life?`,
        ],
        player => [Mood.quiz, `Um... the first one.`],
        mage => [
            Mood.neutral,
            `By remaining here and holding this portal open, I am providing a permanent link between normal space and this strange dimension that we call Abyssal space.`,
        ],
        mage => [Mood.neutral, `As long as this spell remains in effect, we have the capability to teleport into abyssal space at will.`],
        mage => [Mood.angry, `Now leave me be! I can afford no distraction in my task!`],
        options => [`Why not?`, whyNotShort, `Ok, Sorry.`, okSorry],
    ];
    // The loop back from "What are you doing here?" to "Why not?" ends with that answer's own choices
    const whyNotShort: DialogueTree = [
        player => [Mood.quiz, `Why not?`],
        mage => [
            Mood.neutral,
            `Well, if my concentration is broken while keeping this gate open, then, if we are lucky, everyone within a one mile radius will either have their heads explode, or will be consumed internally by the creatures of the Abyss.`,
        ],
        player => [Mood.confused, `Erm... And if we are unlucky?`],
        mage => [
            Mood.neutral,
            `If we are unlucky, then the entire universe will begin to fold in upon itself, and all reality as we know it will be annihilated in a single stroke.`,
        ],
        mage => [Mood.angry, `So leave me alone!`],
        options => [`Ok, Sorry.`, okSorry],
    ];

    const anotherBook: DialogueTree = [
        player => [Mood.neutral, `Can I have another Abyssal book? I seem to have misplaced the one I was given.`],
        execute(() => giveOrDrop(player, { itemId: gameId(BOOK), amount: 1 })),
        mage => [Mood.neutral, `Here, take it, it is important to pool our research. Now leave me be, I must concentrate!`],
    ];
    // UNVERIFIED (MR-91): the words; that he replaces it is the RuneScape wiki's (30 November 2006). A film of one who asks would settle them
    const anotherPouch: DialogueTree = [
        player => [Mood.neutral, `Can I have another small pouch? I seem to have misplaced the one I was given.`],
        execute(() => {
            const itemId = anotherSmallPouch(player);
            if (itemId !== null) {
                giveOrDrop(player, { itemId, amount: 1 });
            }
        }),
        mage => [Mood.neutral, `Here, take it. Now leave me be, I must concentrate!`],
    ];
    const repair: DialogueTree = [
        player => [Mood.quiz, `I think my essence pouches might be degrading... Can you restore them for me?`],
        execute(() => repairPouches(player)),
        mage => [Mood.angry, `A simple transfiguration spell should resolve that for you. Now leave me be!`],
    ];
    const nothing: DialogueTree = [
        player => [Mood.neutral, `Actually, I can't think of anything right now...`],
        mage => [Mood.angry, `THEN STOP DISTRACTING ME!`],
        mage => [Mood.neutral, `Honestly, you have no idea of the pressure I am under attempting to keep this portal open!`],
    ];
    const help: DialogueTree = [
        player => [Mood.neutral, `Sorry to disturb you, I just needed your help with something quickly.`],
        mage => [Mood.angry, `What? Oh... Very well. What did you want?`],
        options => [
            ...(lostBook ? [`Can I have another Abyssal book?`, anotherBook] : []),
            ...(lostPouch ? [`Can I have another small pouch?`, anotherPouch] : []),
            ...(degraded ? [`Can you repair my pouches?`, repair] : []),
            `Actually, I can't think of anything right now...`,
            nothing,
        ],
    ];

    const choices: (string | DialogueTree)[] = [`Why not?`, whyNot(), `What are you doing here?`, whatDoing()];
    if (degraded || lostBook || lostPouch) {
        choices.push(`I need your help with something...`, help);
    }
    choices.push(`Ok, Sorry.`, okSorry);

    await dialogue(
        [player, { npc, key: 'mage' }],
        [player => [Mood.neutral, `Hello there.`], mage => [Mood.angry, `Quiet! You must not break my concentration!`], options => choices],
    );
};

export default {
    pluginId: 'rs:abyss_inner',
    hooks: [
        { type: 'object_interaction', objectIds: Object.keys(RIFTS), options: 'exit-through', walkTo: true, handler: exitThrough },
        {
            type: 'npc_interaction',
            npcs: 'rs:dark_mage:2262',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkToDarkMage,
        },
    ],
};

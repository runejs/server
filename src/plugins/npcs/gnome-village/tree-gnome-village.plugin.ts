import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The Tree Gnome Village, its maze and the battlefield to the north, as before the Tree Gnome Village quest: Elkoy at the maze and
 * in the village, Kalron, Remsai, the singing gnomes, Bolkoy and his shop, Commander Montai and his trackers, and Lieutenant
 * Schepbur with his tortoises. The words are the OSRS wiki's (Transcript:Elkoy rev 15030088, Kalron 15030090, Remsai 15007191,
 * Local Gnome 15007192, Bolkoy 15110932, Commander Montai 15007196, Tracker gnome 1 to 3 15030113, 15030114 and 15030099,
 * Lieutenant Schepbur 15096159); the moods are Lost City 377's for the same lines. What they say once the quest is begun, and
 * Elkoy's walk through the maze, come with the quest.
 *
 * UNVERIFIED (MT-20): no source gives Lieutenant Schepbur's faces, so they are neutral. A recording would settle them.
 */
const SHOP = 'rs:shop/gnomeshop';

/** A talk that is the same each time. */
const says =
    (tree: DialogueTree): npcInteractionActionHandler =>
    async ({ player, npc }) => {
        await dialogue([player, { npc, key: 'npc' }], tree);
    };

const elkoy = (home: 'maze' | 'village', sort: string): npcInteractionActionHandler =>
    says([
        player => [Mood.neutral, `Hello there.`],
        npc => [Mood.happy, `Hello, welcome to our ${home}. I'm Elkoy the tree gnome.`],
        player => [Mood.quiz, sort],
        npc => [
            Mood.sad,
            `There's not many of us left. Once you could find tree gnomes anywhere in the world, now we hide in small groups to avoid capture.`,
        ],
        player => [Mood.quiz, `Capture by whom?`],
        npc => [Mood.angry, `Tree gnomes have been hunted for so called 'fun' since as long as I can remember.`],
        npc => [
            Mood.sad,
            `Our main threat nowadays are General Khazard's troops. They know no mercy, but are also very dense. They'll never find their way through our maze.`,
        ],
        npc => [Mood.neutral, `Have fun.`],
    ]);

const battling = says([
    player => [Mood.neutral, `Hello.`],
    npc => [Mood.angry, `I can't talk now. Can't you see we're trying to win a battle here?`],
]);

const talkToBolkoy: npcInteractionActionHandler = async ({ player, npc }) => {
    let trades = false;
    await dialogue(
        [player, { npc, key: 'bolkoy' }],
        [
            player => [Mood.neutral, `Hello there.`],
            bolkoy => [Mood.neutral, `Hello stranger, new to these parts?`],
            bolkoy => [Mood.happy, `I'm Bolkoy by the way. I'm the village shopkeeper. Would you like to buy something?`],
            options => [
                `What have you got?`,
                [
                    player => [Mood.quiz, `What have you got?`],
                    bolkoy => [Mood.neutral, `Take a look.`],
                    execute(() => {
                        trades = true;
                    }),
                ],
                `No thank you.`,
                [player => [Mood.neutral, `No thank you.`], bolkoy => [Mood.neutral, `Ok, maybe later.`]],
            ],
        ],
    );
    if (trades) {
        findShop(SHOP)?.open(player);
    }
};

/** The second tracker is held by Khazard's men, and heard through the bars (Lost City's p_aprange(2)). */
const PRISONER = 'rs:tracker_gnome_2';

const TALKS: [string | string[], npcInteractionActionHandler][] = [
    ['rs:elkoy', elkoy('maze', `I haven't heard of your sort.`)],
    ['rs:elkoy:474', elkoy('village', `I haven't heard of your sort before.`)],
    [
        'rs:kalron',
        says([
            player => [Mood.neutral, `Hello.`],
            npc => [
                Mood.sad,
                `Gotta find a way out. We built this maze for protection but I can't get used to it. I'm always getting lost.`,
            ],
        ]),
    ],
    [
        'rs:remsai',
        says([
            player => [Mood.neutral, `Hello.`],
            npc => [Mood.happy, `Well done, well done. Not many find their way in here.`],
            npc => [Mood.happy, `I'm Remsai, a tree gnome. We live in this maze for our protection. Have a look around and enjoy.`],
        ]),
    ],
    [
        'rs:local_gnome:485',
        says([
            player => [Mood.neutral, `Hello.`],
            npc => [Mood.happy, `Lardi dee, lardi da.`],
            player => [Mood.confused, `Are you alright?`],
            npc => [Mood.happy, `Hee hee, lardi da, lardi dee. @whi@(The gnome appears to be singing.)`],
        ]),
    ],
    ['rs:bolkoy', talkToBolkoy],
    [
        'rs:commander_montai',
        says([
            player => [Mood.neutral, `Hello.`],
            npc => [
                Mood.angry,
                `I can't talk now. Can't you see we're trying to win a battle here? If we can't hold back Khazard's men we're all doomed.`,
            ],
        ]),
    ],
    [['rs:tracker_gnome_1', 'rs:tracker_gnome_3'], battling],
    [
        PRISONER,
        says([
            player => [Mood.neutral, `Hello.`],
            npc => [Mood.shifty, `I can't talk now. If the guards catch me I'll be dead gnome meat.`],
        ]),
    ],
    [
        'rs:lieutenant_schepbur',
        says([
            npc => [Mood.neutral, `Move into position lads! eh? Who are you and what do you want?`],
            player => [Mood.neutral, `Who are you then?`],
            npc => [Mood.neutral, `Lieutenant Shepbur, commanding officer of the new Armoured Tortoise Regiment.`],
            player => [Mood.neutral, `There's only two tortoises here, that's hardly a regiment.`],
            npc => [
                Mood.neutral,
                `This is just the beginning! Gnome breeders and trainers are already working to expand the number of units. Soon we'll have hundreds of these beauties, nay thousands! And they will not only carry mages and`,
            ],
            npc => [
                Mood.neutral,
                `archers but other fiendish weapons of destruction of gnome devising. An army of giant tortoises will march upon this battlefield and rain the fire of our wrath upon all our enemies! Nothing will be able to stop us!`,
            ],
            player => [Mood.neutral, `Oooookayy...... I'll leave you to it then....`],
        ]),
    ],
];

export default {
    pluginId: 'rs:tree_gnome_village',
    hooks: TALKS.map(([npcs, handler]) => ({
        type: 'npc_interaction',
        npcs,
        options: 'talk-to',
        walkTo: true,
        priority: -20,
        mayPass: true,
        ...(npcs === PRISONER ? { approachRange: 2 } : {}),
        handler,
    })),
};

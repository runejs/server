import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { extraChoices } from '@plugins/npcs/extra-choices';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';

/**
 * Hemenster outside its fishing contest: Morris at the contest's gate, Grandpa Jack, and the forester who keeps McGrubor's
 * Wood. The words are the OSRS wiki's Transcript:Morris (rev 15030314), Grandpa Jack (15221333) and Forester (McGrubor's Wood)
 * (14430581); the moods and the forester's silence are Lost City 377's, where it has the line. The contest's own gate, Morris to who
 * has its pass, and what Grandpa Jack says of it to a player in it are the quest's (quests/fishing-contest).
 *
 * UNVERIFIED (MT-20): the faces for the sale of the rod and for what Morris says past his first answer (OSRS 1441 t33554), which
 * are neutral. A recording would settle them.
 */
const FORESTER = 'rs:forester:231';
const ROD = 'rs:fishing_rod';
const ROD_PRICE = 5;

const talkToMorris: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'morris' }],
        [
            player => [Mood.confused, `What are you sitting around here for?`],
            morris => [Mood.neutral, `I'm making sure only those with a competition pass enter the fishing contest.`],
        ],
    );
};

/**
 * UNVERIFIED (MT-27): the rod and the reminder of how to fish are in OSRS's talk and 2009scape's, not in Lost City 377's, whose
 * scripts are older than the quest's rework of 10 April 2006; they are taken to have come with it. A page or film of 2006 would
 * settle it.
 */
const talkToGrandpaJack: npcInteractionActionHandler = async ({ player, npc }) => {
    let wantsRod = false;
    const extra = extraChoices(player, npc);
    await dialogue(
        [player, { npc, key: 'jack' }],
        [
            jack => [
                Mood.happy,
                `Hello young ${player.appearance.gender === 0 ? 'man' : 'lady'}! Come to visit old Grandpa Jack? I can tell ye stories for sure. I used to be the best fisherman these parts have seen!`,
            ],
            options => [
                `Tell me a story then.`,
                [
                    player => [Mood.neutral, `Tell me a story then.`],
                    jack => [
                        Mood.happy,
                        `Well, when I were a young man we used to take fishing trips over to Catherby; The fishing over there - now that was something!`,
                    ],
                    jack => [
                        Mood.happy,
                        `Anyway, we decided to do a bit of fishing with our nets, I wasn't having the best of days turning up nothing but old boots and bits of seaweed. Then my net suddenly got really heavy!`,
                    ],
                    jack => [Mood.neutral, `I pulled it up...`],
                    jack => [Mood.happy, `To my amazement I'd caught this little chest thing!`],
                    jack => [
                        Mood.happy,
                        `Even more amazing was when I opened it it contained a diamond the size of a radish! That's the best catch I've ever had!`,
                    ],
                ],
                ...extra.options,
                `Sorry, I don't have time now.`,
                [
                    player => [Mood.neutral, `Sorry, I don't have time now.`],
                    jack => [Mood.sad, `Sigh...`],
                    jack => [Mood.neutral, `Young people - always in such a rush.`],
                ],
                `Can I buy one of your fishing rods?`,
                [player => [Mood.neutral, `Can I buy one of your fishing rods?`], execute(() => (wantsRod = true))],
                `I've forgotten how to fish, can you remind me?`,
                [
                    player => [Mood.neutral, `I've forgotten how to fish, can you remind me?`],
                    jack => [
                        Mood.neutral,
                        `Of course! Let me see now...You'll need a rod and bait. You can fish with a net too, but not in the competition.`,
                    ],
                    player => [Mood.neutral, `Ok... I think I can get those at Catherby.`],
                    jack => [
                        Mood.neutral,
                        `Then simply find yourself a fishing spot, either in the competition near here, or wherever you can - I recommend net fishing in Catherby. Net or Lure the fish in the fishing spot by clicking on it and then be`,
                    ],
                    jack => [Mood.neutral, `patient...`],
                    player => [Mood.neutral, `It's that simple?`],
                    jack => [Mood.neutral, `Yep! Go get em tiger.`],
                ],
            ],
        ],
    );
    if (wantsRod) {
        await sellRod({ player, npc });
    }
    await extra.follow();
};

const sellRod = async ({ player, npc }: Pick<Parameters<npcInteractionActionHandler>[0], 'player' | 'npc'>): Promise<void> => {
    const participants: Parameters<typeof dialogue>[0] = [player, { npc, key: 'jack' }];
    if (player.inventory.has(gameId(ROD))) {
        await dialogue(participants, [
            jack => [Mood.neutral, `But young man, you have your own. I'll not sell you mine when you already have one!`],
        ]);
        return;
    }
    const heard = await dialogue(participants, [
        jack => [
            Mood.neutral,
            `Of course you can young man. Let's see now...I think 5 gold is a fair price for a rod which has won the Fishing contest before eh?`,
        ],
    ]);
    if (!heard) {
        return;
    }
    if (coinsHeld(player) < ROD_PRICE) {
        await dialogue(participants, [
            player => [Mood.neutral, `I don't have enough money for that, I'll go get some and come back.`],
            jack => [Mood.neutral, `Right you are. I'll be here.`],
        ]);
        return;
    }
    let buys = false;
    const answered = await dialogue(participants, [
        options => [
            `Very fair, I'll buy that rod!`,
            [
                player => [Mood.neutral, `Very fair, I'll buy that rod!`],
                jack => [Mood.neutral, `Excellent choice!`],
                execute(() => (buys = true)),
            ],
            `That's too rich for me, I'll go to Catherby.`,
            [
                player => [Mood.neutral, `That's too rich for me, I'll go to Catherby.`],
                jack => [Mood.neutral, `If you're sure.... passing up an opportunity of a lifetime you are.`],
            ],
        ],
    ]);
    if (!answered || !buys || coinsHeld(player) < ROD_PRICE) {
        return;
    }
    // The five coins leave their slot to the rod when they are the last
    if (!player.inventory.hasSpace() && coinsHeld(player) !== ROD_PRICE) {
        await dialogue(participants, [
            player => [Mood.neutral, `Only problem is, I don't have any space to carry one right now. Let me get back to you on that.`],
            jack => [Mood.neutral, `Right you are. I'll be here.`],
        ]);
        return;
    }
    payCoins(player, ROD_PRICE);
    player.giveItem(ROD);
    await dialogue(participants, [
        item => [ROD, 'You hand over the money and receive a fishing rod.'],
        player => [Mood.neutral, `Thanks!`],
        jack => [Mood.neutral, `You're welcome young 'un.`],
    ]);
};

const talkToForester: npcInteractionActionHandler = ({ player }) => {
    player.sendMessage("He doesn't seem interested in talking to you.");
};

/** McGrubor's Wood's gate, never opened: the forester turns people away, and from within it is locked. */
const tryWoodGate: objectInteractionActionHandler = async ({ player, position }) => {
    if (player.position.y > position.y) {
        player.sendMessage('The gate is locked.');
        player.playSound('rs:sound/locked');
        return;
    }
    const npc = activeWorld
        .findNpcsByKey(FORESTER, player.instance.instanceId)
        .find(forester => forester.position.distanceBetween(position) <= 10);
    if (npc) {
        const heard = await dialogue(
            [player, { npc, key: 'forester' }],
            [forester => [Mood.angry, `Hey! You can't come through here! This is private land!`]],
        );
        if (!heard) {
            return;
        }
    }
    await dialogue([player], [text => 'You will need to find another way in.']);
};

export default {
    pluginId: 'rs:hemenster',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:morris',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkToMorris,
        },
        {
            type: 'npc_interaction',
            npcs: 'rs:grandpa_jack',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkToGrandpaJack,
        },
        {
            type: 'npc_interaction',
            npcs: FORESTER,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkToForester,
        },
        { type: 'object_interaction', objectIds: ['rs:object/52', 'rs:object/53'], options: 'open', walkTo: true, handler: tryWoodGate },
    ],
};

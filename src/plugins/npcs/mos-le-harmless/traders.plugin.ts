import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findQuest, findShop } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import * as data from '../../../../data/config/shopkeepers.json';

/**
 * The traders of Mos Le'Harmless: Dodgy Mike, Two Feet Charley, Harpoon Joe, the smith and Mama. The words are the OSRS wiki's
 * (Transcript:Mike rev 15300644, Charley 15300641, Joe 15300642, Smith 15300645, Mama 15300640). A player without a Book o'
 * Piracy hears only pirate slang, once Cabin Fever is on the server to give them one (MF-63); until then they talk to everyone.
 * What the smith says of an anchor comes with The Great Brain Robbery.
 *
 * UNVERIFIED (MT-20): no source gives the faces here, so they are neutral. A recording would settle them.
 */
const QUEST = 'rs:cabin_fever';
const BOOK = 'rs:book_o_piracy';
const face = Mood.neutral;

const SLANG: DialogueTree = [
    player => [face, `Hello!`],
    trader => [face, `Arr? Be ye wantin' te go on account with our gang o' fillibusters?`],
    trader => [face, `The powder monkey be takin' a caulk after gettin' rowdy on bumboo, so there be plenty of room for ye.`],
    player => [face, `Riiiiight...`],
    player => [face, `I'll just be over here if you need me.`],
];

const understands = (player: Player): boolean => findQuest(QUEST) === null || player.inventory.has(gameId(BOOK));

const keepers = data.keepers as Record<string, string>;
const titles = data.titles as Record<string, string | undefined>;

/** A trader's talk, given what opens their shop; `after` runs when it is over. */
const trader =
    (talk: (player: Player, openShop: () => void) => DialogueTree, after?: (player: Player, npc: Npc) => Promise<void>) =>
    async ({ player, npc }: Parameters<npcInteractionActionHandler>[0]): Promise<void> => {
        const participants: Parameters<typeof dialogue>[0] = [player, { npc, key: 'trader' }];
        if (!understands(player)) {
            await dialogue(participants, SLANG);
            return;
        }
        let trades = false;
        const heard = await dialogue(
            participants,
            talk(player, () => {
                trades = true;
            }),
        );
        if (trades) {
            findShop(keepers[npc.key])?.open(player, titles[npc.key]);
        } else if (heard) {
            await after?.(player, npc);
        }
    };

const lad = (player: Player): string => (player.appearance.gender === 0 ? 'lad' : 'lass');

const mama = trader((_player, openShop) => [
    trader => [face, `Hello stranger, you come for a drink?`],
    player => [face, `What sort of drinks do you have?`],
    trader => [face, `We got some cold beers, some warm stews and some 'rum'.`],
    player => [face, `Not, Captain Braindeath's 'rum'?`],
    trader => [face, `Yes! There was some sorta problem at the brewery, but they got it all sorted out now.`],
    trader => [face, `You wanna buy something?`],
    execute(openShop),
]);

const mike = trader((_player, openShop) => {
    const buyOrGo: DialogueTree = [
        options => [
            `I'll take a look.`,
            [player => [face, `I'll take a look.`], execute(openShop)],
            `No thanks.`,
            [player => [face, `No thanks.`], trader => [face, `Then what are you doin' in my shop? Move along.`]],
        ],
    ];
    return [
        trader => [face, `Wanna buy some clothes? Good quality, none of yer rags.`],
        options => [
            `I'll take a look.`,
            [player => [face, `I'll take a look.`], execute(openShop)],
            `No thanks.`,
            [player => [face, `No thanks.`], trader => [face, `Then what are you doin' in my shop? Move along.`]],
            `Why does that shirt have a hole in it?`,
            [
                player => [face, `Why does that shirt have a hole in it?`],
                trader => [face, `It's to put your head through.`],
                player => [face, `In the stomach? Isn't that an odd place for a neck hole?`],
                trader => [face, `Oh! It seems as if I must have slipped while cleaning it and put a bit of a hole in the front.`],
                trader => [face, `Silly me.`],
                player => [face, `What were you cleaning it with, a blood-covered scimitar?`],
                trader => [face, `...`],
                trader => [face, `If I say yes will you buy it?`],
                player => [face, `No.`],
                trader => [face, `Then no, I was not cleaning it with a blood-covered scimitar.`],
                player => [face, `Where do you get these clothes?`],
                trader => [face, `Found em.`],
                player => [
                    face,
                    `You found a bunch of slashed up clothing, some of which has been shoddily cleaned and stitched together?`,
                ],
                trader => [face, `Yes.`],
                trader => [face, `Look, do you want in on this or not?`],
                ...buyOrGo,
            ],
            `Where did that pillar come from?`,
            [
                player => [face, `Where did that pillar come from?`],
                trader => [face, `You wanna buy it?`],
                player => [face, `Is it for sale?`],
                trader => [face, `Would you buy it if it was?`],
                player => [face, `If it was could you sell it to me?`],
                trader => [face, `If I couldn't would you still give me the money?`],
                player => [face, `No.`],
                player => [face, `Where did this pillar come from?`],
                trader => [
                    face,
                    `Dunno. There are a load of islands out this way, and a lot of them have little bits and pieces like this scattered around.`,
                ],
                trader => [face, `The way I see it, there must have been some people out here at one point, then they went away.`],
                player => [face, `Where?`],
                trader => [face, `Search me.`],
                player => [face, `I'd rather not.`],
            ],
        ],
    ];
});

const charley = trader((player, openShop) => [
    trader => [face, `I got fish, you got gold?`],
    options => [
        `Yes.`,
        [player => [face, `Yes.`], execute(openShop)],
        `Yes, but I don't want your fish.`,
        [
            player => [face, `Yes, but I don't want your fish.`],
            trader => [face, `Then what are ye doin' in a fish shop? Looking fer work?`],
            player => [face, `Possibly, do you have any quests?`],
            trader => [face, `I dunno, I haven't gone through the last catch yet. What sort of a fish is it?`],
            player => [face, `A quest isn't a type of fish!`],
            trader => [face, `Then I don't have any, and yer wastin' my time!`],
        ],
        `What happened to your legs?`,
        [
            player => [face, `What happened to your legs?`],
            trader => [face, `Ye wanna know what happened to my legs?`],
            trader => [face, `Yer too much of a lilly-livered, hat wearin' landlubber to know what happened to my legs!`],
            player => [face, `No I'm not! I've seen some freaky stuff! I can take it!`],
            trader => [face, `All right, ${lad(player)}, since yer so insistent, I'll tell ye.`],
            trader => [face, `See, I was clingin' onto a barrel, me ship havin' just had an encounter with this albatross.`],
            trader => [face, `The sea was thrashin' and wild, but not so wild that I didn't see the fins of some sharks closin' in on me.`],
            trader => [
                face,
                `I managed to yank a sliver of wood from the barrel just as one of them grabbed me from below, but I slipped down the things throat by about two feet before I managed te kill it.`,
            ],
            player => [face, `How did you survive?`],
            trader => [
                face,
                `A passin' ship saw the sharks and knew there would be survivors in the water. They sent a longboat and picked me up, but not before the sharks had taken off my legs.`,
            ],
            trader => [
                face,
                `And that ${lad(player)} is why they call me two feet Charley, because they found me jammed two feet down a shark's throat.`,
            ],
            player => [face, `I think I'm gonna be sick...`],
            trader => [face, `I knew ye couldn't handle the truth!`],
        ],
    ],
]);

const joe = trader((_player, openShop) => [
    trader => [face, `Whadda ya want?`],
    options => [
        `Whadda ya got?`,
        [player => [face, `Whadda ya got?`], trader => [face, `We gots grog and we gots food. Here, take a look.`], execute(openShop)],
        `Nothing! Honest!`,
        [player => [face, `Nothing! Honest!`], trader => [face, `Then stop takin' up me floor space!`]],
        `I wanted to know where you got that harpoon hand.`,
        [
            player => [face, `I wanted to know where you got that harpoon hand.`],
            trader => [face, `Yer new in town aintcha?`],
            player => [face, `Newish certainly.`],
            trader => [face, `Well, if ye wants te hear the story, here goes.`],
            trader => [face, `See, I was walkin' along the docks one day, and this fierce storm blew up.`],
            trader => [face, `All of a sudden I turn an there, bearin' down on me is this albatross...`],
            player => [face, `Sorry to interrupt, but I would just like to clear something up.`],
            trader => [face, `What? I was just gettin' to the good bit.`],
            player => [
                face,
                `When I said 'I wanted to know where you got that harpoon hand', I meant where did you get it made, or buy it from?`,
            ],
            trader => [face, `If ye don't wants to hear the story then I ain't gonna tell ye!`],
        ],
    ],
]);

interface Blade {
    item: string;
    price: number;
    /** What the smith says as he hands it over. */
    sold: string;
    /** The player's yes is spoken. */
    spoken: boolean;
}
const HARRY: Blade = {
    item: 'rs:harry_s_cutlass',
    price: 1040,
    sold: `Here ye go. I've got a load of these left over if ye need more.`,
    spoken: true,
};
const JENKINS: Blade = { item: 'rs:lucky_cutlass', price: 2560, sold: `Here ye go. I hope it brings you luck.`, spoken: false };
const MALLARD: Blade = {
    item: 'rs:rapier',
    price: 25600,
    sold: `I hope yer worthy enough to wield this, stranger. I'd hate te think Gentleman Mallard would be disappointed in me fer sellin' it to ye.`,
    spoken: false,
};

const smith: npcInteractionActionHandler = async action => {
    let wanted: Blade | null = null;
    const yesOrNo = (blade: Blade): DialogueTree => [
        options => [
            `Yes.`,
            [
                ...(blade.spoken ? ([player => [face, `Yes.`]] as DialogueTree) : []),
                execute(() => {
                    wanted = blade;
                }),
            ],
            `No.`,
            [player => [face, `No.`], trader => [face, `Well I'll still be here if ye change yer mind.`]],
        ],
    ];
    await trader(
        (player, openShop) => [
            trader => [face, `Yer standin' in me light stranger. Can I sell ye somethin' that'll make ye move?`],
            options => [
                `Probably, let's see what you have.`,
                [player => [face, `Probably, let's see what you have.`], execute(openShop)],
                `I doubt it.`,
                [player => [face, `I doubt it.`], trader => [face, `Then move on stranger.`]],
                `That depends on if you have any cutlasses.`,
                [
                    player => [face, `That depends on if you have any cutlasses.`],
                    trader => [face, `Cutlasses! Think yer a pirate now ${lad(player)}?`],
                    player => [face, `Well, yes.`],
                    trader => [face, `Well, I have some cutlasses.`],
                    trader => [face, `I have Brass Hand Harry's Cutlass. Well, a load of them to be honest.`],
                    trader => [face, `Then there's Unlucky Jenkins' Lucky Cutlass. Lovely blade that.`],
                    trader => [
                        face,
                        `I've also got Gentleman Mallard's Rapier. Not a cutlass I know, but the finest blade ever wielded by a privateer.`,
                    ],
                    trader => [face, `Now, which would ye like to hear about?`],
                    options => [
                        `Brass Hand Harry's Cutlass.`,
                        [
                            player => [face, `Brass Hand Harry's Cutlass.`],
                            trader => [face, `A good choice!`],
                            trader => [face, `Ye may end up meeting Brass Hand Harry if ye hang around long enough.`],
                            trader => [face, `He lost his left arm to a canister round, but that didn't stop him much.`],
                            trader => [face, `Then he lost his right hand at the wrist fightin' the excise men off the coast of Karamja.`],
                            trader => [
                                face,
                                `Not bein' the sort to lie about mopin', he asked me to make him a cutlass with a brass gauntlet fixed to the handle, and rig it up with a load of straps so he could keep fightin'.`,
                            ],
                            trader => [
                                face,
                                `He's a great man is Harry, but he keeps snappin' the straps while he's at sea, so he sells the cutlasses back to me in exchange for a new one.`,
                            ],
                            trader => [
                                face,
                                `It's quite a good blade, but the big, brass gauntlet is what makes it worthwhile. It's big enough to fit over even a real gauntlet, so ye get extra protection to yer sword hand.`,
                            ],
                            trader => [face, `I can sell ye one fer 1040 coins.`],
                            trader => [face, `Interested?`],
                            ...yesOrNo(HARRY),
                        ],
                        `Unlucky Jenkins' Lucky Cutlass.`,
                        [
                            player => [face, `Unlucky Jenkins' Lucky Cutlass.`],
                            trader => [face, `Arr, tis a sad tale to this sword.`],
                            trader => [face, `Jenkins was the lookout on the Jonah, a cursed vessel if there ever was one.`],
                            trader => [
                                face,
                                `One day his ship were attacked by another group of pirates durin' a fierce storm. One of their bowmen took a shot at the Cap'n of the vessel, but it were deflected off his compass and hit Jenkins in the back.`,
                            ],
                            player => [face, `How unlucky!`],
                            trader => [
                                face,
                                `That weren't the worst of it ${lad(player)}. He survived the fight, and the ship's surgeon was trying to get the arrow out when...`,
                            ],
                            trader => [face, `Are ye familiar with the spell bones to bananas?`],
                            player => [face, `Yes, why?`],
                            trader => [
                                face,
                                `Well, due to a blow to the head he took in the fight, the surgeon cast that spell, thinking it was some sort of new healing spell.`,
                            ],
                            trader => [face, `And he did so while touching Jenkins' ribs.`],
                            player => [face, `And that killed him?`],
                            trader => [face, `No ${lad(player)}!`],
                            trader => [
                                face,
                                `See, he survived, his bones turned to bananas, as a huge storm blew up and the crew debated what to do with him.`,
                            ],
                            trader => [
                                face,
                                `But you see, the storm was actually the tail end of a hurricane that had swept the nearby jungle islands, and when it approached the ship it petered out, droppin' all manner of strange things onto the deck and into the`,
                            ],
                            trader => [face, `ocean.`],
                            trader => [
                                face,
                                `The worst part was when the ship was bombarded with ravenous, hunger-crazed monkeys, the majority of which landed on Jenkins as he lay recoverin'.`,
                            ],
                            player => [face, `And that killed him?`],
                            trader => [face, `No ${lad(player)}!`],
                            trader => [face, `See, what happened next, after the monkeys had had their way with him was...`],
                            player => [face, `Look, I don't want to hear any more. Why would I want to buy his cutlass?`],
                            trader => [face, `Well, after the poor man passed on...`],
                            trader => [face, `In a final, terrifying, mashed potato coated tragedy...`],
                            trader => [face, `His shipmates found his cutlass was completely untouched.`],
                            trader => [
                                face,
                                `See, having been exposed to all the bad luck that Jenkins went through, the thing is unlikely to ever see anything that bad again.`,
                            ],
                            trader => [face, `Hence, it must be lucky.`],
                            trader => [face, `Ye can have it fer 2560 coins.`],
                            trader => [face, `Interested?`],
                            ...yesOrNo(JENKINS),
                        ],
                        `Gentleman Mallard's Rapier`,
                        [
                            player => [face, `Gentleman Mallard's Rapier.`],
                            trader => [
                                face,
                                `Well, I'll tell ye the story, but it'll take a great deal of convincin' for me to sell you this rapier.`,
                            ],
                            trader => [
                                face,
                                `See, gentleman Mallard is a legend in these parts. His family had been rich, shipping all sorts of goods up and down the coast.`,
                            ],
                            trader => [
                                face,
                                `Then their rivals got together and had their ships sunk, one after the other, and his business partners were all either bought off or had...accidents.`,
                            ],
                            trader => [
                                face,
                                `With no money and only one ship left, he took to the life of a pirate, but no brigand was he.`,
                            ],
                            trader => [
                                face,
                                `He took only from those men that had brought about his downfall, was fair with his men, and generous with his loot.`,
                            ],
                            trader => [
                                face,
                                `Why, this island would have been wiped out by the shakes if he hadn't turned over his stash to buy medicine.`,
                            ],
                            trader => [
                                face,
                                `One day his ship was attacked by a huge sea creature that swept the decks of men with its tentacles.`,
                            ],
                            trader => [
                                face,
                                `The crew took to the lifeboats, and the last they saw of him the gentleman was stabbin' at the thing as it hauled the ship under the water.`,
                            ],
                            trader => [
                                face,
                                `A week later about ten foot of tentacle washed up on the beach, with his rapier embedded in it to the hilt.`,
                            ],
                            trader => [face, `I took it, cleaned it up, and I've been lookin' after it ever since.`],
                            trader => [face, `I can't let it go for less than 25600 coins, and even then that's a bargain.`],
                            trader => [face, `Ye think ye have what it takes to wield it?`],
                            ...yesOrNo(MALLARD),
                        ],
                    ],
                ],
            ],
        ],
        async (player, npc) => {
            if (!wanted) {
                return;
            }
            const paid = coinsHeld(player) >= wanted.price;
            if (paid) {
                payCoins(player, wanted.price);
                giveOrDrop(player, { itemId: gameId(wanted.item), amount: 1 });
            }
            const answer = paid ? wanted.sold : `Smart ${lad(player)}! Come and see me when ye have the coins fer it.`;
            await dialogue([player, { npc, key: 'trader' }], [trader => [face, answer]]);
        },
    )(action);
};

const talk = (npcs: string, handler: npcInteractionActionHandler) => ({
    type: 'npc_interaction',
    npcs,
    options: 'talk-to',
    walkTo: true,
    priority: -20,
    mayPass: true,
    handler,
});

export default {
    pluginId: 'rs:mos_le_harmless_traders',
    hooks: [talk('rs:mama', mama), talk('rs:mike', mike), talk('rs:charley', charley), talk('rs:joe:3163', joe), talk('rs:smith', smith)],
};

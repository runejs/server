import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, execute, goto } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { crossbowQuestions } from '../shops/crossbow-talk';
import { shopkeeperTalk } from '../shops/shopkeeper-talk-to';

/**
 * The shopkeepers who opened between May and November 2006, spoken to: the OSRS wiki's transcripts, standard dialogue. What
 * the Warriors' Guild's three call out now and then is not built, nor is Nardok's special technique, which Zanik teaches.
 *
 * UNVERIFIED (MF-61): the moods are ours, but for Nardok's (OSRS 3187 t1958 to t2435) and what Hura and Hirko say of crossbows and the bank
 * (3241 t9295 to t9953, 3250 t5910), which are recorded. Recordings of the others would settle them.
 */
/** The wave emote (its seq 863, as in the player's emote tab). */
const WAVE = 863;

// Transcript:Lidio (rev 15284213)
const lidio = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.quiz, `Greetings warrior, how can I fill your stomach today?`],
    player => [Mood.neutral, `With food preferably.`],
    ...shop,
];

// Transcript:Anton (rev 15284232)
const anton = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.quiz, `Ahhh, hello there. How can I help?`],
    player => [Mood.neutral, `Looks like you have a good selection of weapons around here...`],
    keeper => [Mood.neutral, `Indeed so, specially imported from the finest smiths around the lands, take a look at my wares.`],
    ...shop,
];

// Transcript:Lilly (rev 15284197)
const lilly = (shop: DialogueTree, _player: Player, npc: Npc): DialogueTree => [
    keeper => [Mood.quiz, `Uh..... hi... didn't see you there. Can.... I help?`],
    player => [Mood.quiz, `Umm... do you sell potions?`],
    keeper => [Mood.neutral, `Erm... yes. When I'm not drinking them.`],
    options => [
        `I'd like to see what you have for sale.`,
        [player => [Mood.neutral, `I'd like to see what you have for sale.`], keeper => [Mood.neutral, `Of course...`], ...shop],
        `That's a pretty wall hanging.`,
        [
            player => [Mood.neutral, `That's a pretty wall hanging.`],
            keeper => [Mood.neutral, `Do you think so? I made it myself.`],
            player => [Mood.quiz, `Really? Is that why there's all this cloth and dye around?`],
            keeper => [Mood.neutral, `Yes, it's a hobby of mine when I'm.... relaxing.`],
        ],
        `Bye!`,
        [
            player => [Mood.neutral, `Bye!`],
            execute(() => npc.playAnimation(WAVE)),
            keeper => [Mood.neutral, `Have fun and come back soon!`],
        ],
    ],
];

// Transcript:Garden supplier (rev 14326530)
const gardenSupplier = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.happy, `Do you want to buy some garden plants?`],
    (options, tag_buy) => [
        `Yes please!`,
        [player => [Mood.neutral, `Yes please!`], ...shop],
        `What are these plants for?`,
        [
            player => [Mood.quiz, `What are these plants for?`],
            keeper => [Mood.neutral, `For planting in your house's garden, of course!`],
            player => [Mood.quiz, `How do I do that?`],
            keeper => [
                Mood.neutral,
                `The same way you make furniture. You'll find plant hotspots in your garden and you just need to have one of my bagged saplings with you when you build at them.`,
            ],
            player => [Mood.neutral, `Ah, I see.`],
            keeper => [Mood.quiz, `So do you want to look at my stock?`],
            goto('tag_buy'),
        ],
        `No thanks`,
        [player => [Mood.neutral, `No thanks.`]],
    ],
];

// Transcript:Ezekial Lovecraft (rev 14785768)
const lovecraft = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.neutral, `Well hello there; welcome to our little village. Pray, stay awhile.`],
    (options, tag_ask) => [
        `You know, you sound just like the mayor?`,
        [
            player => [Mood.quiz, `You know, you sound just like the mayor?`],
            keeper => [Mood.neutral, `Really? That's the nicest thing anyone has ever said.`],
            keeper => [Mood.neutral, `I admire him a great deal. He works so hard for this town.`],
            player => [Mood.quiz, `You look like him as well?`],
            keeper => [Mood.neutral, `Hmm, I don't think I do.`],
            player => [Mood.neutral, `No really, what with the unhealthy skin tone and bulging eyes. The resemblance is uncanny.`],
            keeper => [Mood.neutral, `Well, I haven't spoken to him in a while. I don't get out much.`],
            player => [Mood.neutral, `I can see why.`],
            keeper => [Mood.quiz, `Maybe the Mayor has finally seen how much I admire him and has grown to admire me?`],
            player => [Mood.quiz, `Anything's possible I suppose. Wait a minute, you mean you've always looked that odd?`],
            keeper => [Mood.neutral, `Hey, I resent that!`],
            player => [Mood.neutral, `I'm sorry, it's just... Nevermind.`],
            goto('tag_ask'),
        ],
        `What do you do here?`,
        [
            player => [Mood.quiz, `What do you do here?`],
            keeper => [Mood.neutral, `I supply the local fishermen with the tools and bait they need to do their job.`],
            player => [Mood.quiz, `Interesting. Have you been doing it long?`],
            keeper => [
                Mood.neutral,
                `Why yes, all of my life. I took over from my father, who inherited the business from his father and so on.`,
            ],
            keeper => [Mood.neutral, `In fact, there have been Lovecraft's selling bait for over ten generations.`],
            player => [Mood.neutral, `Wow, that's some lineage.`],
            keeper => [
                Mood.neutral,
                `Oh yes, we have a long and interesting family history. For one reason or another the Lovecraft's have always been bait sellers or writers.`,
            ],
            player => [Mood.neutral, `Hmm, yes well. I'm sure it's all fascinating, but I...`],
            keeper => [Mood.neutral, `Oh very, very fascinating, for instance my great grandfather Howard...`],
            player => [Mood.neutral, `Yawn. Oh, I'm sorry but I really must be getting on. I think my giraffe needs feeding.`],
            keeper => [Mood.quiz, `Your?`],
            player => [Mood.neutral, `Giraffe. Sorry, but he gets cranky without enough sugar. Bye now!`],
            keeper => [Mood.neutral, `Oh right, goodbye.`],
        ],
        `Can I buy some fishing supplies please?`,
        [player => [Mood.quiz, `Can I buy some fishing supplies please?`], ...shop],
        `You are a bit too strange for me. Bye.`,
        [player => [Mood.neutral, `You are a bit too strange for me. Bye.`], keeper => [Mood.neutral, `Sniff. Yes, everyone says that.`]],
    ],
];

// Transcript:Nardok (rev 15093789)
const nardokNo: DialogueTree = [player => [Mood.neutral, `No thanks.`], keeper => [Mood.neutral, `Yeah, you stay out of trouble.`]];
const nardok = (shop: DialogueTree): DialogueTree => [
    keeper => [Mood.shifty, `Psst... wanna buy some weapons?`],
    options => [
        `What have you got?`,
        [
            player => [Mood.quiz, `What have you got?`],
            keeper => [
                Mood.shifty,
                `Well, first up there's the normal bone club and bone spear. Good, solid frog-bone, and the spear has an iron tip. Can withstand a lot of punishment, if you know what I mean!`,
            ],
            keeper => [
                Mood.neutral,
                `But if you're after something a bit fancier, a bit more sophisticated, there's the bone crossbow and dagger.`,
            ],
            keeper => [
                Mood.neutral,
                `These are specially good for getting your prey unawares, but you're not going to get the best out of them unless you've been taught the special technique.`,
            ],
            keeper => [Mood.quiz, `So, you interested?`],
            options => [
                `I might be.`,
                [player => [Mood.shifty, `I might be.`], ...shop],
                `No thanks.`,
                nardokNo,
                `What is this special technique?`,
                [
                    player => [Mood.quiz, `What is this special technique?`],
                    keeper => [
                        Mood.neutral,
                        `Special aiming technique. If you hit an enemy with it their defence will get weaker so you can hit them again!`,
                    ],
                    keeper => [
                        Mood.happy,
                        `Plus, if you use this technique on an enemy who isn't expecting it, you'll always hit them! Pretty good, eh?`,
                    ],
                    keeper => [
                        Mood.shifty,
                        `'Course, there's only a few people who know it, so unless you can get someone to show you you won't be able to do it.`,
                    ],
                    keeper => [Mood.quiz, `So, are you interested?`],
                    options => [`I might be.`, [player => [Mood.shifty, `I might be.`], ...shop], `No thanks.`, nardokNo],
                ],
            ],
        ],
        `No thanks.`,
        nardokNo,
        `Why are you whispering?`,
        [
            player => [Mood.quiz, `Why are you whispering?`],
            keeper => [Mood.neutral, `Well, y'know, it's not the most reputable profession, is it? Selling weapons?`],
            player => [Mood.quiz, `Why not?`],
            keeper => [
                Mood.shifty,
                `Well, they're used to hurt people, aren't they? That's not considered very, y'know, respectable. Even though the guards use them, and the hunters, they're still considered a bit, y'know, dirty.`,
            ],
            keeper => [Mood.quiz, `Isn't it like that where you come from?`],
            player => [Mood.neutral, `No, on the surface weapon-making is considered a noble profession.`],
            keeper => [Mood.laugh, `I don't know, you surface people are strange!`],
        ],
    ],
];

const findHirko: DialogueTree = [
    player => [Mood.quiz, `Oh my poor bank, how will I store all those?!`],
    keeper => [
        Mood.happy,
        `Find Hirko in Keldagrim, he also sells crossbow parts and I'm sure he has something you can use to store bolts in.`,
    ],
    player => [Mood.happy, `Thanks for the info.`],
];

// Transcript:Hura (rev 14287621)
const hura = (_shop: DialogueTree, player: Player): DialogueTree => [
    keeper => [Mood.neutral, `'Ello ${player.username}.`],
    player => [Mood.quiz, `Hello, what's that you've got there?`],
    keeper => [Mood.neutral, `A crossbow, are you interested?`],
    player => [Mood.neutral, `Maybe, are they any good?`],
    keeper => [Mood.laugh, `Are they any good?! They're dwarven engineering at its best!`],
    ...crossbowQuestions(findHirko),
];

// Transcript:Holoy (rev 14286154)
const holoy = (): DialogueTree => [
    keeper => [Mood.neutral, `Oh, hello.`],
    player => [Mood.quiz, `Hello, what's in those boxes?`],
    keeper => [Mood.neutral, `Crossbows, are you interested?`],
    player => [Mood.neutral, `Maybe, are they any good?`],
    keeper => [Mood.laugh, `Are they any good?! They're dwarven engineering at its best!`],
    ...crossbowQuestions(findHirko),
];

export default {
    pluginId: 'rs:later_shopkeeper_talk',
    hooks: [
        shopkeeperTalk('rs:anton', anton),
        shopkeeperTalk('rs:lidio', lidio),
        shopkeeperTalk('rs:lilly', lilly),
        shopkeeperTalk('rs:garden_supplier', gardenSupplier),
        shopkeeperTalk('rs:hura', hura),
        shopkeeperTalk('rs:holoy', holoy),
        shopkeeperTalk('rs:nardok', nardok),
        shopkeeperTalk('rs:ezekial_lovecraft', lovecraft),
    ],
} as ContentPlugin;

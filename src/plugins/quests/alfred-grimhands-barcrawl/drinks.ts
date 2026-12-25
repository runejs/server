import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { drainStat } from '@plugins/combat/core/effects';
import { dealDamage } from '@plugins/combat/core/hits';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { type BarId, hasSigned, offersBarcrawl, sign, underWay } from './stages';

type MoodName = keyof typeof Mood;

/**
 * One beat of a barcrawl drink, after Lost City 377's labels: a game message, a `p_delay`, `stat_sub(skill, 5, 5)` on
 * each skill named, the card signed, `~damage_self` of a share of the player's hitpoints, an overhead `say`, a line
 * the player says, and the Rising Sun's camera shake and its reset.
 */
export type Step =
    | { mes: string }
    | { delay: number }
    | { drain: SkillName[] }
    | { sign: true }
    | { damage: number }
    | { say: string }
    | { chat: [MoodName, string] }
    | { shake: true }
    | { cameraReset: true };

/** A bar's drink: the ordering, its price, and what drinking it does. */
export interface Drink {
    bar: BarId;
    /** "I'm doing Alfred Grimhand's Barcrawl." in the player's mood at this bar. */
    asking: [MoodName, string];
    /** The barkeeper's lines (and the player's) up to the price. */
    order: [speaker: 'barkeeper' | 'player', mood: MoodName, text: string][];
    price: number;
    /** The player's line when short of the price. */
    shortOf: [MoodName, string];
    drinking: Step[];
}

const ASKING = "I'm doing Alfred Grimhand's Barcrawl.";

/**
 * The ten drinks, each from its barkeeper's script in Lost City 377 (the `*_barcrawl` label); the OSRS transcript has the same
 * lines. On a film of all ten (yrKOp0Jhbs4, 26 September 2007) the player stands still as they drink, the hits are the ordinary red
 * ones, and the Rising Sun sways the screen for eight ticks and lets go of it with the hit, as here.
 * How far apart the messages come is as on two films of Old School's first months, the game of August 2007 (xM03zMoYlAs, 26 May 2013,
 * and hE2dmiDaoK4, 13 June 2013), at every bar and to the tick, and so are the barmaid's words at the Rising Sun. On the second the
 * Heart Stopper hits for 8 (9:54), the Fire Toad Blast (12:03) and the Hand of Death (4:21) for 1 each: a quarter and a twentieth of some
 * 32 to 35 hitpoints.
 */
// UNVERIFIED (CQ-60): which skills each drink lowers and by how much, and that none makes a sound: the films show no skills and have music
// over them. A film with the skills open as one drinks, or with its own sound, would settle it.
export const DRINKS: Record<BarId, Drink> = {
    // area_varrock/bartender.rs2 @bluemoon_barcrawl
    blueMoon: {
        bar: 'blueMoon',
        asking: ['happy', ASKING],
        order: [
            ['barkeeper', 'sad', 'Oh no not another of you guys. These barbarian barcrawls cause too much damage to my bar.'],
            ['barkeeper', 'neutral', "You're going to have to pay 50 gold for the Uncle Humphrey's Gutrot."],
        ],
        price: 50,
        shortOf: ['sad', "I don't have 50 coins."],
        drinking: [
            { mes: "You buy some Uncle Humphrey's Gutrot." },
            { delay: 2 },
            { mes: "You drink the Uncle Humphrey's Gutrot." },
            { delay: 2 },
            { drain: ['attack', 'defence', 'strength', 'smithing'] },
            { mes: 'Your insides feel terrible.' },
            { delay: 2 },
            { sign: true },
            { mes: 'The bartender signs your card.' },
            { delay: 2 },
            { damage: 3 },
            { say: 'Blearrgh!' },
        ],
    },
    // area_gnome/blurberry.rs2 @blurberry_barcrawl, but for its "Danks bery mush...": on film the hit comes and nothing is said after it
    // (hE2dmiDaoK4, 12:03 to 12:08)
    blurberry: {
        bar: 'blurberry',
        asking: ['neutral', ASKING],
        order: [
            [
                'barkeeper',
                'neutral',
                "Ah, you've come to the best stop on your list! I'll give you my famous Fire Toad Blast! It'll cost you 10 coins.",
            ],
        ],
        price: 10,
        shortOf: ['sad', "I don't have 10 coins right now."],
        drinking: [
            { mes: 'You buy a Fire Toad Blast.' },
            { delay: 2 },
            { mes: 'Your mouth and throat burn as you gulp it down.' },
            { delay: 2 },
            { sign: true },
            { mes: 'Blurberry signs your card.' },
            { delay: 2 },
            { damage: 5 },
        ],
    },
    // area_brimhaven/bartender.rs2 @deadman_barcrawl
    deadMansChest: {
        bar: 'deadMansChest',
        asking: ['happy', ASKING],
        order: [['barkeeper', 'happy', "Haha time to be breaking out the old Supergrog. That'll be 15 coins please."]],
        price: 15,
        shortOf: ['sad', "Sorry I don't have 15 coins."],
        drinking: [
            { sign: true },
            { mes: 'The bartender serves you a glass of strange thick dark liquid.' },
            { delay: 2 },
            { mes: 'You wince and drink it.' },
            { delay: 3 },
            { mes: 'You stagger backwards.' },
            { drain: ['attack', 'defence', 'prayer', 'cooking', 'herblore'] },
            { delay: 2 },
            { mes: 'You think you see 2 bartenders signing 2 barcrawl cards.' },
        ],
    },
    // area_yanille/bartender.rs2 @dragoninn_barcrawl
    dragonInn: {
        bar: 'dragonInn',
        asking: ['happy', ASKING],
        order: [['barkeeper', 'happy', "I suppose you'll be wanting some Fire Brandy. That'll cost you 12 coins."]],
        price: 12,
        shortOf: ['sad', "Sorry I don't have 12 coins."],
        drinking: [
            { mes: 'The bartender hands you a small glass and sets light to the contents.' },
            { delay: 2 },
            { mes: 'You blow out the flame and drink it.' },
            { delay: 3 },
            { drain: ['attack', 'defence'] },
            { mes: 'Your vision blurs and you stagger slightly.' },
            { delay: 2 },
            { sign: true },
            { mes: 'You can just about make out the bartender signing your barcrawl card.' },
        ],
    },
    // area_ardougne_east/bartender.rs2 @flyinghorse_barcrawl
    flyingHorse: {
        bar: 'flyingHorse',
        asking: ['happy', ASKING],
        order: [['barkeeper', 'happy', "Fancy a bit of Heart Stopper then do you? It'll only be 8 coins."]],
        price: 8,
        shortOf: ['sad', "Sorry, I don't have 8 coins."],
        drinking: [
            { mes: 'The bartender hands you a shot of Heart Stopper.' },
            { delay: 2 },
            { mes: 'You grimace and drink it.' },
            { delay: 3 },
            { mes: 'You clutch your chest.' },
            { delay: 2 },
            { mes: 'Through your tears you see the bartender...' },
            { mes: 'signing your barcrawl card' },
            { sign: true },
            { damage: 25 },
        ],
    },
    // area_seers/bartender.rs2 @forestersarms_barcrawl
    forestersArms: {
        bar: 'forestersArms',
        asking: ['happy', ASKING],
        order: [
            [
                'barkeeper',
                'neutral',
                "Oh you're a barbarian then. Now which of these barrels contained the Liverbane Ale? That'll be 18 coins please.",
            ],
        ],
        price: 18,
        shortOf: ['sad', "Sorry, I don't have 18 coins."],
        drinking: [
            { mes: 'The bartender gives you a glass of Liverbane Ale.' },
            { delay: 2 },
            { mes: 'You gulp it down.' },
            { delay: 3 },
            { drain: ['attack', 'defence', 'woodcutting', 'fletching', 'firemaking'] },
            { mes: 'The room seems to be swaying.' },
            { delay: 2 },
            { sign: true },
            { mes: 'The bartender scrawls his signature on your card.' },
        ],
    },
    // area_varrock/bartender.rs2 @jollyboar_barcrawl
    jollyBoar: {
        bar: 'jollyBoar',
        asking: ['neutral', ASKING],
        order: [
            [
                'barkeeper',
                'neutral',
                "Ah, there seems to be a fair few doing that one these days. My supply of Olde Suspiciouse is starting to run low, it'll cost you 10 coins.",
            ],
        ],
        price: 10,
        shortOf: ['sad', "I don't have 10 coins right now."],
        drinking: [
            { mes: 'You buy a pint of Olde Suspiciouse.' },
            { delay: 2 },
            { mes: 'You gulp it down.' },
            { delay: 2 },
            { drain: ['attack', 'defence', 'magic', 'crafting', 'mining'] },
            { mes: 'Your head is spinning.' },
            { delay: 2 },
            { sign: true },
            { mes: 'The bartender signs your card.' },
            { delay: 2 },
            { chat: ['confused', 'Thanksh very mush...'] },
        ],
    },
    // area_karamja/zambo.rs2 @karamjaspirits_barcrawl
    karamjaSpirits: {
        bar: 'karamjaSpirits',
        asking: ['neutral', "I'm doing Alfred Grimhand's barcrawl."],
        order: [
            [
                'barkeeper',
                'neutral',
                "Ah, you'll be wanting some Ape Bite Liqueur then. It's got a lovely banana taste, and it'll only cost you 7 coins.",
            ],
        ],
        price: 7,
        shortOf: ['sad', "I don't have 7 coins right now."],
        drinking: [
            { mes: 'You buy some Ape Bite Liqueur.' },
            { delay: 2 },
            { mes: 'You swirl it around and swallow it.' },
            { delay: 2 },
            { mes: 'Zambo signs your card.' },
            { delay: 2 },
            { sign: true },
            { chat: ['confused', 'Mmmmm, dat was luverly...'] },
        ],
    },
    // area_falador/barmaid.rs2 @risingsun_barmaid_barcrawl_dialogue
    risingSun: {
        bar: 'risingSun',
        asking: ['happy', ASKING],
        order: [
            ['barkeeper', 'laugh', "Heehee, this'll be fun!"],
            [
                'barkeeper',
                'shifty',
                "You'll be after our Hand of Death cocktail, then. Lots of expensive parts to the cocktail, though, so it will cost you 70 coins.",
            ],
        ],
        price: 70,
        shortOf: ['sad', "I don't have that much money on me."],
        drinking: [
            { mes: 'You buy a Hand of Death cocktail.' },
            { delay: 2 },
            { drain: ['attack', 'defence', 'ranged', 'fishing'] },
            { mes: 'You drink the cocktail.' },
            { delay: 2 },
            { cameraReset: true },
            { shake: true },
            { mes: 'You stumble around the room.' },
            { delay: 3 },
            { mes: 'The barmaid giggles.' },
            { delay: 3 },
            { sign: true },
            { mes: 'The barmaid signs your card.' },
            { cameraReset: true },
            { damage: 5 },
        ],
    },
    // area_port_sarim/bartender.rs2 @rustyanchor_barcrawl
    rustyAnchor: {
        bar: 'rustyAnchor',
        asking: ['happy', ASKING],
        order: [
            ['barkeeper', 'confused', 'Are you sure? You look a bit skinny for that.'],
            ['player', 'neutral', 'Just give me whatever I need to drink here.'],
            ['barkeeper', 'happy', 'Ok one Black Skull Ale coming up, 8 coins please.'],
        ],
        price: 8,
        shortOf: ['sad', "I don't have 8 coins with me."],
        drinking: [
            { sign: true },
            { mes: 'You buy a Black Skull Ale.' },
            { delay: 2 },
            { mes: 'You drink your Black Skull Ale...' },
            { delay: 2 },
            { mes: 'Your vision blurs.' },
            { delay: 2 },
            { mes: 'The bartender signs your card.' },
            { say: 'Hiccup!' },
        ],
    },
};

/** Lost City 377's `p_delay(n)`: the player held for n + 1 ticks. */
const pDelay = (player: Player, n: number): Promise<void> => player.delayManager.scriptDelay(n);

/** Lost City 377's `~damage_self(calc((stat(hitpoints) * share) / 100))`, of the hitpoints the player has now. */
export const drinkDamage = (hitpoints: number, share: number): number => Math.floor((hitpoints * share) / 100);

const runStep = async (player: Player, drink: Drink, step: Step): Promise<void> => {
    if ('mes' in step) {
        player.sendMessage(step.mes);
    } else if ('delay' in step) {
        await pDelay(player, step.delay);
    } else if ('drain' in step) {
        step.drain.forEach(skill => drainStat(player, skill, 5, 5));
    } else if ('sign' in step) {
        sign(player, drink.bar);
    } else if ('damage' in step) {
        const hitpoints = player.skills.getLevel('hitpoints');
        if (hitpoints > 0) {
            // In the very still the card is signed in, at the Rising Sun and the Flying Horse (hE2dmiDaoK4, 13 June 2013, 4:18.7 and
            // 9:54.4), and three ticks after it at Blurberry's (12:02.5)
            dealDamage(player, { damage: drinkDamage(hitpoints, step.damage), atOnce: true });
        }
    } else if ('say' in step) {
        player.forceChat(step.say);
    } else if ('chat' in step) {
        const [mood, text] = step.chat;
        await dialogue([player], [player => [Mood[mood], text]]);
    } else if ('shake' in step) {
        player.camera.shake('x', 0, 15, 2);
    } else {
        player.camera.reset();
    }
};

/**
 * The barcrawl at one bar: the player asks for the drink, the barkeeper names it and its price, and a player who
 * can pay drinks it, the card signed. Asked of a barkeeper who has signed already, nothing happens.
 */
export const orderBarcrawlDrink = async (player: Player, npc: Npc, bar: BarId): Promise<void> => {
    const drink = DRINKS[bar];
    if (!underWay(player) || hasSigned(player, bar)) {
        return;
    }
    const affords = coinsHeld(player) >= drink.price;
    const [askMood, ask] = drink.asking;
    const [shortMood, short] = drink.shortOf;
    const tree: DialogueTree = [
        player => [Mood[askMood], ask],
        ...drink.order.map(([speaker, mood, text]) =>
            speaker === 'player' ? player => [Mood[mood], text] : barkeeper => [Mood[mood], text],
        ),
        ...(affords ? [] : [player => [Mood[shortMood], short]]),
    ];
    const finished = await dialogue([player, { npc, key: 'barkeeper' }], tree);
    if (!finished || !affords || coinsHeld(player) < drink.price) {
        return;
    }
    player.interfaceState.closeAllSlots();
    payCoins(player, drink.price);
    // It is paid for: a player who leaves the world with the drink half down has the card signed all the same
    const signed = evenIfTheyLeave(player, () => sign(player, bar));
    try {
        for (const step of drink.drinking) {
            await runStep(player, drink, step);
        }
    } catch (error) {
        // A delay's rejection when the player leaves the world mid-drink: what has happened stays, the rest does not
        if (error !== 'Actor destroyed') {
            throw error;
        }
    } finally {
        signed();
    }
};

/** Using the card on a barkeeper, as on the film at Blurberry's: the drink, if this bar has not signed yet. */
// UNVERIFIED (CQ-62): what a barkeeper who has signed says to it. Lost City 377 has the game's usual answer at the Rusty Anchor and at
// Blurberry's barman, and nothing at all at the others, which looks like an omission. A film would settle it.
export const cardOnBarkeeper =
    (bar: BarId): itemOnNpcActionHandler =>
    ({ player, npc }) => {
        if (offersBarcrawl(player, bar)) {
            return orderBarcrawlDrink(player, npc, bar);
        }
        player.sendMessage('Nothing interesting happens.');
    };

/** Blurberry's barman, who serves none of it himself: Lost City 377's gnome_barman.rs2 and the OSRS transcript. */
export const BARMAN_ASKED = "I'm trying to do Alfred Grimhand's barcrawl.";
export const askBarman = async (player: Player, npc: Npc): Promise<void> => {
    await dialogue(
        [player, { npc, key: 'barman' }],
        [
            player => [Mood.happy, BARMAN_ASKED],
            barman => [
                Mood.laugh,
                // "her" on oNc9eBPkzW0 (5 April 2013), 3:45
                `Oh, another silly human come to have ${player.appearance.gender === 0 ? 'his' : 'her'} mind melted? You should take that barcrawl card to Blurberry - he always likes to serve the Fire Toad Blast himself!`,
            ],
            player => [Mood.confused, `Um... thanks?!`],
        ],
    );
};

export const cardOnBarman: itemOnNpcActionHandler = ({ player, npc }) => {
    if (offersBarcrawl(player, 'blurberry')) {
        return askBarman(player, npc);
    }
    player.sendMessage('Nothing interesting happens.');
};

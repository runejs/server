import type { SkillName } from '@engine/world/actor/skills';

/** Something the Wise Old Man wants brought to him. */
export interface Thing {
    /** What he says he wants it for; how many he adds himself. */
    asks: string;
    /** "Where can I get that?" */
    where: string;
    /** The things that are more trouble, which he pays better for. */
    isHard?: true;
    /** He asks nobody for what they could not make themselves. */
    needs?: Partial<Record<SkillName, number>>;
    after?: string;
    /** What he takes as well. */
    orElse?: string;
}

/**
 * The 51 things he may ask for, by Old School's transcript word for word, "hammer the bronze" of the iron ones and all; which of them are hard is both wikis' (Wise Old Man
 * tasks). A player of June 2009 lists twenty of them. Jagex's own news of August 2005 has him with "8 lots of bronze maces".
 *
 * UNVERIFIED (RT-7): the levels, which are those of making the thing itself: nobody says how he reckons what one "lacks the skill to create".
 */
export const THINGS: Record<string, Thing> = {
    'rs:bronze_bar': {
        asks: 'I need some bronze bars.',
        where: 'Mine some copper ore and tin ore. The furnace in Lumbridge can smelt them into bars of bronze.',
    },
    'rs:bronze_dagger': {
        asks: 'I need a few bronze daggers to keep the goblins at bay.',
        where: 'Try smelting some copper and tin ore to make bronze. Then hammer the bronze on an anvil to make daggers.',
    },
    'rs:bronze_mace': {
        asks: "I'd like some maces made of bronze.",
        where: 'Try smelting some copper and tin ore to make bronze. Then hammer the bronze on an anvil to make maces.',
        needs: { smithing: 2 },
    },
    'rs:bronze_arrowtips': {
        asks: 'I need a few bronze arrowheads to complete some arrows I was making.',
        where: 'Try smelting some copper and tin ore to make bronze. Then hammer the bronze on an anvil to make arrowheads.',
        isHard: true,
        needs: { smithing: 5 },
    },
    'rs:bronze_knife': {
        asks: "I'd like some bronze knives to throw at goblins.",
        where: 'Try smelting some copper and tin ore to make bronze. Then hammer the bronze on an anvil to make throwing knives.',
        isHard: true,
        needs: { smithing: 7 },
    },
    'rs:bronze_sword': {
        asks: "My weapons collection isn't all it used to be. Some short swords made of bronze would be much appreciated.",
        where: 'Try smelting some copper and tin ore to make bronze. Then hammer the bronze on an anvil to make short swords.',
        needs: { smithing: 4 },
    },
    'rs:bronze_axe': {
        asks: 'The head fell off my axe when I was chopping wood last week, so I need some more bronze axes.',
        where: 'Try smelting some copper and tin ore to make bronze. Then hammer the bronze on an anvil to make axes.',
    },
    'rs:bronze_warhammer': {
        asks: 'Could you fetch me some big warhammers made of bronze?',
        where: 'Try smelting some copper and tin ore to make bronze. Then hammer the bronze on an anvil to make warhammers.',
        isHard: true,
        needs: { smithing: 9 },
    },
    'rs:bronze_med_helm': {
        asks: "I could do with some medium-sized helmets. I'd like bronze ones.",
        where: 'Try smelting some copper and tin ore to make bronze. Then hammer the bronze on an anvil to make helmets.',
        needs: { smithing: 3 },
    },
    'rs:bronze_wire': {
        asks: 'I need some lengths of bronze wire to repair something.',
        where: 'Try smelting some copper and tin ore to make bronze. Then hammer the bronze on an anvil to make wire.',
        isHard: true,
        needs: { smithing: 4 },
    },
    'rs:iron_bar': {
        asks: 'I need some iron bars.',
        where: 'Mine some iron ore. The furnace in Lumbridge can smelt them into bars of iron.',
        needs: { smithing: 15 },
    },
    'rs:iron_arrowtips': {
        asks: 'I need some iron arrowheads to put on the arrows I was making.',
        where: 'Try smelting some iron. Then hammer the bronze on an anvil to make arrowtips.',
        isHard: true,
        needs: { smithing: 20 },
    },
    'rs:iron_knife': {
        asks: 'I could do with some iron throwing knives to keep the goblins away from my house.',
        where: 'Try smelting some iron. Then hammer the bronze on an anvil to make throwing knives.',
        isHard: true,
        needs: { smithing: 22 },
    },
    'rs:iron_warhammer': {
        asks: "I'd like some chunky iron warhammers.",
        where: 'Try smelting some iron. Then hammer the bronze on an anvil to make warhammers.',
        isHard: true,
        needs: { smithing: 24 },
    },
    'rs:iron_mace': {
        asks: 'Some iron maces would be useful.',
        where: 'Try smelting some iron. Then hammer the bronze on an anvil to make maces.',
        needs: { smithing: 17 },
    },
    'rs:iron_ore': {
        asks: 'A few lumps of iron ore would be nice.',
        where: 'It should be easy enough for you to mine some iron ore.',
        needs: { mining: 15 },
    },
    'rs:cadava_berries': {
        asks: "I've found a use for cadava berries.",
        where: 'Just look around the woods south-west of Varrock.',
    },
    'rs:leather_cowl': {
        asks: "The hail can be very heavy here, so I'd like a few leather cowls.",
        where: "If you get the tanner in Al Kharid to turn some cowhides into leather, you'll be able to make the cowls yourself. Buy needles & thread from the crafting shop in Al Kharid if you need any.",
        isHard: true,
        needs: { crafting: 9 },
    },
    'rs:beer': {
        asks: 'Strange as it may seem, I want a lot of beer!',
        where: "There's a pub not far from here that will sell you plenty of that. Go west to Port Sarim.",
    },
    'rs:bread': {
        asks: "I don't have a decent larder here, so I can't store food very well. Now I'm out of loaves of bread.",
        where: 'Mix some flour and water to make bread dough, then bake it on a cooking range.',
        isHard: true,
    },
    'rs:leather': {
        asks: "I'll be needing a few pieces of soft leather.",
        where: "There's a tanner in Al Kharid who will turn cowhides into leather.",
    },
    'rs:ball_of_wool': {
        asks: "I saw an interesting bed in Karamja called a 'hammock'. It seemed to be made out of string, and I'd like some balls of wool so I can make my own.",
        where: 'You can buy shears from the general store east of here. Shear some sheep, then spin the wool into balls on the spinning wheel in Lumbridge Castle.',
        isHard: true,
    },
    'rs:leather_gloves': {
        asks: "It's a bit nippy in this house, and my hands are cold. I need some leather gloves.",
        where: "If you get the tanner in Al Kharid to turn some cowhides into leather, you'll be able to sew the gloves yourself. Buy a needle & thread from the crafting shop in Al Kharid.",
    },
    'rs:egg': {
        asks: "I'm going to make an omelette, so I'll need some eggs.",
        where: 'Eggs are usually found where chickens are farmed.',
    },
    'rs:silk': {
        asks: "My undergarments are getting a bit worn out. I'll be needing some sheets of silk to patch them.",
        where: "There's a man in Al Kharid who sells it very cheaply. If you ever take any to Ardougne you'll get a good profit.",
    },
    'rs:soft_clay': {
        asks: "I'll need some clay that's been softened so I can craft it.",
        where: 'If you mine some clay, you can use containers of water on it to soften it.',
    },
    'rs:unfired_pot': {
        asks: 'Believe it or not, I need a few unfired clay pots.',
        where: "Mine some clay. Then use a container full of water to soften it. In the Barbarian Village you'll be able to form this into pots. Just don't bake them.",
        isHard: true,
    },
    'rs:swamp_paste': {
        asks: 'My roof is leaking, so I need some swamp paste to fix it.',
        where: 'Swamp tar is found south-east of here. Add it to a pot of flour and cook it on an open fire to make the paste.',
        isHard: true,
    },
    'rs:potato': {
        asks: "I need some potatoes, if you'd be so kind.",
        where: "There's a field of those north of Lumbridge.",
    },
    'rs:headless_arrow': {
        asks: "I want to make some arrows, so I'll need some headless arrows that have the feathers attached.",
        where: 'Use a knife to chop some logs into arrowshafts. Then add a feather to each arrowshaft.',
        isHard: true,
    },
    'rs:bronze_spear': {
        asks: 'I need some bronze spears.',
        where: "If you kill some of those pesky goblins, you're bound to get some bronze spears.",
    },
    'rs:beer_glass': {
        asks: 'My glassware got damaged when I moved here, so I need some new beer glasses.',
        where: "If you get some seaweed and a bucket of sand, you'll be able to mix them at a furnace to make molten glass. Then use a glassblowing pipe to make beer glasses. Most of what you need can be found on Entrana.",
    },
    'rs:bones': {
        asks: 'My plans for today require some sets of bones, the normal-sized sort you get from goblins.',
        where: "You'll find bones easily enough if you fight creatures.",
    },
    'rs:unfired_pie_dish': {
        asks: 'Strange as this may seem, I need some unfired pie dishes.',
        where: "Mine some clay. Then use a container full of water to soften it. In the Barbarian Village you'll be able to form this into pie dishes. Just don't bake them.",
        isHard: true,
        needs: { crafting: 7 },
    },
    'rs:raw_rat_meat': {
        asks: "I hear pet cats are getting popular these days. I'd like some raw rat in case I get one.",
        where: 'You should find some big rats south-east of here in the swamp.',
    },
    'rs:copper_ore': {
        asks: 'I need a few lumps of copper ore.',
        where: 'It should be easy enough for you to mine some copper ore.',
    },
    'rs:pot_of_flour': {
        asks: "I'm out of flour, so I could do with a few pots of that.",
        where: "There's a windmill north of here. You can use it to grind grain into flour. Then use an empty pot to collect the flour.",
        isHard: true,
    },
    'rs:feather': {
        asks: 'I need a handful of feathers to stick in my beard.',
        where: 'The cheapest way to get feathers is to kill chickens.',
    },
    'rs:logs': {
        asks: 'This house is a bit cold, so I could do with some normal logs to burn.',
        where: 'I suggest you take an axe and chop down some standard trees.',
    },
    'rs:cooked_chicken': {
        asks: "I'm running short of food, so I'd like some cooked chickens.",
        where: 'You could try killing some chickens, then cooking their meat.',
    },
    'rs:leather_boots': {
        asks: 'My footwear is getting a bit worn out, so I need a few pairs of leather boots.',
        where: "If you get the tanner in Al Kharid to turn some cowhides into leather, you'll be able to make the boots yourself. Buy needles & thread from the crafting shop in Al Kharid if you need any.",
        isHard: true,
        needs: { crafting: 7 },
    },
    'rs:cowhide': {
        asks: "I'd like a few cowhides.",
        where: "If you slaughter some cows, you'll get cowhides easily enough.",
    },
    'rs:bow_string': {
        asks: "My shortbow's string is getting a bit worn out, so could you fetch me some bow strings?",
        where: 'If you pick some flax, you can use the spinning wheel in Lumbridge Castle to spin it into bowstrings.',
        isHard: true,
        needs: { crafting: 10 },
    },
    'rs:cooked_meat': {
        asks: "I'm a bit hungry. I'd like some cooked meat, not chicken or any sort of bird. And definitely not camel or rabbit either!",
        where: 'Just cook some beef, rat or bear.',
    },
    'rs:bronze_arrow': {
        asks: "I'm short of ammunition, so I could do with some bronze arrows. That way I can shoot at goblins through my window.",
        where: 'You can make them by chopping a log into arrowshafts and adding feathers to them, then smithing a bronze bar into arrowheads to complete the arrows.',
        needs: { smithing: 5 },
    },
    'rs:grain': {
        asks: "I'd like a bit of grain.",
        where: "There's a field full of it north of here.",
    },
    'rs:tin_ore': {
        asks: 'I need a few lumps of tin ore.',
        where: "You shouldn't have any trouble mining tin ore.",
    },
    'rs:anchovies': {
        asks: "I could do with some freshly cooked anchovies for a salad I'm planning.",
        where: 'Use a small fishing net to get anchovies from the sea south of here. Then cook them on a fire or range.',
        needs: { fishing: 15 },
    },
    'rs:shrimps': {
        asks: "I could do with some freshly cooked shrimps for a salad I'm planning.",
        where: 'Use a small fishing net to get shrimps from the sea south of here. Then cook them on a fire or range.',
    },
    'rs:rune_essence': {
        asks: "I'd like to study the rune essence that the wizards have been talking about recently, so I need a few pieces.",
        where: 'Ask the Archmage in the tower south of here to teleport you to the Rune Essence mine. Then you can mine me some pieces.',
        orElse: 'rs:pure_essence',
        after: 'rs:rune_mysteries',
    },
    'rs:molten_glass': {
        asks: 'Some chunks of molten glass would be the ideal patch for my cracked window.',
        where: 'Use a bucket of sand with some soda ash on a furnace.',
    },
};

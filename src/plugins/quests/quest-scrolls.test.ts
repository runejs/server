import { readdirSync } from 'fs';
import { join } from 'path';
import type { Player } from '@engine/world/actor/player/player';
import { type Quest, questScrollPoints, questScrollTitle } from '@engine/world/actor/player/quest';

/**
 * Each quest's scroll as salmoneus.net's screenshots of 2006-07 show it (Wayback copies of December 2006
 * to March 2007; research/captures/galleries/salmoneus_quest_complete_scrolls_2006-07.tsv): the line under
 * "Congratulations!", then the lines under "You are awarded:"; and the size of the picture, at which the client's own
 * drawing of it covers the screenshot's to the pixel (measured 23 December 2026).
 */
const SCROLLS: { [questId: string]: string[] } = {
    // Not among those screenshots: the RuneScape wiki's of 18 November 2007 and Old School's of 15 March 2013, the same; the lines run on so
    'rs:big_chompy_bird_hunting': [
        'You have completed the Chompy Bird Quest!',
        '2 Quest Points, 262 Fletching',
        'XP, 1470 Cooking XP, 735',
        'Ranged XP',
        'Ogre Bow',
        'Ability to make Ogre Arrows',
    ],
    // Not among those looked at: the RuneScape wiki's picture of 20 April 2007
    'rs:clock_tower': ['You have completed the Clock Tower Quest!', '1 Quest Point', '500 coins'],
    'rs:cooks_assistant': ["You have completed the Cook's Assistant Quest!", '1 Quest Point', '300 Cooking XP'],
    // UNVERIFIED (CB-106): Lost City's; a picture kept 5 February 2007 is known, and not at hand
    'rs:death_plateau': [
        'You have completed the Death Plateau Quest!',
        '1 Quest Point',
        '3000 Attack XP',
        'Steel claws',
        'Ability to make claws',
    ],
    'rs:demon_slayer': ['You have completed the Demon Slayer Quest!', '3 Quest Points', 'Silverlight'],
    // The RuneScape wiki's picture of 18 November 2007
    'rs:digsite_quest': ['You have completed Digsite Quest!', '2 Quest Points', '15,300 Mining XP', '2,000 Herblore XP', '2 Gold Bars'],
    'rs:dorics_quest': ["You have completed Doric's Quest!", '1 Quest Point', '1300 Mining XP', '180 coins', "Use of Doric's Anvils"],
    'rs:dragon_slayer': [
        'You have completed the Dragon Slayer Quest!',
        '2 Quest Points',
        'Ability to wear Rune',
        'Platebody',
        '18,650 Strength XP',
        '18,650 Defence XP',
    ],
    // Not among those screenshots: the RuneScape wiki's of 18 November 2007 and Old School's of 15 March 2013, alike
    'rs:biohazard': ['You have completed the Biohazard Quest!', '3 Quest Points', '1250 Thieving XP'],
    // Nor is this: the RuneScape wiki's of 21 November 2007 and Old School's of 15 March 2013, alike
    'rs:underground_pass': [
        `You have completed the\n'Underground Pass Quest'!`,
        '5 Quest Points',
        '3000 Agility XP',
        '3000 Attack XP',
        'Iban Staff',
    ],
    'rs:plague_city': ['You have completed the Plague City Quest!', '1 Quest Point', 'Ardougne teleport spell', '2425 Mining XP'],
    // Not among those screenshots: films of 22 July 2006 (n8RIbXtW5V4) and 26 January 2007 (9EeOugrcGhA)
    'rs:druidic_ritual': ['You have completed the Druidic Ritual Quest!', '4 Quest Points', '250 Herblore XP', 'Access to Herblore skill'],
    // Not among those looked at: the RuneScape wiki's picture of 20 November 2007. UNVERIFIED (CB-115): the apostrophe in 2006
    'rs:eadgars_ruse': ["You have completed Eadgar's Ruse!", '1 Quest Point', '11,000 Herblore XP', 'Trollheim Teleport'],
    // Not among those screenshots: the RuneScape wiki's picture of 1 October 2007
    'rs:elemental_workshop_i': [
        'You have completed the Elemental Workshop I Quest!',
        '1 Quest Point,',
        '5000 Crafting XP,',
        '5000 Smithing XP,',
        'The ability to make',
        'elemental shields.',
    ],
    'rs:ernest_the_chicken': ['You have completed the Ernest The Chicken Quest!', '4 Quest Points', '300 coins'],
    'rs:family_crest': [
        'You have completed the Family Crest Quest!',
        '1 Quest Point',
        'Steel Gauntlets',
        'A skill imbue for the gauntlets',
    ],
    'rs:fight_arena': [
        'You have completed the Fight Arena Quest!',
        '2 Quest Points',
        '1000 coins',
        '12,175 Attack XP',
        '2,175 Thieving XP',
    ],
    // Not among those looked at: OSRS's of 1 March 2013
    'rs:fishing_contest': [
        'You have completed the Fishing Competition Quest!',
        '1 Quest Point',
        '2437 Fishing XP',
        'Access to Tunnel shortcut',
    ],
    'rs:the_golem': ['You have completed the Golem quest!', '1 quest point', '1000 Crafting XP', '1000 Thieving XP'],
    // Kept 30 March 2007
    'rs:tree_gnome_village': [
        'You have completed the Tree Gnome Village Quest!',
        '2 Quest Points',
        '11,450 Attack XP',
        'Gnome Amulet of Protection',
    ],
    // Kept 4 February 2007
    'rs:the_grand_tree': [
        'You have completed the Grand Tree Quest!',
        '5 Quest Points',
        '7900 Agility XP',
        '18,400 Attack XP',
        '2150 Magic XP',
    ],
    // Not among those looked at: Old School's of May and June 2013, by the OSRS wiki's pictures
    'rs:gertrudes_cat': [
        "You have completed the Gertrude's Cat Quest!",
        '1 Quest Point',
        'A kitten!',
        '1525 Cooking XP',
        'A chocolate cake',
        'A bowl of stew.',
        'Raise cats.',
    ],
    'rs:goblin_diplomacy': ['You have completed the Goblin Diplomacy Quest!', '5 Quest Points', '200 Crafting XP', 'A gold bar'],
    // Without the picture's last line, "Access to Tarn's lair", which is younger than our cache (14 March 2007)
    'rs:haunted_mine': ['You have completed the Haunted Mine Quest!', '2 Quest Points', '22,000 Strength XP'],
    // Kept 10 February 2007
    'rs:hazeel_cult': ['You have completed the Hazeel Cult Quest!', '1 Quest Point', '2000 Coins', '1500 Thieving XP'],
    // Not among those screenshots: pictures of 14 December 2008 and 18 March 2013, the same
    'rs:horror_from_the_deep': [
        'You have survived the Horror From The Deep!',
        '2 Quest Points',
        '4662 XP in each of: Ranged,',
        'Magic, Strength',
    ],
    // Kept 5 February 2007, and on its page by 7 November 2006
    'rs:dwarf_cannon': [
        'You have completed the Dwarf Cannon Quest!',
        '1 Quest Point',
        '750 Crafting XP',
        'Permission to purchase and',
        'use the Dwarf Multicannon',
    ],
    'rs:imp_catcher': ['You have completed the Imp Catcher Quest!', '1 Quest Point', '875 Magic XP', 'Amulet of Accuracy'],
    // Kept 5 February 2007
    'rs:jungle_potion': ['You have completed the Jungle Potion Quest!', '1 Quest Point', '775 Herblore XP'],
    'rs:black_knights_fortress': ["You have completed Black Knights' Fortress!", '3 Quest Points', '2500 Coins'],
    'rs:the_knights_sword': ["You have completed the Knight's Sword Quest!", '1 Quest Point', '12,725 Smithing XP'],
    // Not among those screenshots: ycZSArj7FPE (26 June 2013, 8:26)
    'rs:lost_city': ['You have completed the Lost City Of Zanaris Quest!', '3 Quest Points', 'Access to Zanaris'],
    // Kept 28 February 2007
    'rs:monks_friend': ["You have completed the Monk's Friend Quest!", '1 Quest Point', '8 Law Runes', '2000 Woodcutting XP'],
    // Kept 5 February 2007
    // Not among those screenshots: the RuneScape wiki's picture of 9 May 2007, before the quest was remade
    'rs:murder_mystery': ['You have completed the Murder Mystery Quest!', '3 Quest Points', '2000 coins', '1406 Crafting XP'],
    'rs:nature_spirit': [
        'You have completed the Nature Spirit Quest!',
        '2 Quest Points',
        '3000 Crafting XP',
        '2000 Hitpoints XP',
        '2000 Defence XP',
    ],
    // Old School's of 15 March 2013. UNVERIFIED (MF-198): nobody has seen ours
    'rs:observatory_quest': [
        'You have completed the Observatory Quest!',
        '2 Quest Points',
        '2,250 Crafting XP',
        'A payment depending on',
        'which constellation you',
        'observed',
    ],
    'rs:pirates_treasure': ["You have completed the Pirate's Treasure Quest!", '2 Quest Points', "One-Eyed Hector's Treasure", 'Chest'],
    // Not among those screenshots: _YOX1OcqCvI (18 April 2007, 8:41)
    'rs:priest_in_peril': [
        'You have completed the Priest In Peril Quest!',
        '1 Quest Point',
        '1406 Prayer XP',
        'Wolfbane dagger',
        'Route to Canifis',
    ],
    'rs:prince_ali_rescue': ['You have completed the Prince Ali Rescue Quest!', '3 Quest Points', '700 coins'],
    'rs:the_restless_ghost': ['You have completed the Restless Ghost Quest!', '1 Quest Point', '1125 Prayer XP'],
    'rs:romeo_and_juliet': ['You have completed the Romeo & Juliet Quest!', '5 Quest Points'],
    'rs:rune_mysteries': ['You have completed the Rune Mysteries Quest!', '1 Quest Point', 'Runecrafting skill', 'Air talisman'],
    // Kept 8 November 2007
    'rs:scorpion_catcher': ['You have completed the Scorpion Catcher Quest!', '1 Quest Point', '6625 Strength XP'],
    // Not among those looked at: the RuneScape wiki's picture of 20 April 2007
    'rs:sheep_herder': ['You have completed the Sheep Herder Quest!', '4 Quest Points', '3100 coins'],
    'rs:sheep_shearer': ['You have completed the Sheep Shearer Quest!', '1 Quest Point', '150 Crafting XP', '60 coins'],
    'rs:shield_of_arrav': ['You have completed the Shield of Arrav Quest!', '1 Quest Points', '600 coins'],
    // Kept 27 October 2007
    'rs:shades_of_mortton': ["You have completed the Shades of Mort'ton Quest!", '3 Quest Points', '2000 Crafting XP', '2000 Herblore XP'],
    'rs:shadow_of_the_storm': ['You have completed Shadow of the Storm!', '1 quest point', 'Darklight sword', '10,000 Strength XP'],
    // Not among those screenshots: the wikis' pictures of 21 November 2007 and 15 March 2013
    'rs:shilo_village': [
        'You have completed the Shilo Village Quest!',
        '2 Quest Points',
        '3875 Crafting XP',
        'Access to Shilo Village',
        'Access to Gem Rocks',
    ],
    'rs:tai_bwo_wannai_trio': [
        "You have completed the 'Tai Bwo Wannai Trio' Quest!",
        '2 Quest Points',
        '2500 Attack & Strength XP',
        '5000 Fishing XP',
        '5000 Cooking XP',
    ],
    // Kept 11 November 2007, of whoever did it for Armadyl
    'rs:temple_of_ikov': ['Temple of Ikov Quest completed for Armadyl!', '1 Quest Point', '10,500 Ranged XP', '8,000 Fletching XP'],
    // Not among those screenshots: pictures of June 2008 and March 2013, the same. The double "the" is the game's
    'rs:the_fremennik_trials': [
        'You have completed the The Fremennik Trials Quest!',
        '3 Quest Points, 2.8k XP in:',
        'Strength, Defence, Attack,',
        'Hitpoints, Fishing, Thieving,',
        'Agility, Crafting, Fletching,',
        'Woodcutting',
    ],
    // Kept 10 February 2007
    'rs:tribal_totem': ['You have completed the Tribal Totem Quest!', '1 Quest Point', '1775 Thieving XP', 'Swordfish'],
    // Lost City's note: a picture kept 8 November 2005 (salmoneus.net)
    'rs:troll_stronghold': ['You have completed\\nTroll Stronghold!', '1 Quest Point', 'A Law Talisman'],
    'rs:vampire_slayer': ['You have completed the Vampire Slayer Quest!', '3 Quest Points', '4825 Attack XP'],
    'rs:waterfall_quest': [
        'You have completed the Waterfall Quest!',
        '1 Quest Point',
        '13,750 Strength XP',
        '13,750 Attack XP',
        '2 diamonds',
        '2 gold bars',
    ],
    // UNVERIFIED (CQ-114): Lost City's, after a picture of 8 September 2006 that nobody here has seen; so are its size and jingle
    'rs:witchs_house': ["You have completed the Witches' House Quest!", '4 Quest Points', '6,325 Hitpoints XP'],
    // UNVERIFIED (SE-J): OSRS recording 1788 (t5539). Salmoneus kept a picture of the time (complete.gif of SpiritsOfElid, 10 February 2007), which nobody here has seen
    'rs:spirits_of_the_elid': [
        'You have completed Spirits of the Elid!',
        '2 Quest Points',
        '8,000 Prayer XP',
        '1,000 Thieving XP',
        '1,000 Magic XP',
        "Access to Nardah's Shrine",
    ],
    // UNVERIFIED (MT-92): Lost City's; its first line is from a picture kept in December 2004
    'rs:watch_tower': [
        'You have finished the Watchtower Quest.',
        '4 Quest Points',
        '15,250 Magic XP',
        '5,000 Coins',
        'Watchtower Teleport Spell',
    ],
    'rs:witchs_potion': ["You have completed the Witch's Potion Quest!", '1 Quest Point', '325 Magic XP'],
    // The RuneScape wiki's picture of 27 January 2008; Old School's of 17 March 2013 is the same
    'rs:the_tourist_trap': [
        'You have completed the Tourist Trap Quest!',
        '2 Quest Points',
        '4650 XP in each of two skills',
        'Ability to make throwing darts',
        'Access to desert mining camp',
        'mithril and adamantite rocks.',
    ],
};

const PICTURE_SIZES: { [questId: string]: number } = {
    'rs:big_chompy_bird_hunting': 260,
    'rs:biohazard': 260,
    'rs:clock_tower': 260,
    'rs:cooks_assistant': 260,
    'rs:death_plateau': 260,
    'rs:demon_slayer': 260,
    'rs:digsite_quest': 190,
    'rs:dorics_quest': 260,
    'rs:dwarf_cannon': 250,
    'rs:dragon_slayer': 220,
    'rs:druidic_ritual': 200,
    'rs:eadgars_ruse': 260,
    'rs:elemental_workshop_i': 260,
    'rs:ernest_the_chicken': 260,
    'rs:family_crest': 260,
    'rs:fight_arena': 260,
    'rs:fishing_contest': 180,
    'rs:goblin_diplomacy': 260,
    'rs:haunted_mine': 260,
    'rs:hazeel_cult': 260,
    'rs:horror_from_the_deep': 220,
    'rs:imp_catcher': 200,
    'rs:jungle_potion': 200,
    'rs:monks_friend': 260,
    'rs:murder_mystery': 260,
    'rs:the_golem': 260,
    'rs:the_grand_tree': 260,
    'rs:the_tourist_trap': 260,
    'rs:tree_gnome_village': 260,
    'rs:underground_pass': 260,
    'rs:black_knights_fortress': 260,
    'rs:the_knights_sword': 200,
    'rs:lost_city': 260,
    'rs:nature_spirit': 260,
    // A bare model, whose size counts the other way: the smaller the nearer
    'rs:observatory_quest': 2230,
    'rs:pirates_treasure': 260,
    'rs:plague_city': 260,
    'rs:priest_in_peril': 260,
    'rs:prince_ali_rescue': 260,
    'rs:the_restless_ghost': 200,
    'rs:romeo_and_juliet': 200,
    'rs:rune_mysteries': 260,
    'rs:scorpion_catcher': 260,
    'rs:shades_of_mortton': 260,
    'rs:shadow_of_the_storm': 260,
    'rs:sheep_herder': 260,
    'rs:sheep_shearer': 260,
    'rs:shield_of_arrav': 260,
    // UNVERIFIED (SE-J): nobody has seen it
    'rs:shilo_village': 260,
    'rs:spirits_of_the_elid': 260,
    'rs:tai_bwo_wannai_trio': 260,
    'rs:temple_of_ikov': 260,
    'rs:the_fremennik_trials': 260,
    'rs:tribal_totem': 260,
    'rs:troll_stronghold': 260,
    'rs:vampire_slayer': 260,
    // UNVERIFIED (MT-92): Lost City's, of the old quest's relic; the remake's picture has a statue our cache has not
    'rs:watch_tower': 260,
    'rs:waterfall_quest': 260,
    'rs:witchs_house': 180,
    'rs:witchs_potion': 400,
};

/** How many pixels lower than on every other scroll it stands, measured the same way beside the quests' pictures of March 2013. */
const PICTURES_LOWER: { [questId: string]: number } = {
    'rs:horror_from_the_deep': 20,
    'rs:observatory_quest': 20,
    'rs:the_fremennik_trials': 40,
};

/**
 * The jingle each scroll opens with: heard on films of Jagex's restored August 2007 game, 25 February to 23 March 2013 (the series
 * "Old School Runescape Quests" for all of them, Goblin Diplomacy, Ernest and Fight Arena on others too), where one of the three
 * stands out at the scroll's second against the rest of the film (measured 25 December 2026, plans/server/review/quest-sounds.md).
 * Seventeen are on OSRS recordings as well: fourteen the same, and Ernest, Imp Catcher and Doric's Quest others since. The Golem's is on
 * no film: OSRS recordings 3333 (t1260) and 1788 (t4402), the same on both; nor is Haunted Mine's: recording 1768 (t6105).
 */
const JINGLES: { [jingle: string]: string[] } = {
    'rs:quest_complete_1': [
        // UNVERIFIED (MT-90): nobody has heard it
        'rs:big_chompy_bird_hunting',
        // UNVERIFIED (CB-121): nobody has heard it
        'rs:biohazard',
        'rs:black_knights_fortress',
        // UNVERIFIED (MF-193): nobody has heard it
        'rs:clock_tower',
        'rs:cooks_assistant',
        // UNVERIFIED (CB-106): nobody has heard it
        'rs:death_plateau',
        'rs:demon_slayer',
        // UNVERIFIED (MF-200): nobody has heard it
        'rs:digsite_quest',
        'rs:dorics_quest',
        'rs:dragon_slayer',
        'rs:druidic_ritual',
        // UNVERIFIED (CQ-122): nobody has heard it
        'rs:dwarf_cannon',
        // UNVERIFIED (CB-115): nobody has named it
        'rs:eadgars_ruse',
        // UNVERIFIED (MF-197): nobody has heard it
        'rs:elemental_workshop_i',
        'rs:ernest_the_chicken',
        // UNVERIFIED (CQ-105): nobody has heard it
        'rs:family_crest',
        'rs:fight_arena',
        // UNVERIFIED (MF-195): nobody has heard it
        'rs:fishing_contest',
        // UNVERIFIED (GC-39): nobody has heard it
        'rs:gertrudes_cat',
        'rs:haunted_mine',
        // UNVERIFIED (CQ-118): nobody has heard it
        'rs:hazeel_cult',
        // UNVERIFIED (HD-10): nobody has heard it
        'rs:horror_from_the_deep',
        'rs:imp_catcher',
        // UNVERIFIED (CQ-107): nobody has heard it
        'rs:jungle_potion',
        // UNVERIFIED (CQ-115): nobody has heard it
        'rs:monks_friend',
        // UNVERIFIED (MT-89): nobody has heard it
        'rs:murder_mystery',
        // UNVERIFIED (CQ-113): nobody has heard it
        'rs:nature_spirit',
        // UNVERIFIED (MF-198): nobody has heard it
        'rs:observatory_quest',
        // UNVERIFIED (CB-120): nobody has heard it
        'rs:plague_city',
        // UNVERIFIED (CQ-108): nobody has heard it
        'rs:scorpion_catcher',
        // OSRS recording 572, t1434
        'rs:shadow_of_the_storm',
        // UNVERIFIED (MF-194): nobody has heard it
        'rs:sheep_herder',
        // UNVERIFIED (CB-131): nobody has heard it
        'rs:shilo_village',
        // OSRS recording 1788, t5539
        'rs:spirits_of_the_elid',
        // UNVERIFIED (CQ-117): nobody has heard it
        'rs:temple_of_ikov',
        // UNVERIFIED (FT-19): nobody has heard it
        'rs:the_fremennik_trials',
        'rs:the_golem',
        // UNVERIFIED (CQ-119): nobody has heard it
        'rs:the_grand_tree',
        'rs:the_restless_ghost',
        // UNVERIFIED (MF-201 t): nobody has heard it
        'rs:the_tourist_trap',
        // UNVERIFIED (CQ-120): nobody has heard it
        'rs:tree_gnome_village',
        // UNVERIFIED (CQ-116): nobody has heard it
        'rs:tribal_totem',
        // UNVERIFIED (CB-107): nobody has heard it
        'rs:troll_stronghold',
        // UNVERIFIED (CB-127): nobody has heard it
        'rs:underground_pass',
        // UNVERIFIED (MT-92): nobody has heard it
        'rs:watch_tower',
        // UNVERIFIED (CQ-114): nobody has heard it
        'rs:witchs_house',
    ],
    'rs:quest_complete_2': [
        'rs:goblin_diplomacy',
        'rs:lost_city',
        'rs:pirates_treasure',
        'rs:priest_in_peril',
        'rs:prince_ali_rescue',
        // OSRS recording 75, t5054
        'rs:tai_bwo_wannai_trio',
        'rs:the_knights_sword',
    ],
    'rs:quest_complete_3': [
        'rs:romeo_and_juliet',
        'rs:rune_mysteries',
        'rs:shades_of_mortton',
        'rs:sheep_shearer',
        'rs:shield_of_arrav',
        'rs:vampire_slayer',
        // What TSPS wrote down of its own recording
        'rs:waterfall_quest',
        'rs:witchs_potion',
    ],
};

const questPlugins = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
        entry.isDirectory()
            ? entry.name === 'dynamic' || entry.name === 'set-pieces'
                ? []
                : questPlugins(join(dir, entry.name))
            : entry.name.endsWith('.plugin.ts')
              ? [join(dir, entry.name)]
              : [],
    );

describe('the quest scrolls', () => {
    // A miniquest completes without one
    const quests = questPlugins(__dirname)
        .flatMap(file => (require(file).default.quests ?? []) as Quest[])
        .filter(quest => quest.onComplete.questCompleteWidget);

    it('are all checked: a quest without a screenshot here needs one, or a source of its own', () => {
        expect(quests.map(quest => quest.id).sort()).toEqual(Object.keys(SCROLLS).sort());
    });

    it.each(Object.entries(SCROLLS))('%s reads as its screenshot', (questId, lines) => {
        const quest = quests.find(each => each.id === questId)!;
        const { rewardText = [] } = quest.onComplete.questCompleteWidget!;
        // Where the player had a choice: as for one who has made none
        const nobody = { getQuest: () => ({ metadata: {} }) } as unknown as Player;
        const rewards = typeof rewardText === 'function' ? rewardText(nobody) : rewardText;
        expect([questScrollTitle(quest, nobody), questScrollPoints(quest), ...rewards]).toEqual(lines);
    });

    it.each(Object.entries(PICTURE_SIZES))('%s draws its picture at the screenshot’s size, %i', (questId, size) => {
        expect(quests.find(each => each.id === questId)!.onComplete.questCompleteWidget?.modelZoom).toBe(size);
    });

    it('has the telescope of the Observatory Quest look the way it does on its pictures', () => {
        const { questCompleteWidget } = quests.find(({ id }) => id === 'rs:observatory_quest')!.onComplete;
        expect([questCompleteWidget?.modelRotationX, questCompleteWidget?.modelRotationY]).toEqual([1840, 2036]);
    });

    it('have their picture where the screenshot has it', () => {
        const lower = quests.flatMap(({ id, onComplete: { questCompleteWidget } }) =>
            questCompleteWidget?.modelDown ? [[id, questCompleteWidget.modelDown]] : [],
        );
        expect(Object.fromEntries(lower)).toEqual(PICTURES_LOWER);
    });

    it('open with the jingle of their quest', () => {
        const heard = Object.keys(JINGLES).map(jingle => [
            jingle,
            quests
                .filter(quest => quest.onComplete.questCompleteWidget?.jingle === jingle)
                .map(quest => quest.id)
                .sort(),
        ]);
        expect(Object.fromEntries(heard)).toEqual(JINGLES);
        expect(Object.values(JINGLES).flat().sort()).toEqual(Object.keys(SCROLLS).sort());
    });
});

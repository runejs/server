import { readdirSync } from 'fs';
import { join } from 'path';
import { type Quest, questScrollPoints, questScrollTitle } from '@engine/world/actor/player/quest';

/**
 * Every free-to-play quest's scroll as salmoneus.net's screenshots of 2006-07 show it (Wayback copies of December 2006
 * to March 2007; research/captures/galleries/salmoneus_quest_complete_scrolls_2006-07.tsv): the line under
 * "Congratulations!", then the lines under "You are awarded:".
 */
const SCROLLS: { [questId: string]: string[] } = {
    'rs:cooks_assistant': ["You have completed the Cook's Assistant Quest!", '1 Quest Point', '300 Cooking XP'],
    'rs:demon_slayer': ['You have completed the Demon Slayer Quest!', '3 Quest Points', 'Silverlight'],
    'rs:dorics_quest': ["You have completed Doric's Quest!", '1 Quest Point', '1300 Mining XP', '180 coins', "Use of Doric's Anvils"],
    // Not among those screenshots: films of 22 July 2006 (n8RIbXtW5V4) and 26 January 2007 (9EeOugrcGhA)
    'rs:druidic_ritual': ['You have completed the Druidic Ritual Quest!', '4 Quest Points', '250 Herblore XP', 'Access to Herblore skill'],
    'rs:ernest_the_chicken': ['You have completed the Ernest The Chicken Quest!', '4 Quest Points', '300 coins'],
    'rs:goblin_diplomacy': ['You have completed the Goblin Diplomacy Quest!', '5 Quest Points', '200 Crafting XP', 'A gold bar'],
    'rs:imp_catcher': ['You have completed the Imp Catcher Quest!', '1 Quest Point', '875 Magic XP', 'Amulet of Accuracy'],
    'rs:black_knights_fortress': ["You have completed Black Knights' Fortress!", '3 Quest Points', '2500 Coins'],
    'rs:the_knights_sword': ["You have completed the Knight's Sword Quest!", '1 Quest Point', '12,725 Smithing XP'],
    'rs:pirates_treasure': ["You have completed the Pirate's Treasure Quest!", '2 Quest Points', "One-Eyed Hector's Treasure", 'Chest'],
    'rs:prince_ali_rescue': ['You have completed the Prince Ali Rescue Quest!', '3 Quest Points', '700 coins'],
    'rs:the_restless_ghost': ['You have completed the Restless Ghost Quest!', '1 Quest Point', '1125 Prayer XP'],
    'rs:romeo_and_juliet': ['You have completed the Romeo & Juliet Quest!', '5 Quest Points'],
    'rs:rune_mysteries': ['You have completed the Rune Mysteries Quest!', '1 Quest Point', 'Runecrafting skill', 'Air talisman'],
    'rs:sheep_shearer': ['You have completed the Sheep Shearer Quest!', '1 Quest Point', '150 Crafting XP', '60 coins'],
    'rs:shield_of_arrav': ['You have completed the Shield of Arrav Quest!', '1 Quest Points', '600 coins'],
    'rs:vampire_slayer': ['You have completed the Vampire Slayer Quest!', '3 Quest Points', '4825 Attack XP'],
    'rs:witchs_potion': ["You have completed the Witch's Potion Quest!", '1 Quest Point', '325 Magic XP'],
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
    const quests = questPlugins(__dirname).flatMap(file => (require(file).default.quests ?? []) as Quest[]);

    it('are all checked: a quest without a screenshot here needs one, or a source of its own', () => {
        expect(quests.map(quest => quest.id).sort()).toEqual(Object.keys(SCROLLS).sort());
    });

    it.each(Object.entries(SCROLLS))('%s reads as its screenshot', (questId, lines) => {
        const quest = quests.find(each => each.id === questId)!;
        expect([questScrollTitle(quest), questScrollPoints(quest), ...(quest.onComplete.questCompleteWidget.rewardText ?? [])]).toEqual(
            lines,
        );
    });
});

import { widgets } from '@engine/config/config-handler';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { defaultPlayerTabWidgets } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { showAttackStyleTab } from '@plugins/combat/attack-styles.plugin';
import { Subject } from 'rxjs';
import { take } from 'rxjs/operators';
import { Step, hasCombatTab, saveTutorialStep, tutorialStep } from './progress';

/**
 * The tutorial's box in the chat area: a blue title over up to four lines (372), or up to eleven that scroll (421).
 */
const PLAIN = { widget: 372, lines: 4 };
const SCROLLING = { widget: 421, lines: 11 };

/** Where on its tile a hint arrow stands: the client's packet types (Lost City's hint.constant). */
const HINT_SIDE = { centre: 2, west: 3, east: 4, south: 5, north: 6 } as const;

type Hint = { npc: string; nearest?: [number, number] } | { at: [number, number]; side: keyof typeof HINT_SIDE; height: number };

interface Instruction {
    title: string;
    /** Broken where the game broke them; the tutorial's lines were broken by hand. */
    lines: string[];
    hint?: Hint;
    /** The new side tab that flashes until the player opens it. */
    flashes?: keyof typeof TAUGHT_TABS;
}

/** The side tabs as they are taught: the client's place for each, what it shows, and the step it comes with. */
const TAUGHT_TABS = {
    settings: { tab: 11, widget: widgets.settingsTab, from: Step.openSettings },
    inventory: { tab: 3, widget: widgets.inventory.widgetId, from: Step.viewInventory },
    skills: { tab: 1, widget: widgets.skillsTab, from: Step.openSkills },
    quests: { tab: 2, widget: widgets.questTab, from: Step.openJournal },
    music: { tab: 13, widget: widgets.musicPlayerTab, from: Step.openMusic },
    emotes: { tab: 12, widget: widgets.emotesTab, from: Step.openEmotes },
    worn: { tab: 4, widget: widgets.equipment.widgetId, from: Step.openWorn },
    prayer: { tab: 5, widget: widgets.prayerTab, from: Step.openPrayer },
    friends: { tab: 8, widget: widgets.friendsList, from: Step.openFriends },
    ignores: { tab: 9, widget: widgets.ignoreList, from: Step.openIgnore },
    magic: { tab: 6, widget: widgets.standardSpellbookTab, from: Step.openMagic },
    // Shown for the weapon in hand, by the combat's own plugin (attack-styles.plugin.ts)
    combat: { tab: 0, widget: null, from: Step.openCombat },
};

/** The rats of the Combat Instructor's pit. */
export const RAT = 'rs:giant_rat:950';

/** The chickens in Terrova's cage. */
export const CHICKEN = 'rs:chicken:951';
const FINAL_MENU: Instruction = {
    title: 'Open up your final menu.',
    lines: ['', `Open up the Magic menu by clicking on the flashing icon next`, `to the Prayer button you just learned about.`],
};

/** The rocks of the mine under the Quest Guide's house: the grey and the brown. */
const TIN_ROCKS: Hint = { at: [3076, 9504], side: 'centre', height: 100 };
const COPPER_ROCKS: Hint = { at: [3086, 9501], side: 'centre', height: 100 };
const BOTH_PROSPECTED: Omit<Instruction, 'title'> = {
    lines: [
        `Talk to the Mining Instructor to find out about these types of`,
        `ore and how you can mine them. He'll even give you the`,
        `required tools.`,
    ],
    hint: { npc: 'rs:mining_instructor' },
};

/**
 * What each step shows, word for word and line for line from videos of the time (research/TUTORIAL-2006.md): O, uploaded
 * 10 Oct 2006, for all it covers, and A, 9 Apr 2007, from there on. The tutorial was rewritten between 24 Sep and
 * 10 Oct 2006, so Lost City's texts, from before, are not these. The arrows are Lost City 377's, and on film where it
 * shows them.
 */
const INSTRUCTIONS_BY_STEP: Record<number, Instruction> = {
    [Step.start]: {
        title: 'Getting started',
        lines: [
            `To start the tutorial use your left mouse button to click on the`,
            `RuneScape Guide in this room. He is indicated by a flashing`,
            `yellow arrow above his head. If you can't see him, use your`,
            `keyboard's arrow keys to rotate the view.`,
        ],
        hint: { npc: 'rs:runescape_guide' },
    },
    [Step.openSettings]: {
        title: '',
        lines: [
            `Player controls`,
            `Please click on the flashing spanner icon found at the bottom`,
            `right of your screen. This will display your player controls.`,
        ],
        flashes: 'settings',
    },
    [Step.settingsOpened]: {
        title: 'Player controls',
        lines: [
            `On the side panel, you can now see a variety of options from`,
            `changing the brightness of the screen and the volume of`,
            `music, to selecting whether your player should accept help`,
            `from other players. Don't worry about these too much for now,`,
            // UNVERIFIED (NS-68): below the fold on film. These two are 2009scape's end of the same box, of the 2009 game. A
            // video where the player scrolls it would settle it.
            `they will become easier as you explore the game. Talk to the`,
            `RuneScape Guide to continue.`,
        ],
        hint: { npc: 'rs:runescape_guide' },
    },
    [Step.interactWithScenery]: {
        title: 'Interacting with scenery',
        lines: [
            `You can interact with many items of scenery by simply clicking`,
            `on them. Right clicking will also give more options. Feel free to`,
            `try it with the things in this room, then click on the door`,
            `indicated with the yellow arrow to go through to the next`,
            // UNVERIFIED (NS-68): below the fold on film. A video of September 2006, before the rewrite, ends the same
            // sentence so. One of October's where it is scrolled would settle it.
            `instructor.`,
        ],
        hint: { at: [3098, 3107], side: 'west', height: 128 },
    },
    [Step.movingAround]: {
        title: 'Moving around',
        lines: [
            `Follow the path to find the next instructor. Clicking on the`,
            `ground will walk you to that point. Talk to the Survival Expert by`,
            `the pond to continue the tutorial. Remember you can rotate`,
            `the view by pressing the arrow keys.`,
        ],
        hint: { npc: 'rs:survival_expert' },
    },
    [Step.viewInventory]: {
        title: 'Viewing the items that you were given.',
        lines: [
            `Click on the flashing backpack icon to the right hand side of`,
            `the main window to view your inventory. Your inventory is a list`,
            `of everything you have in your backpack.`,
        ],
        flashes: 'inventory',
    },
    [Step.cutTree]: {
        title: 'Cut down a tree',
        lines: [
            `You can click on the backpack icon at any time to view the`,
            `items that you currently have in your inventory. You will see`,
            `that you now have an axe in your inventory. Use this to get`,
            `some logs by clicking on one of the trees in the area.`,
        ],
        hint: { at: [3100, 3095], side: 'west', height: 175 },
    },
    [Step.buildFire]: {
        title: 'Making a fire',
        lines: [
            `Well done! You managed to cut some logs from the tree! Next,`,
            `use the tinderbox in your inventory to light the logs.`,
            `First click on the tinderbox to 'use' it.`,
            `Then click on the logs in your inventory to light them.`,
        ],
    },
    [Step.openSkills]: {
        title: '',
        lines: [
            `You gained some experience.`,
            `Click on the flashing bar graph icon near the inventory button`,
            `to see your skill stats.`,
        ],
        flashes: 'skills',
    },
    [Step.viewSkills]: {
        title: 'Your skill stats.',
        lines: [
            `Here you will see how good your skills are. As you move your`,
            `mouse over any of the icons in this panel, the small yellow`,
            `popup box will show you the exact amount of experience you`,
            `have and how much is needed to get to the next level. Speak to`,
            // UNVERIFIED (NS-68): below the fold on film. Lost City's box, from before the rewrite, ends "Speak to Bryanna to
            // continue"; the rewritten boxes call her the Survival Expert. A video where it is scrolled would settle it.
            `the Survival Expert to continue.`,
        ],
        hint: { npc: 'rs:survival_expert' },
    },
    [Step.catchShrimp]: {
        title: 'Catch some Shrimp.',
        lines: [
            `Click on the sparkling fishing spot, indicated by the flashing`,
            `arrow. Remember, you can check your inventory by clicking the`,
            `backpack icon.`,
        ],
        hint: { npc: 'rs:fishing_spot:952', nearest: [3101, 3092] },
    },
    [Step.cookShrimp]: {
        title: 'Cooking your shrimp.',
        lines: [
            `Now you have caught some shrimp, let's cook it. First light a`,
            `fire: chop down a tree and then use the tinderbox on the logs.`,
            `If you've lost your axe or tinderbox Brynna will give you`,
            `another.`,
        ],
    },
    [Step.cookOnFire]: {
        title: 'Cooking your shrimp.',
        lines: [
            `Now right click on the shrimp and select the use option. Next,`,
            `left click on the fire you just lit. If while doing this you look in`,
            `the top left of the screen, you will see the instruction that`,
            `you're giving your character.`,
        ],
    },
    [Step.burntShrimp]: {
        title: 'Burning your shrimp.',
        lines: [
            `You have just burnt your first shrimp. This is normal. As you`,
            `get more experience in Cooking, you will burn stuff less often.`,
            `Let's try cooking without burning it this time. First catch some`,
            `more shrimp, then use them on a fire.`,
        ],
    },
    [Step.survivalDone]: {
        title: `Well done, you've just cooked your first RuneScape meal.`,
        lines: [
            `If you'd like a recap on anything you've learnt so far, speak to`,
            `the Survival Expert. You can now move on to the next`,
            `instructor. Click on the gate shown and follow the path.`,
            `Remember, you can move the camera with the arrow keys.`,
        ],
        hint: { at: [3089, 3092], side: 'east', height: 100 },
    },
    [Step.findChef]: {
        title: 'Find your next instructor.',
        lines: [
            `Follow the path until you get to the door with the yellow arrow`,
            `above it. Click on the door to open it. Notice the mini-map in`,
            `the top right; this shows a top down view of the area around`,
            `you. This can also be used for navigation.`,
        ],
        hint: { at: [3078, 3084], side: 'east', height: 150 },
    },
    [Step.talkToChef]: {
        title: 'Find your next instructor.',
        lines: [
            `Talk to the chef indicated. He will teach you the more advanced`,
            `aspects of Cooking such as combining ingredients. He will also`,
            `teach you about your music player menu as well.`,
        ],
        hint: { npc: 'rs:master_chef' },
    },
    [Step.makeDough]: {
        title: 'Making dough.',
        lines: [
            `This is the base for many of the meals. To make dough we must`,
            `mix flour and water. First, right click the bucket of water and`,
            `select use, then left click on the pot of flour.`,
        ],
    },
    [Step.cookDough]: {
        title: 'Cooking dough.',
        lines: [
            `Now you have made dough, you can cook it. To cook the dough,`,
            `use it with the range shown by the arrow. If you lose your`,
            `dough, talk to Lev - he will give you more ingredients.`,
        ],
        hint: { at: [3075, 3081], side: 'centre', height: 100 },
    },
    [Step.openMusic]: {
        title: 'Cooking dough',
        lines: [
            `Well done! Your first loaf of bread. As you gain experience in`,
            `Cooking, you will be able to make other things like pies, cakes`,
            `and even kebabs. Now you've got the hang of cooking, let's`,
            `move on. Click on the flashing icon in the bottom right to see`,
            // UNVERIFIED (NS-68): below the fold on film. A video of September 2006, before the rewrite, ends the same
            // sentence so. One of October's where it is scrolled would settle it.
            `the jukebox.`,
        ],
        flashes: 'music',
    },
    [Step.musicOpened]: {
        title: 'The music player.',
        lines: [
            `From this interface you can control the music that is played.`,
            `As you explore the world, more of the tunes will become`,
            `unlocked. Once you've examined this menu use the next door`,
            `to continue. If you need a recap on anything covered here,`,
            // UNVERIFIED (NS-68): below the fold on film. Lost City's box, from before the rewrite, ends the same sentence so.
            // A video where it is scrolled would settle it.
            `talk to Lev.`,
        ],
        hint: { at: [3072, 3090], side: 'east', height: 150 },
    },
    [Step.openEmotes]: {
        title: 'Emotes.',
        lines: [
            '',
            `Now, how about showing some feelings? You will see a flashing`,
            `icon in the shape of a person. Click on that to access your`,
            `emotes.`,
        ],
        flashes: 'emotes',
    },
    [Step.tryEmote]: {
        title: 'Emotes.',
        lines: [
            '',
            `For those situations where words don't quite describe how you`,
            `feel, try an emote. Go ahead, try one out! You might notice`,
            `that some of the emotes are grey and cannot be used now.`,
            // UNVERIFIED (NS-68): below the fold on film; 2009scape's end of the same box, of the 2009 game. A video where it
            // is scrolled would settle it.
            `Don't worry! As you progress further into the game you'll`,
            `gain access to all sorts of things.`,
        ],
    },
    [Step.openRunControls]: {
        title: 'Running.',
        lines: [
            `It's only a short distance to the next guide.`,
            `Why not try running there? Start by opening the player`,
            `settings; that's the flashing icon of a spanner.`,
        ],
        flashes: 'settings',
    },
    [Step.turnOnRun]: {
        title: 'Running.',
        lines: [
            `In this menu you will see many options. At the bottom in the`,
            `middle, is a button with the symbol of a running man. You can`,
            // UNVERIFIED (NS-68): "select run" is the best reading of a smudge on film. A sharper video would settle it.
            `turn this button on or off to select run or walk. Give it a go,`,
            `click on the run button now.`,
        ],
    },
    [Step.runToGuide]: {
        title: 'Run to the next guide.',
        lines: [
            `Now that you have the run button turned on, follow the path`,
            `until you come to the end. You may notice that the number on`,
            `the button goes down. This is your run energy. If your run`,
            `energy reaches zero, you'll stop running. Click on the door to`,
            // UNVERIFIED (NS-68): below the fold on film. A video of September 2006, before the rewrite, and 2009scape end the
            // same sentence so. One where it is scrolled would settle it.
            `pass through it.`,
        ],
        hint: { at: [3086, 3126], side: 'south', height: 150 },
    },
    [Step.findQuestGuide]: {
        title: '',
        lines: [`Talk with the Quest Guide.`, '', `He will tell you all about quests.`],
        hint: { npc: 'rs:quest_guide' },
    },
    [Step.openJournal]: {
        title: '',
        lines: [`Open the Quest Journal.`, '', `Click on the flashing icon next to your inventory.`],
        flashes: 'quests',
    },
    [Step.journalOpened]: {
        title: 'Your Quest Journal.',
        lines: [
            '',
            `This is your Quest Journal, a list of all the quests in the game.`,
            `Talk to the Quest Guide again for an explanation.`,
        ],
        hint: { npc: 'rs:quest_guide' },
    },
    [Step.enterCaves]: {
        title: '',
        lines: [`Moving on.`, `It's time to enter some caves. Click on the ladder to go down to`, `the next area.`],
        hint: { at: [3088, 3119], side: 'centre', height: 0 },
    },
    [Step.findMiningInstructor]: {
        title: 'Mining and Smithing.',
        lines: [
            `Next let's get you a weapon, or more to the point, you can`,
            `make your first weapon yourself. Don't panic, the Mining`,
            `Instructor will help you. Talk to him and he'll tell you all about it.`,
        ],
        hint: { npc: 'rs:mining_instructor' },
    },
    [Step.prospect]: {
        title: 'Prospecting.',
        lines: [
            `To prospect a mineable rock, just right click it and select the`,
            `'prospect rock' option. This will tell you the type of ore you can`,
            `mine from it. Try it now on one of the rocks indicated.`,
        ],
        hint: TIN_ROCKS,
    },
    // UNVERIFIED (NS-68): on film the tin is prospected first and the copper mined first. This box, the "It's tin." that ends
    // the prospecting and the one for the tin mined first are the filmed ones with the ores changed about, as in Lost
    // City's. A video of the other order would settle it.
    [Step.prospectedCopper]: {
        title: `It's copper.`,
        lines: ['', `So now you know there's copper in the brown rocks, try prospecting`, `the grey ones next.`],
        hint: TIN_ROCKS,
    },
    [Step.prospectedTin]: {
        title: `It's tin.`,
        lines: ['', `So now you know there's tin in the grey rocks, try prospecting`, `the brown ones next.`],
        hint: COPPER_ROCKS,
    },
    [Step.prospectedTinLast]: { title: `It's tin.`, ...BOTH_PROSPECTED },
    [Step.prospectedCopperLast]: { title: `It's copper.`, ...BOTH_PROSPECTED },
    [Step.mineRocks]: {
        title: 'Mining.',
        lines: [
            `It's quite simple really. All you need to do is right click on the`,
            `rock and select 'mine'. You can only mine when you have a`,
            `pickaxe. So give it a try: first mine one tin ore.`,
        ],
        hint: TIN_ROCKS,
    },
    [Step.minedCopper]: {
        title: 'Mining.',
        lines: [
            `Now you have some copper ore you just need some tin ore,`,
            `then you'll have all you need to create a bronze bar. As you`,
            `did before right click on the tin rock and select 'mine'.`,
        ],
        hint: TIN_ROCKS,
    },
    [Step.minedTin]: {
        title: 'Mining.',
        lines: [
            `Now you have some tin ore you just need some copper ore,`,
            `then you'll have all you need to create a bronze bar. As you`,
            `did before right click on the copper rock and select 'mine'.`,
        ],
        hint: COPPER_ROCKS,
    },
    [Step.smelt]: {
        title: 'Smelting.',
        lines: [
            `You should now have both some copper and tin ore. So let's`,
            `smelt them to make a bronze bar. To do this, right click on`,
            `either tin or copper ore and select use then left click on the`,
            `furnace. Try it now.`,
        ],
        hint: { at: [3079, 9496], side: 'centre', height: 150 },
    },
    [Step.barMade]: {
        title: `You've made a bronze bar!`,
        lines: ['', `Speak to the Mining Instructor and he'll show you how to make`, `it into a weapon.`],
        hint: { npc: 'rs:mining_instructor' },
    },
    [Step.smithDagger]: {
        title: 'Smithing a dagger.',
        lines: [
            `To smith you'll need a hammer - like the one you were given by`,
            `Dezzick - access to an anvil like the one with the arrow over it`,
            `and enough metal bars to make what you are trying to smith.`,
            `To start the process, use the bar on one of the anvils.`,
        ],
        hint: { at: [3083, 9499], side: 'centre', height: 100 },
    },
    [Step.miningDone]: {
        title: `You've finished in this area.`,
        lines: [
            `So let's move on. Go through the gates shown by the arrow.`,
            `Remember, you may need to move the camera to see your`,
            `surroundings. Speak to the guide for a recap at any time.`,
        ],
        hint: { at: [3094, 9502], side: 'east', height: 125 },
    },
    [Step.findCombatInstructor]: {
        title: 'Combat.',
        lines: [
            '',
            `In this area you will find out about combat with swords and`,
            `bows. Speak to the guide and he will tell you all about it.`,
        ],
        hint: { npc: 'rs:combat_instructor' },
    },
    [Step.openWorn]: {
        title: 'Wielding weapons.',
        lines: [
            '',
            `You now have access to a new interface. Click on the flashing`,
            `icon of a man, the one to the right of your backpack icon.`,
        ],
        flashes: 'worn',
    },
    [Step.wornOpened]: {
        title: 'This is your worn inventory.',
        lines: [
            `From here you can see what items you have equipped. You will`,
            `notice the button 'Show Equipment Stats'. Click on this now to`,
            `display the details of what you have equipped.`,
        ],
    },
    [Step.statsOpened]: {
        title: 'Worn interface',
        lines: [
            `You can see what items you are wearing in the worn inventory`,
            `to the left of the screen, with their combined statistics on the`,
            `right. Let's add something. Left click your dagger to 'wield' it.`,
        ],
    },
    [Step.daggerHeld]: {
        title: `You're now holding your dagger.`,
        lines: [
            `Clothes, armour, weapons and many other items are equipped`,
            `like this. You can unequip items by clicking on the item in the`,
            `worn inventory. You can close this window by clicking on the`,
            `small 'x' in the top right hand corner. Speak to the Combat`,
            // UNVERIFIED (NS-68): below the fold on film; 2009scape's end of the same box, of the 2009 game. A video where it
            // is scrolled would settle it.
            `Instructor.`,
        ],
        hint: { npc: 'rs:combat_instructor' },
    },
    [Step.changeWeapons]: {
        title: 'Unequipping items.',
        lines: [
            `In your worn inventory panel, right click on the dagger and`,
            `select the remove option from the drop down list. After you've`,
            `unequipped the dagger, wield the sword and shield. As you`,
            `pass the mouse over an item you will see its name appear at`,
            // UNVERIFIED (NS-68): below the fold on film; 2009scape's end of the same box. Lost City's, from before the rewrite,
            // is "the top left.". A video where it is scrolled would settle it.
            `the top left of the screen.`,
        ],
    },
    [Step.openCombat]: {
        title: 'Combat interface.',
        lines: ['', `Click on the flashing crossed swords icon to see the combat`, `interface.`],
        flashes: 'combat',
    },
    [Step.combatOpened]: {
        title: 'This is your combat interface.',
        lines: [
            `From this interface you can select the type of attack your`,
            `character will use. Different monsters have different`,
            `weaknesses. If you hover your mouse over the buttons, you`,
            `will see the type of XP you will receive when using each type of`,
            // UNVERIFIED (NS-68): below the fold on film; 2009scape's end of the same box, and Lost City's from before the
            // rewrite but for a word or two. A video where it is scrolled would settle it.
            `attack. Now you have the tools needed for battle why not slay`,
            `some rats. Click on the gates indicated to continue.`,
        ],
        hint: { at: [3111, 9518], side: 'west', height: 125 },
    },
    [Step.inRatPit]: {
        title: 'Attacking.',
        lines: [
            '',
            `To attack the rat, right click it and select the attack option. You`,
            `will then walk over to it and start hitting it.`,
        ],
        hint: { npc: RAT, nearest: [3109, 9519] },
    },
    [Step.fightRat]: {
        title: 'Sit back and watch.',
        lines: [
            `While you are fighting you will see a bar over your head. The`,
            `bar shows how much health you have left. Your opponent will`,
            `have one too. You will continue to attack the rat until it's dead`,
            `or you do something else.`,
        ],
        hint: { npc: RAT, nearest: [3109, 9519] },
    },
    [Step.firstKill]: {
        title: `Well done, you've made your first kill!`,
        lines: ['', `Pass through the gate and talk to the Combat Instructor; he`, `will give you your next task.`],
        hint: { npc: 'rs:combat_instructor' },
    },
    [Step.rangeRats]: {
        title: 'Rat ranging.',
        lines: [
            `Now you have a bow and some arrows. Before you can use`,
            `them you'll need to equip them. Once equipped with the`,
            `ranging gear, try killing another rat. Remember: to attack, right`,
            `click on the monster and select attack.`,
        ],
        hint: { npc: RAT, nearest: [3109, 9519] },
    },
    [Step.combatDone]: {
        title: 'Moving on.',
        lines: [
            `You have completed the tasks here. To move on, click on the`,
            `ladder shown. If you need to go over any of what you learnt`,
            `here, just talk to the Combat Instructor and he'll tell you what`,
            `he can.`,
        ],
        hint: { at: [3111, 9526], side: 'centre', height: 125 },
    },
    [Step.findBank]: {
        title: 'Banking.',
        lines: [
            `Follow the path and you will come to the front of the building.`,
            `This is the 'Bank of RuneScape', where you can store all your`,
            `most valued items. To open your bank box just right click on an`,
            `open booth indicated and select 'use'.`,
        ],
        hint: { at: [3122, 3124], side: 'centre', height: 125 },
    },
    [Step.bankOpened]: {
        title: 'This is your bank box.',
        lines: [
            `You can store stuff here for safekeeping. If you die, anything`,
            `in your bank will be saved. To deposit something, right click it`,
            `and select 'store'. Once you've had a good look, close the`,
            `window and move on through the door indicated.`,
        ],
        hint: { at: [3124, 3124], side: 'east', height: 150 },
    },
    [Step.findAdvisor]: {
        title: 'Financial advice.',
        lines: ['', `The guide here will tell you all about making cash. Just click on`, `him to hear what he's got to say.`],
        hint: { npc: 'rs:financial_advisor' },
    },
    [Step.adviceHeard]: {
        title: '',
        lines: ['', `Continue through the next door.`],
        hint: { at: [3129, 3124], side: 'east', height: 150 },
    },
    [Step.findChapel]: {
        title: 'Prayer.',
        lines: [
            `Follow the path to the chapel and enter it.`,
            `Once inside talk to the monk. He'll tell you all about the Prayer`,
            `skill.`,
        ],
        hint: { npc: 'rs:brother_brace' },
    },
    [Step.openPrayer]: {
        title: 'Your Prayer menu.',
        lines: ['', `Click on the flashing icon to open the Prayer menu.`],
        flashes: 'prayer',
    },
    [Step.prayerOpened]: {
        title: '',
        lines: [`Your Prayer menu.`, '', `Talk with Brother Brace and he'll tell you about prayers.`],
        hint: { npc: 'rs:brother_brace' },
    },
    [Step.openFriends]: {
        title: '',
        lines: [`Friends list.`, `You should now see another new icon. Click on the flashing`, `smiling face to open your friends list.`],
        flashes: 'friends',
    },
    [Step.openIgnore]: {
        title: 'This is your friends list.',
        lines: [
            '',
            `This will be explained by Brother Brace shortly, but first click`,
            `on the other flashing face to the right of your screen.`,
        ],
        flashes: 'ignores',
    },
    [Step.ignoreOpened]: {
        title: 'This is your ignore list.',
        lines: [
            `The two lists - friends and ignore - can be very helpful for`,
            `keeping track of when your friends are online or for blocking`,
            `messages from people you simply don't like. Speak with`,
            `Brother Brace and he will tell you more.`,
        ],
        hint: { npc: 'rs:brother_brace' },
    },
    [Step.chapelDone]: {
        title: '',
        lines: [
            `Your final instructor!`,
            `You're almost finished on tutorial island. Pass through the`,
            `door to find the path leading to your final instructor.`,
        ],
        hint: { at: [3122, 3102], side: 'north', height: 125 },
    },
    [Step.findMagicInstructor]: {
        title: 'Your final instructor!',
        lines: [
            `Just follow the path to the Wizard's house, where you will be`,
            `shown how to cast spells. Just talk with the mage indicated to`,
            `find out more.`,
        ],
        hint: { npc: 'rs:magic_instructor' },
    },
    [Step.openMagic]: { ...FINAL_MENU, flashes: 'magic' },
    // The box stays up until he has spoken of the spells
    [Step.magicOpened]: FINAL_MENU,
    [Step.castSpell]: {
        title: 'Cast Wind Strike at a chicken.',
        lines: [
            `Now you have runes you should see the Wind Strike icon at the`,
            `top left corner of the Magic interface - second in from the`,
            `left. Walk over to the caged chickens, click the Wind Strike icon`,
            `and then select one of the chickens to cast it on. It may take`,
            // UNVERIFIED (NS-68): below the fold on film. Lost City, from before the rewrite, and 2009scape end the same
            // sentence so. A video where it is scrolled would settle it.
            `several tries.`,
        ],
        hint: { npc: CHICKEN, nearest: [3139, 3092] },
    },
    [Step.spellSplashed]: {
        title: 'Cast Wind Strike at a chicken.',
        // UNVERIFIED (NS-68): on film the box scrolls on from here with a sentence that begins "If", which no source has. A
        // video where it is scrolled would settle it.
        lines: [
            `That's it, you cast a spell! Sadly it didn't have any effect this`,
            `time, but the more you practice, the better you'll get. Repeat`,
            `this process until you successfully cast the spell. Click the`,
            `Wind Strike icon again and then select one of the chickens.`,
        ],
        hint: { npc: CHICKEN, nearest: [3139, 3092] },
    },
    [Step.spellLanded]: {
        title: 'You have almost completed the tutorial!',
        lines: [
            '',
            `All you need to do now is move on to the mainland. Just speak`,
            `with Terrova and he'll teleport you to Lumbridge Castle.`,
        ],
        hint: { npc: 'rs:magic_instructor' },
    },
};
INSTRUCTIONS_BY_STEP[Step.designedCharacter] = INSTRUCTIONS_BY_STEP[Step.start];

/** The side tab a player has from the first step on: the rest come as they are taught. */
const FIRST_TABS: number[] = [widgets.logoutTab];

/** The NPC of a kind nearest the player, or nearest a place. */
export const nearestNpc = (player: Player, key: string, to: Position = player.position): Npc | undefined =>
    activeWorld.npcList
        .filter(each => each?.exists && each.key === key && each.instance === player.instance)
        .sort((a, b) => a.position.distanceBetween(to) - b.position.distanceBetween(to))[0];

const showHint = (player: Player, hint?: Hint): void => {
    player.outgoingPackets.hideHintIcon();
    if (!hint) {
        return;
    }
    if ('npc' in hint) {
        const npc = nearestNpc(player, hint.npc, hint.nearest && new Position(...hint.nearest, 0));
        if (npc) {
            player.outgoingPackets.showNpcHintIcon(npc);
        }
        return;
    }
    const [x, y] = hint.at;
    player.outgoingPackets.showHintIcon(HINT_SIDE[hint.side], new Position(x, y, 0), hint.height);
};

/** Puts words in the tutorial's box, under any dialogue. */
export const showInstruction = (player: Player, title: string, lines: string[]): void => {
    const box = lines.length > PLAIN.lines ? SCROLLING : PLAIN;
    player.interfaceState.openChatOverlayWidget(box.widget, () => {
        // The title is the first of the lines in both
        const first = box === PLAIN ? 0 : 1;
        player.outgoingPackets.updateWidgetString(box.widget, first, title);
        for (let line = 0; line < box.lines; line++) {
            player.outgoingPackets.updateWidgetString(box.widget, first + 1 + line, lines[line] ?? '');
        }
    });
};

/**
 * "Tutorial Island Progress", along the bottom of the game screen (371): twenty segments, each lit once the varp passes
 * its number. How many are lit from each step on is measured on the videos' stills (research/TUTORIAL-2006.md).
 */
const PROGRESS_BAR = 371;
const PROGRESS_VARP = 406;
/** Its other half, an arrow over "Please follow the instructions below", which no video shows. */
const PROGRESS_PROMPT = 24;
const SEGMENTS_FROM: [step: number, lit: number][] = [
    [Step.movingAround, 1],
    [Step.catchShrimp, 2],
    [Step.findChef, 3],
    [Step.openMusic, 4],
    [Step.openEmotes, 5],
    [Step.findQuestGuide, 6],
    [Step.findMiningInstructor, 7],
    [Step.smelt, 8],
    [Step.findCombatInstructor, 9],
    [Step.combatOpened, 10],
    [Step.rangeRats, 11],
    [Step.findBank, 13],
    [Step.findAdvisor, 14],
    [Step.findChapel, 15],
    [Step.chapelDone, 16],
    [Step.findMagicInstructor, 17],
    [Step.magicOpened, 19],
];

export const lightSegments = (player: Player, lit: number): void => player.outgoingPackets.updateClientConfig(PROGRESS_VARP, lit + 1);

const showProgress = (player: Player, step: number): void =>
    lightSegments(player, SEGMENTS_FROM.filter(([from]) => step >= from).pop()?.[1] ?? 0);

/** Puts the progress bar up, for a player who logs in to the tutorial. */
export const openProgressBar = (player: Player): void => {
    player.interfaceState.openScreenOverlayWidget(PROGRESS_BAR);
    player.outgoingPackets.toggleWidgetVisibility(PROGRESS_BAR, PROGRESS_PROMPT, true);
};

/** What opening a flashing tab leads to, by the step it flashes at. */
const onTabOpened: Record<number, (player: Player) => void> = {};

export const whenTabOpened = (step: number, then: (player: Player) => void): void => {
    onTabOpened[step] = then;
};

const flashTab = (player: Player, step: number, tab: number): void => {
    const event = new Subject<boolean>();
    player.metadata.tabClickEvent = { tabIndex: tab, event };
    player.outgoingPackets.blinkTabIcon(tab);
    event.pipe(take(1)).subscribe(() => {
        delete player.metadata.tabClickEvent;
        if (tutorialStep(player) === step) {
            onTabOpened[step]?.(player);
        }
    });
};

/** Shows the player's step: its instructions, its hint arrow, and the tab it teaches. */
export const showTutorialStep = (player: Player): void => {
    const step = tutorialStep(player) ?? -1;
    const instruction = INSTRUCTIONS_BY_STEP[step];
    if (!instruction) {
        return;
    }
    showInstruction(player, instruction.title, instruction.lines);
    showProgress(player, step);
    showHint(player, instruction.hint);
    if (instruction.flashes) {
        const { tab, widget } = TAUGHT_TABS[instruction.flashes];
        if (widget === null) {
            showAttackStyleTab(player);
        } else {
            player.setSidebarWidget(tab, widget);
        }
        flashTab(player, step, tab);
    }
};

/** Only the tabs the player has been taught, for one who logs in. */
export const showTutorialTabs = (player: Player): void => {
    const step = tutorialStep(player) ?? 0;
    const taught = Object.values(TAUGHT_TABS).filter(({ from }) => step >= from);
    defaultPlayerTabWidgets().forEach((widget, tab) => {
        if (tab === TAUGHT_TABS.combat.tab && hasCombatTab(player)) {
            showAttackStyleTab(player);
            return;
        }
        const has = widget !== null && (FIRST_TABS.includes(widget) || taught.some(each => each.tab === tab));
        player.setSidebarWidget(tab, has ? widget : null);
    });
};

/** Every tab, for one who is not in the tutorial. */
export const showAllTabs = (player: Player): void => {
    defaultPlayerTabWidgets().forEach((widget, tab) => {
        if (widget !== -1) {
            player.setSidebarWidget(tab, widget);
        }
    });
};

/** Takes the tutorial's boxes, bar and arrow off the screen. */
export const closeTutorial = (player: Player): void => {
    player.outgoingPackets.hideHintIcon();
    player.interfaceState.closeChatOverlayWidget();
    player.interfaceState.closeScreenOverlayWidget(PROGRESS_BAR);
};

/** Moves the player on to a step and shows it. */
export const goToTutorialStep = (player: Player, step: number): void => {
    saveTutorialStep(player, step);
    showTutorialStep(player);
};

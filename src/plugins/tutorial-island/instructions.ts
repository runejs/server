import { widgets } from '@engine/config/config-handler';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { defaultPlayerTabWidgets } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { Subject } from 'rxjs';
import { take } from 'rxjs/operators';
import { Step, saveTutorialStep, tutorialStep } from './progress';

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
};

/**
 * What each step shows, word for word and line for line from videos of the time (research/TUTORIAL-2006.md): O, uploaded
 * 10 Oct 2006, for all it covers, and A, 9 Apr 2007, from the shrimp on. The tutorial was rewritten between 24 Sep and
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
        // UNVERIFIED (NS-68): on no still of the rewritten tutorial; Lost City's, from before it. A video would settle it.
        title: 'Catch some Shrimp.',
        lines: [
            `Click on the fishing spot, indicated by the flashing arrow.`,
            `Remember you can check your inventory by clicking the`,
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
};
INSTRUCTIONS_BY_STEP[Step.designedCharacter] = INSTRUCTIONS_BY_STEP[Step.start];

/** The side tab a player has from the first step on: the rest come as they are taught. */
const FIRST_TABS: number[] = [widgets.logoutTab];

const showHint = (player: Player, hint?: Hint): void => {
    player.outgoingPackets.hideHintIcon();
    if (!hint) {
        return;
    }
    if ('npc' in hint) {
        const to = hint.nearest ? new Position(...hint.nearest, 0) : player.position;
        const [npc] = activeWorld.npcList
            .filter(each => each?.exists && each.key === hint.npc && each.instance === player.instance)
            .sort((a, b) => a.position.distanceBetween(to) - b.position.distanceBetween(to));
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
 * its number. How many are lit from each step on is read off the videos' stills, segment by segment: none in the Guide's
 * house, one from his door to the stats, two from the net.
 */
const PROGRESS_BAR = 371;
const PROGRESS_VARP = 406;
/** Its other half, an arrow over "Please follow the instructions below", which no video shows. */
const PROGRESS_PROMPT = 24;
const SEGMENTS_FROM: [step: number, lit: number][] = [
    [Step.movingAround, 1],
    [Step.catchShrimp, 2],
    // UNVERIFIED (MT-5): the third is lit somewhere between the net (two) and the dough (four), on no still. A video of
    // October 2006 or later from the shrimp to the chef would settle it.
    [Step.burntShrimp, 3],
];

const showProgress = (player: Player, step: number): void => {
    const lit = SEGMENTS_FROM.filter(([from]) => step >= from).pop()?.[1] ?? 0;
    player.outgoingPackets.updateClientConfig(PROGRESS_VARP, lit + 1);
};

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
        player.setSidebarWidget(tab, widget);
        flashTab(player, step, tab);
    }
};

/** Only the tabs the player has been taught, for one who logs in. */
export const showTutorialTabs = (player: Player): void => {
    const step = tutorialStep(player) ?? 0;
    const taught = Object.values(TAUGHT_TABS).filter(({ from }) => step >= from);
    defaultPlayerTabWidgets().forEach((widget, tab) => {
        const has = widget !== null && (FIRST_TABS.includes(widget) || taught.some(each => each.tab === tab));
        player.setSidebarWidget(tab, has ? widget : null);
    });
};

/** Moves the player on to a step and shows it. */
export const goToTutorialStep = (player: Player, step: number): void => {
    saveTutorialStep(player, step);
    showTutorialStep(player);
};

import { widgets } from '@engine/config/config-handler';
import { wrapText } from '@engine/util/strings';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { defaultPlayerTabWidgets } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { Subject } from 'rxjs';
import { take } from 'rxjs/operators';
import { Step, saveTutorialStep, tutorialStep } from './progress';

/** The tutorial's box in the chat area: a blue title and four lines (tutorial_text in Lost City, 372 in the 435 cache). */
const INSTRUCTIONS = 372;
const LINES = 4;
/** Lost City's split_init for it, checked there against a video of 24 Sep 2006: 450 pixels of q8_full. */
const LINE_WIDTH = 450;
const LINE_FONT = 'q8_full';

/** Where on its tile a hint arrow stands: the client's packet types (Lost City's hint.constant). */
const HINT_SIDE = { centre: 2, west: 3, east: 4, south: 5, north: 6 } as const;

type Hint = { npc: string; nearest?: [number, number] } | { at: [number, number]; side: keyof typeof HINT_SIDE; height: number };

interface Instruction {
    title: string;
    text: string;
    hint?: Hint;
    /** The new side tab that flashes until the player opens it. */
    flashes?: keyof typeof TAUGHT_TABS;
}

/** The side tabs as they are taught: the client's place for each, what it shows, and the step it comes with. */
const TAUGHT_TABS = {
    inventory: { tab: 3, widget: widgets.inventory.widgetId, from: Step.viewInventory },
    skills: { tab: 1, widget: widgets.skillsTab, from: Step.openSkills },
};

/** What each step shows (Lost City 377's tut_chatbox_steps.rs2); a line break is Jagex's own, the rest wraps. */
const INSTRUCTIONS_BY_STEP: Record<number, Instruction> = {
    [Step.start]: {
        title: 'Getting started',
        text: `To start the tutorial use your left mouse-button to click\non the 'RuneScape Guide' in this room. He is indicated\nby a flashing yellow arrow above his head. If you can't\nsee him, use your keyboard's arrow keys to rotate the view.`,
        hint: { npc: 'rs:runescape_guide' },
    },
    [Step.interactWithScenery]: {
        title: 'Interacting with scenery',
        text: `You can interact with many items of scenery by simply clicking\non them. Right clicking will also give more options. Try it with the things in this room, then click on the door indicated with the yellow arrow to go through to the next instructor.`,
        hint: { at: [3098, 3107], side: 'west', height: 128 },
    },
    [Step.movingAround]: {
        title: 'Moving around',
        text: `Follow the path to find the next instructor. Clicking on the\nground will walk you to that point. Talk to the survival expert by\nthe pond to continue the tutorial. Remember you can rotate\nthe view by pressing the arrow keys.`,
        hint: { npc: 'rs:survival_expert' },
    },
    [Step.viewInventory]: {
        title: 'Viewing the items that you were given.',
        text: `Click on the flashing backpack icon to the right side of the main window to view your inventory. Your inventory is a list of everything you have in your backpack.`,
        flashes: 'inventory',
    },
    [Step.cutTree]: {
        title: 'Cut down a tree',
        text: `You can click on the backpack icon at any time to view\nthe items you currently have in your inventory. You will see that you now have an axe in your inventory. Use this to get some logs by clicking on the indicated tree.`,
        hint: { at: [3100, 3095], side: 'west', height: 175 },
    },
    [Step.buildFire]: {
        title: 'Building a fire',
        text: `Well done - you managed to cut some logs from the tree! Next, use the tinderbox in your inventory to light the logs.\na) First click on the tinderbox to use it.\nb) Then click on the logs in your inventory to light them.`,
    },
    [Step.openSkills]: {
        title: '',
        text: `You gained some experience.\nClick on the flashing bar graph icon near the inventory button\nto see your skill abilities.`,
        flashes: 'skills',
    },
    [Step.viewSkills]: {
        title: 'These are your stats.',
        text: `Here you will see how good your skills are. As you move your\nmouse over any of the icons in this panel, you can see the exact amount of experience you have and how much is needed to get to the next level. Speak to Bryanna to continue.`,
        hint: { npc: 'rs:survival_expert' },
    },
    [Step.catchShrimp]: {
        title: 'Catch some Shrimp.',
        text: `Click on the fishing spot, indicated by the flashing arrow.\nRemember you can check your inventory by clicking the\nbackpack icon.`,
        hint: { npc: 'rs:fishing_spot:952', nearest: [3101, 3092] },
    },
    [Step.cookShrimp]: {
        title: 'Cooking your shrimp.',
        text: `Now you have caught some shrimp let's cook it. First light a\nfire: Chop down a tree and then use the tinderbox on the logs.\nIf you've lost your axe or tinderbox Brynna will give you\nanother.`,
    },
    [Step.burntShrimp]: {
        title: 'Burning your shrimp.',
        text: `You have just burnt your first shrimp. This is normal. As you\nget more experience in cooking you will burn stuff less. Let's\ntry cooking, without burning it this time. First catch some\nshrimp, then use them on a fire.`,
    },
    [Step.survivalDone]: {
        title: `Well done, you've just cooked your first RuneScape meal.`,
        text: `If you'd like a recap on anything you've learned so far speak\nto Brynna. You can now move onto the next instructor. Follow the path and click on the gate shown. Remember you can move\nthe camera with the arrow keys.`,
        hint: { at: [3089, 3092], side: 'east', height: 100 },
    },
    [Step.findChef]: {
        title: 'Find your next instructor.',
        text: `Follow the path until you get to the door with the yellow arrow\nabove it. Click on the door to open it. Notice the mini-map in\nthe top right, this shows a top down view of the area around\nyou. This can also be used for navigation.`,
        hint: { at: [3078, 3084], side: 'east', height: 150 },
    },
};
INSTRUCTIONS_BY_STEP[Step.designedCharacter] = INSTRUCTIONS_BY_STEP[Step.start];

/** The side tabs a player has from the first step on: the rest come as they are taught. */
const FIRST_TABS: number[] = [widgets.logoutTab, widgets.settingsTab];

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
export const showInstruction = (player: Player, title: string, text: string): void => {
    const lines = wrapText(text, LINE_WIDTH, LINE_FONT);
    if (lines.length > LINES) {
        throw new Error(`The tutorial's "${title}" runs to ${lines.length} lines; the box holds ${LINES}.`);
    }
    player.interfaceState.openChatOverlayWidget(INSTRUCTIONS, () => {
        player.outgoingPackets.updateWidgetString(INSTRUCTIONS, 0, title);
        for (let line = 0; line < LINES; line++) {
            player.outgoingPackets.updateWidgetString(INSTRUCTIONS, line + 1, lines[line] ?? '');
        }
    });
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
    showInstruction(player, instruction.title, instruction.text);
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

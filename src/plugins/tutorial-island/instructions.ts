import { widgets } from '@engine/config/config-handler';
import { wrapText } from '@engine/util/strings';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { defaultPlayerTabWidgets } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { Step, saveTutorialStep, tutorialStep } from './progress';

/** The tutorial's box in the chat area: a blue title and four lines (tutorial_text in Lost City, 372 in the 435 cache). */
const INSTRUCTIONS = 372;
const LINES = 4;
/** Lost City's split_init for it, checked there against a video of 24 Sep 2006: 450 pixels of q8_full. */
const LINE_WIDTH = 450;
const LINE_FONT = 'q8_full';

/** Where on its tile a hint arrow stands: the client's packet types (Lost City's hint.constant). */
const HINT_SIDE = { centre: 2, west: 3, east: 4, south: 5, north: 6 } as const;

type Hint = { npc: string } | { at: [number, number]; side: keyof typeof HINT_SIDE; height: number };

interface Instruction {
    title: string;
    text: string;
    hint?: Hint;
}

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
        const npc = activeWorld.npcList.find(each => each?.exists && each.key === hint.npc && each.instance === player.instance);
        if (npc) {
            player.outgoingPackets.showNpcHintIcon(npc);
        }
        return;
    }
    const [x, y] = hint.at;
    player.outgoingPackets.showHintIcon(HINT_SIDE[hint.side], new Position(x, y, 0), hint.height);
};

/** Shows the player's step: its tabs, its instructions under any dialogue, and its hint arrow. */
export const showTutorialStep = (player: Player): void => {
    const instruction = INSTRUCTIONS_BY_STEP[tutorialStep(player) ?? -1];
    if (!instruction) {
        return;
    }
    const lines = wrapText(instruction.text, LINE_WIDTH, LINE_FONT);
    if (lines.length > LINES) {
        throw new Error(`The tutorial's "${instruction.title}" runs to ${lines.length} lines; the box holds ${LINES}.`);
    }
    player.interfaceState.openChatOverlayWidget(INSTRUCTIONS, () => {
        player.outgoingPackets.updateWidgetString(INSTRUCTIONS, 0, instruction.title);
        for (let line = 0; line < LINES; line++) {
            player.outgoingPackets.updateWidgetString(INSTRUCTIONS, line + 1, lines[line] ?? '');
        }
    });
    showHint(player, instruction.hint);
};

/** Only the tabs the player has been taught. */
export const showTutorialTabs = (player: Player): void => {
    defaultPlayerTabWidgets().forEach((widgetId, tab) =>
        player.setSidebarWidget(tab, widgetId !== null && FIRST_TABS.includes(widgetId) ? widgetId : null),
    );
};

/** Moves the player on to a step and shows it. */
export const goToTutorialStep = (player: Player, step: number): void => {
    saveTutorialStep(player, step);
    showTutorialStep(player);
};

import { findItem, findNpc, npcDefinition } from '@engine/config/config-handler';
import { wrapDialogueText } from '@engine/util/dialogue-lines';
import { Actor } from '@engine/world/actor/actor';
import type { MindingReach, Npc } from '@engine/world/actor/npc';
import { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { logger } from '@runejs/common';
import type { ParentWidget } from '@runejs/filestore';
import { filestore } from '@server/game/game-server';
import _ from 'lodash';
import { take } from 'rxjs/operators';

export enum Emote {
    POMPOUS = 'POMPOUS',
    UNKOWN_CREATURE = 'UNKOWN_CREATURE',
    VERY_SAD = 'VERY_SAD',
    HAPPY = 'HAPPY',
    SHOCKED = 'SHOCKED',
    WONDERING = 'WONDERING',
    GOBLIN = 'GOBLIN',
    TREE = 'TREE',
    GENERIC = 'GENERIC',
    SKEPTICAL = 'SKEPTICAL',
    WORRIED = 'WORRIED',
    DROWZY = 'DROWZY',
    LAUGH = 'LAUGH',
    SAD = 'SAD',
    ANGRY = 'ANGRY',
    EASTER_BUNNY = 'EASTER_BUNNY',

    BLANK_STARE = 'BLANK_STARE',
    SINGLE_WORD = 'SINGLE_WORD',
    EVIL_STARE = 'EVIL_STARE',
    LAUGH_EVIL = 'LAUGH_EVIL',
    /** Eyes shut: Jagex's chat_human_sleep. */
    ASLEEP = 'ASLEEP',
    /** The glow in a talking door, the only thing about it that moves: the Stronghold of Security's (OSRS, recorded). */
    TALKING_DOOR = 'TALKING_DOOR',
    /** A bird's, bobbing (Lost City's `parrot`, by which the parrots of its Agility Arena and of Eadgar's Ruse speak). */
    PARROT = 'PARROT',
    /** A head shown still: for a speaker whose head animation in 2006 no source gives. */
    NONE = 'NONE',
}

// A big thanks to Dust R I P for all these emotes!
enum EmoteAnimation {
    POMPOUS_1LINE = 554,
    POMPOUS_2LINE = 555,
    POMPOUS_3LINE = 556,
    POMPOUS_4LINE = 557,
    UNKOWN_CREATURE_1LINE = 558,
    UNKOWN_CREATURE_2LINE = 559,
    UNKOWN_CREATURE_3LINE = 560,
    UNKOWN_CREATURE_4LINE = 561,
    VERY_SAD_1LINE = 562,
    VERY_SAD_2LINE = 563,
    VERY_SAD_3LINE = 564,
    VERY_SAD_4LINE = 565,
    SINGLE_WORD = 566,
    HAPPY_1LINE = 567,
    HAPPY_2LINE = 568,
    HAPPY_3LINE = 569,
    HAPPY_4LINE = 570,
    SHOCKED_1LINE = 571,
    SHOCKED_2LINE = 572,
    SHOCKED_3LINE = 573,
    SHOCKED_4LINE = 574,
    WONDERING_1LINE = 575,
    WONDERING_2LINE = 576,
    WONDERING_3LINE = 577,
    WONDERING_4LINE = 578,
    BLANK_STARE = 579,
    GOBLIN_1LINE = 580,
    GOBLIN_2LINE = 581,
    GOBLIN_3LINE = 582,
    GOBLIN_4LINE = 583,
    TREE_1LINE = 584,
    TREE_2LINE = 585,
    TREE_3LINE = 586,
    TREE_4LINE = 587,
    GENERIC_1LINE = 588,
    GENERIC_2LINE = 589,
    GENERIC_3LINE = 590,
    GENERIC_4LINE = 591,
    SKEPTICAL_1LINE = 592,
    SKEPTICAL_2LINE = 593,
    SKEPTICAL_3LINE = 594,
    SKEPTICAL_4LINE = 595,
    WORRIED_1LINE = 596,
    WORRIED_2LINE = 597,
    WORRIED_3LINE = 598,
    WORRIED_4LINE = 599,
    DROWZY_1LINE = 600,
    DROWZY_2LINE = 601,
    DROWZY_3LINE = 602,
    DROWZY_4LINE = 603,
    EVIL_STARE = 604,
    LAUGH_1LINE = 605,
    LAUGH_2LINE = 606,
    LAUGH_3LINE = 607,
    LAUGH_4LINE = 608,
    LAUGH_EVIL = 609,
    ASLEEP = 3321,
    TALKING_DOOR = 4281,
    PARROT = 1126,
    NONE = -1,
    SAD_1LINE = 610,
    SAD_2LINE = 611,
    SAD_3LINE = 612,
    SAD_4LINE = 613,
    ANGRY_1LINE = 614,
    ANGRY_2LINE = 615,
    ANGRY_3LINE = 616,
    ANGRY_4LINE = 617,
    EASTER_BUNNY_1LINE = 1824,
    EASTER_BUNNY_2LINE = 1825,
    EASTER_BUNNY_3LINE = 1826,
    EASTER_BUNNY_4LINE = 1827,
}

const nonLineEmotes = [
    Emote.BLANK_STARE,
    Emote.SINGLE_WORD,
    Emote.EVIL_STARE,
    Emote.LAUGH_EVIL,
    Emote.ASLEEP,
    Emote.TALKING_DOOR,
    Emote.PARROT,
    Emote.NONE,
];

/** The chathead animation for a mood said over a page of so many lines (1-4); every mood has one, NONE's being none (-1). */
export const emoteAnimation = (emote: Emote, lines: number): number => {
    const key = nonLineEmotes.indexOf(emote) !== -1 ? emote : `${emote}_${lines}LINE`;
    const animation = EmoteAnimation[key as keyof typeof EmoteAnimation];
    if (animation === undefined) {
        throw new Error(`No chathead animation for ${key}.`);
    }
    return animation;
};

const playerWidgetIds = [64, 65, 66, 67];
const npcWidgetIds = [241, 242, 243, 244];
const optionWidgetIds = [228, 230, 232, 234, 235];
const continuableTextWidgetIds = [210, 211, 212, 213, 214];
const textWidgetIds = [215, 216, 217, 218, 219];
const titledTextWidgetId = 372;
/**
 * The chatbox boxes that show an item beside one to four lines of text, by line count. The item model is child 0;
 * the text children are listed top to bottom, which is not their child order.
 */
const itemWidgets = [
    { widgetId: 249, lineChildren: [1] },
    { widgetId: 251, lineChildren: [2, 1] },
    { widgetId: 253, lineChildren: [2, 1, 4] },
    { widgetId: 255, lineChildren: [2, 1, 4, 5] },
];
/** The same with two items, one a little below the other: the second's model is `second`. */
const twoItemWidgets = [
    { widgetId: 101, lineChildren: [1], second: 3 },
    { widgetId: 102, lineChildren: [2, 1], second: 4 },
    { widgetId: 103, lineChildren: [2, 1, 4], second: 5 },
    { widgetId: 104, lineChildren: [2, 1, 4, 5], second: 6 },
];
/** How large each of two items is drawn (Lost City 377's doubleobjbox calls: 200). */
const twoItemDialogueZoom = 200;
/** How large the item is drawn, in percent of its inventory size. */
/** Their "Click here to continue", with one item or two. */
const itemPromptChild = (lines: number): number => (lines === 1 ? 2 : 3);
const itemDialogueZoom = 150;
export const itemDialogueWidgetIds = [...itemWidgets, ...twoItemWidgets].map(widget => widget.widgetId);

function parseDialogueFunctionArgs(func: Function): string[] | null {
    const str = func.toString();

    if (!str) {
        return null;
    }

    const argEndIndex = str.indexOf('=>');

    if (argEndIndex === -1) {
        return null;
    }

    const arg = str
        .substring(0, argEndIndex)
        .replace(/[\\(\\) ]/g, '')
        .trim();
    if (!arg || arg.length === 0) {
        return null;
    }

    return arg.split(',');
}

export type DialogueTree = (Function | DialogueFunction | GoToAction)[];

export interface AdditionalOptions {
    closeOnWalk?: boolean;
    permanent?: boolean;
    title?: string;
    /**
     * A box without "Click here to continue", not waited for: the dialogue settles as soon as the box is up, and the
     * box stays in the chatbox while the script goes on, until the next dialogue or a close replaces it. A line the
     * game times itself: a cutscene's narration while an explosion plays, Delrith sucked into the vortex. For one
     * line; a text line shows in the chatbox's plain boxes (215-219), a speaker's line and an item's box with their continue line blank.
     */
    held?: boolean;
}

/** The boxes whose "Click here to continue" a held line blanked, to be written back before the next use. */
const blankedContinues = new WeakMap<Player, Set<number>>();
const CONTINUE_TEXT = 'Click here to continue';

/** The prompt of a box that has no twin without one: blanked for a held line, written back for the next one. */
const setPrompt = (player: Player, widgetId: number, child: number, held?: boolean): void => {
    let blanked = blankedContinues.get(player);
    if (held) {
        player.outgoingPackets.updateWidgetString(widgetId, child, '');
        if (!blanked) {
            blanked = new Set();
            blankedContinues.set(player, blanked);
        }
        blanked.add(widgetId);
    } else if (blanked?.delete(widgetId)) {
        player.outgoingPackets.updateWidgetString(widgetId, child, CONTINUE_TEXT);
    }
};

interface NpcParticipant {
    npc: Npc | number | string;
    key: string;
    /**
     * The model shown as the head in place of the NPC's own: somebody or something that speaks and is no NPC (a parrot in the pack, a dummy).
     * With a `name`, and the NPC beside whom it is heard; that one neither turns nor stands still for it (RuneScript's ~chatnpc_model).
     */
    head?: number;
    // The name over the chathead; the NPC's cache name when absent.
    name?: string;
    /**
     * Whether the NPC, with each line it says, turns to the player and stands still ({@link Npc.minds}): while they are beside it,
     * unless given. `any`: while they are in its sight (bankers, over their counters). `no`: it goes on with what it does, which is for
     * the few the game has so (Lost City 377's ~chatnpcnoturn: the Digsite's workmen) and for scripts that move their NPC themselves.
     */
    minds?: MindingReach | 'no';
}

/** What a line of this participant's does to the NPC itself; nothing where only a head speaks, or a cutscene has them all in hand. */
const minding = (player: Player, { npc, head, minds = 'beside' }: NpcParticipant): (() => void) | undefined =>
    npc instanceof Actor && isNpc(npc) && head === undefined && minds !== 'no'
        ? () => {
              if (!player.lock.has('cutscene')) {
                  npc.minds(player, minds);
              }
          }
        : undefined;

/** Whose head and name a line shows: an NPC that differs from player to player (by a varbit) as this player sees it. */
const speakingAs = (player: Player, npc: Npc | number | string): number => {
    if (typeof npc === 'number') {
        return npc;
    }
    if (typeof npc === 'string') {
        return findNpc(npc).gameId;
    }
    return (npc.childrenIds ? player.getMorphedNpcDetails(npc)?.gameId : undefined) ?? npc.id;
};

class DialogueFunction {
    constructor(
        public type: string,
        public execute: Function,
    ) {}
}

export const execute = (execute: Function): DialogueFunction => new DialogueFunction('execute', execute);
/** On to a tag of the tree it stands in, or to the one a function names when it comes to that. */
export const goto = (to: string | (() => string)): GoToAction => new GoToAction(to);
/**
 * On to an answer that is a tree of its own, made when it comes to that. So answers lead to each other from anywhere, and round in circles:
 * `leadTo(theHistory)`, with `const theHistory = (player: Player): DialogueTree => [...]`.
 */
export const leadTo = (answer: (player: Player) => DialogueTree): GoToAction => new GoToAction(answer);

type ParsedDialogueTree = (DialogueAction | DialogueFunction | string)[];

/** Wrapped lines split into chatbox pages of at most four lines each. */
export const dialoguePages = (lines: string[]): string[][] => {
    const pages: string[][] = [];
    for (let start = 0; start < lines.length; start += 4) {
        pages.push(lines.slice(start, start + 4));
    }
    return pages.length > 0 ? pages : [[]];
};

interface DialogueAction {
    tag: string;
    type: string;
}

class GoToAction implements DialogueAction {
    public tag: string;
    public type = 'GOTO';

    constructor(
        public to: string | Function,
        /** Who speaks in a tree gone to. As a function, as a conversation's tree is copied whole, and no NPC is to be. */
        public participants: () => NpcParticipant[] = () => [],
    ) {}
}

interface ActorDialogueAction extends DialogueAction {
    animation: number;
    lines: string[];
}

interface NpcDialogueAction extends ActorDialogueAction {
    npcId: number;
    name?: string;
    head?: number;
    /** Has the speaker mind the player as the line is shown. No NPC here: a conversation's tree is copied whole. */
    turnsSpeaker?: () => void;
}

interface PlayerDialogueAction extends ActorDialogueAction {
    player: Player;
}

interface TextDialogueAction extends DialogueAction {
    lines: string[];
    canContinue: boolean;
}

interface ItemDialogueAction extends DialogueAction {
    itemId: number;
    /** A second item in the box, for `items => [first, second, text]`. */
    secondItemId?: number;
    lines: string[];
    look?: ItemBoxLook;
}

/**
 * How an item box draws its item (RuneScript's ~objbox scale, x, y): the scale it is drawn at, and how far it is moved
 * from where the box lays it. `item => [key, text, { scale: 250, y: 16 }]`. Of two items it is the first's.
 */
export interface ItemBoxLook {
    scale?: number;
    x?: number;
    y?: number;
}

interface TitledTextDialogueAction extends DialogueAction {
    title: string;
    lines: string[];
}

interface OptionsDialogueAction extends DialogueAction {
    options: { [key: string]: ParsedDialogueTree };
    /** The menu's own title (RuneScript's p_choice…_header); the interface's "Select an Option" otherwise. */
    title?: string;
}

/** The options interfaces' own title, which a titled menu replaces. */
const UNTITLED_OPTIONS = 'Select an Option';

/** An options menu with its own title: `options => titled('Do you want to take a banana?', ['Yes.', [...], 'No.', [...]])`. */
export class TitledOptions {
    constructor(
        public readonly title: string,
        public readonly choices: unknown[],
    ) {}
}

export const titled = (title: string, choices: unknown[]): TitledOptions => new TitledOptions(title, choices);

interface SubDialogueTreeAction extends DialogueAction {
    subTree: DialogueTree;
    npcParticipants?: NpcParticipant[];
}

function parseDialogueTree(player: Player, npcParticipants: NpcParticipant[], dialogueTree: DialogueTree): ParsedDialogueTree {
    const parsedDialogueTree: ParsedDialogueTree = [];

    for (let i = 0; i < dialogueTree.length; i++) {
        const dialogueAction = dialogueTree[i];

        if (dialogueAction instanceof DialogueFunction) {
            // Code execution dialogue.
            parsedDialogueTree.push(dialogueAction as DialogueFunction);
            continue;
        }

        if (dialogueAction instanceof GoToAction) {
            parsedDialogueTree.push(new GoToAction(dialogueAction.to, () => npcParticipants));
            continue;
        }

        let args = parseDialogueFunctionArgs(dialogueAction);
        if (args === null) {
            args = ['()'];
        }

        const dialogueType = args[0];
        let tag: string | null = null;

        if (args.length === 2 && typeof args[1] === 'string') {
            if (player.metadata.dialogueIndices) {
                player.metadata.dialogueIndices[args[1]] = i;
            } else {
                logger.warn('Player metadata does not contain dialogueIndices');
            }
            tag = args[1];
        }

        if (!dialogueType) {
            logger.error('No arguments passed to dialogue function.');
            continue;
        }

        let isOptions = false;

        if (dialogueType === 'options' || dialogueType === '()') {
            // Options or custom function dialogue.

            let result = dialogueAction();

            if (dialogueType === '()') {
                const funcResult = result();

                if (!Array.isArray(funcResult) || funcResult.length === 0) {
                    logger.error('Invalid dialogue function response type.');
                    continue;
                }

                if (typeof funcResult[0] === 'function') {
                    // given function returned a dialogue tree
                    parsedDialogueTree.push(...parseDialogueTree(player, npcParticipants, funcResult));
                } else {
                    // given function returned an option list
                    result = funcResult;
                    isOptions = true;
                }
            } else {
                isOptions = true;
            }

            if (isOptions) {
                let title: string | undefined;
                if (result instanceof TitledOptions) {
                    title = result.title;
                    result = result.choices;
                }
                const options = (result as any[]).filter((option, index) => index % 2 === 0);
                const trees = (result as any[]).filter((option, index) => index % 2 !== 0);
                const optionsDialogueAction: OptionsDialogueAction = {
                    options: {},
                    tag: tag || '',
                    type: 'OPTIONS',
                    title,
                };

                if (!tag) {
                    logger.warn('No tag provided for options dialogue.');
                }

                for (let j = 0; j < options.length; j++) {
                    const option = options[j];
                    const tree = parseDialogueTree(player, npcParticipants, trees[j]);
                    optionsDialogueAction.options[option] = tree;
                }

                parsedDialogueTree.push(optionsDialogueAction);
            }
        } else if (dialogueType === 'text') {
            // Text-only dialogue (with the option to click continue).

            const text: string = dialogueAction();
            const lines = wrapDialogueText(text, 'TEXT');
            parsedDialogueTree.push({ lines, tag, type: 'TEXT', canContinue: true } as TextDialogueAction);
        } else if (dialogueType === 'overlay') {
            // Text-only dialogue (no option to continue).

            const text: string = dialogueAction();
            const lines = wrapDialogueText(text, 'TEXT');
            parsedDialogueTree.push({ lines, tag, type: 'TEXT', canContinue: false } as TextDialogueAction);
        } else if (dialogueType === 'item') {
            // Text beside a picture of an item, four lines to a box.

            const [item, text, look]: [number | string, string, ItemBoxLook?] = dialogueAction();
            const itemId = typeof item === 'number' ? item : findItem(item)?.gameId;
            if (itemId === undefined) {
                logger.error(`Item dialogue names an unknown item: ${item}`);
                continue;
            }

            const lines = wrapDialogueText(text, 'ACTOR');
            for (let start = 0; start < lines.length; start += 4) {
                parsedDialogueTree.push({ itemId, lines: lines.slice(start, start + 4), tag, type: 'ITEM', look } as ItemDialogueAction);
            }
        } else if (dialogueType === 'items') {
            // Text beside a picture of two items, four lines to a box.

            const [first, second, text, look]: [string, string, string, ItemBoxLook?] = dialogueAction();
            const [itemId, secondItemId] = [first, second].map(key => findItem(key)?.gameId);
            if (itemId === undefined || secondItemId === undefined) {
                logger.error(`Item dialogue names an unknown item: ${first} or ${second}`);
                continue;
            }

            const lines = wrapDialogueText(text, 'ACTOR');
            for (let start = 0; start < lines.length; start += 4) {
                const page = lines.slice(start, start + 4);
                parsedDialogueTree.push({ itemId, secondItemId, lines: page, tag, type: 'ITEM', look } as ItemDialogueAction);
            }
        } else if (dialogueType === 'titled') {
            // Text-only dialogue (no option to continue).

            const [title, text] = dialogueAction();
            const lines = wrapDialogueText(text, 'TEXT');

            while (lines.length < 4) {
                lines.push('');
            }

            parsedDialogueTree.push({ lines, title, tag, type: 'TITLED' } as TitledTextDialogueAction);
        } else if (dialogueType === 'subtree') {
            // Dialogue sub-tree.

            const subTree: DialogueTree = dialogueAction();
            parsedDialogueTree.push({ tag, type: 'SUBTREE', subTree, npcParticipants } as SubDialogueTreeAction);
        } else {
            // Player or Npc dialogue.

            let dialogueDetails: [Emote, string];
            let npc = -1;
            let npcName: string | undefined;
            let head: number | undefined;
            let turnsSpeaker: (() => void) | undefined;

            if (dialogueType !== 'player') {
                const participant = npcParticipants.find(p => p.key === dialogueType) as NpcParticipant;
                if (!participant || !participant.npc) {
                    logger.error('No matching npc found for npc dialogue action.');
                    continue;
                }

                npc = speakingAs(player, participant.npc);
                npcName = participant.name;
                head = participant.head;
                turnsSpeaker = minding(player, participant);

                dialogueDetails = dialogueAction(npc);

                if (npc === -1) {
                    throw new Error('No npc found for dialogue action.');
                }
            } else {
                dialogueDetails = dialogueAction(player);
            }

            const emote = dialogueDetails[0] as Emote;
            const text = dialogueDetails[1] as string;

            if (!tag) {
                logger.warn('No tag provided for npc dialogue.');
            }

            // A line longer than the chatbox's four is said over as many pages as it needs, all by the same speaker,
            // each with the head animation for its own number of lines. (It used to carry the rest into the next
            // entry, which put it on another speaker's page, or lost it when the next entry was a choice.)
            for (const lines of dialoguePages(wrapDialogueText(text, 'ACTOR'))) {
                const animation = emoteAnimation(emote, lines.length);
                if (dialogueType !== 'player') {
                    const npcDialogueAction: NpcDialogueAction = {
                        npcId: npc,
                        name: npcName,
                        head,
                        turnsSpeaker,
                        animation,
                        lines,
                        tag: tag || '',
                        type: 'NPC',
                    };
                    parsedDialogueTree.push(npcDialogueAction);
                } else {
                    const playerDialogueAction: PlayerDialogueAction = {
                        player,
                        animation,
                        lines,
                        tag: tag || '',
                        type: 'PLAYER',
                    };
                    parsedDialogueTree.push(playerDialogueAction);
                }
            }
        }
    }

    return parsedDialogueTree;
}

async function runDialogueAction(
    player: Player,
    dialogueAction: string | DialogueFunction | DialogueAction,
    tag?: string | undefined | false,
    additionalOptions?: AdditionalOptions,
): Promise<string | undefined | false> {
    if (dialogueAction instanceof DialogueFunction && !tag) {
        // Code execution dialogue.
        dialogueAction.execute();
        return tag;
    }

    dialogueAction = dialogueAction as DialogueAction;

    if (dialogueAction.type === 'GOTO' && !tag) {
        // Goto dialogue.
        const { to, participants } = dialogueAction as GoToAction;
        const place: string | DialogueTree = typeof to === 'function' ? to(player) : to;
        if (typeof place === 'string') {
            await runParsedDialogue(player, player.metadata.dialogueTree, place, additionalOptions);
            return tag;
        }
        const { dialogueIndices, dialogueTree } = player.metadata;
        player.metadata.dialogueIndices = {};
        const tree = parseDialogueTree(player, participants(), place);
        player.metadata.dialogueTree = tree;
        const isHeardOut = await runParsedDialogue(player, tree, undefined, additionalOptions);
        player.metadata.dialogueIndices = dialogueIndices;
        player.metadata.dialogueTree = dialogueTree;
        return isHeardOut ? tag : false;
    }

    let widgetId: number = -1;
    let isOptions = false;

    if (dialogueAction.type === 'OPTIONS') {
        // Option dialogue.
        const optionsAction = dialogueAction as OptionsDialogueAction;
        isOptions = true;
        const options = Object.keys(optionsAction.options);
        const trees = options.map(option => optionsAction.options[option]);
        if (tag === undefined || dialogueAction.tag === tag) {
            tag = undefined;

            widgetId = optionWidgetIds[options.length - 2];

            // Sent every time: the client keeps a changed title for the next menu on the same interface
            player.outgoingPackets.updateWidgetString(widgetId, 0, optionsAction.title ?? UNTITLED_OPTIONS);
            for (let i = 0; i < options.length; i++) {
                player.outgoingPackets.updateWidgetString(widgetId, 1 + i, options[i]);
            }
        } else if (tag !== undefined) {
            for (let i = 0; i < options.length; i++) {
                const tree = trees[i];
                const didRun = await runParsedDialogue(player, tree, tag, additionalOptions);
                if (didRun) {
                    return;
                }
            }
        }
    } else if (dialogueAction.type === 'TEXT') {
        // Text-only dialogue.

        if (tag === undefined || dialogueAction.tag === tag) {
            tag = undefined;

            const textDialogueAction = dialogueAction as TextDialogueAction;
            const lines = textDialogueAction.lines;

            if (lines.length > 5) {
                throw new Error(
                    `Too many lines for text dialogue! Dialogue has ${lines.length} lines but ` +
                        `the maximum is 5: ${JSON.stringify(lines)}`,
                );
            }

            const continues = textDialogueAction.canContinue && !additionalOptions?.held;
            widgetId = (continues ? continuableTextWidgetIds : textWidgetIds)[lines.length - 1];

            for (let i = 0; i < lines.length; i++) {
                player.outgoingPackets.updateWidgetString(widgetId, i, lines[i]);
            }
        }
    } else if (dialogueAction.type === 'ITEM') {
        // Text beside an item.

        if (tag === undefined || dialogueAction.tag === tag) {
            tag = undefined;

            const { itemId, secondItemId, lines, look } = dialogueAction as ItemDialogueAction;
            const two = twoItemWidgets[lines.length - 1];
            const widget = secondItemId === undefined ? itemWidgets[lines.length - 1] : two;
            widgetId = widget.widgetId;

            const zoom = secondItemId === undefined ? itemDialogueZoom : twoItemDialogueZoom;
            player.outgoingPackets.setItemOnWidget(widgetId, 0, itemId, look?.scale ?? zoom);
            // Sent with every box: the client keeps an item's move for the next box on the same interface
            player.outgoingPackets.moveWidgetChild(widgetId, 0, look?.x ?? 0, look?.y ?? 0);
            if (secondItemId !== undefined) {
                player.outgoingPackets.setItemOnWidget(widgetId, two.second, secondItemId, zoom);
            }
            lines.forEach((line, index) => player.outgoingPackets.updateWidgetString(widgetId, widget.lineChildren[index], line));
            setPrompt(player, widgetId, itemPromptChild(lines.length), additionalOptions?.held);
        }
    } else if (dialogueAction.type === 'TITLED') {
        // Text-only dialogue.

        if (tag === undefined || dialogueAction.tag === tag) {
            tag = undefined;

            const titledDialogueAction = dialogueAction as TitledTextDialogueAction;
            const { title, lines } = titledDialogueAction;

            if (lines.length > 4) {
                throw new Error(
                    `Too many lines for titled dialogue! Dialogue has ${lines.length} lines but ` +
                        `the maximum is 4: ${JSON.stringify(lines)}`,
                );
            }

            widgetId = titledTextWidgetId;

            player.outgoingPackets.updateWidgetString(widgetId, 0, title);

            for (let i = 0; i < lines.length; i++) {
                player.outgoingPackets.updateWidgetString(widgetId, i + 1, lines[i]);
            }
        }
    } else if (dialogueAction.type === 'SUBTREE') {
        // Dialogue sub-tree.
        const action = dialogueAction as SubDialogueTreeAction;

        if (!action.npcParticipants) {
            // (Jameskmonger) I added this log because the TypeScript types allow for this to be undefined, but
            //             parseDialogueTree requires it. I'm not sure if it can be undefined in practice.
            logger.warn('No NPC participants for dialogue action');
        }
        // (Jameskmonger) default value added here
        const npcParticipants = action.npcParticipants || [];

        if (dialogueAction.tag === tag) {
            const originalIndices = _.cloneDeep(player.metadata.dialogueIndices || {});
            const originalTree = _.cloneDeep(player.metadata.dialogueTree || []);
            player.metadata.dialogueIndices = {};
            const parsedSubTree = parseDialogueTree(player, npcParticipants, action.subTree);
            player.metadata.dialogueTree = parsedSubTree;

            await runParsedDialogue(player, parsedSubTree, undefined, additionalOptions);

            player.metadata.dialogueIndices = originalIndices;
            player.metadata.dialogueTree = originalTree;
        } else if (tag && dialogueAction.tag !== tag) {
            const originalIndices = _.cloneDeep(player.metadata.dialogueIndices || {});
            const originalTree = _.cloneDeep(player.metadata.dialogueTree || []);
            player.metadata.dialogueIndices = {};
            const parsedSubTree = parseDialogueTree(player, npcParticipants, action.subTree);
            player.metadata.dialogueTree = parsedSubTree;

            await runParsedDialogue(player, parsedSubTree, tag, additionalOptions);

            player.metadata.dialogueIndices = originalIndices;
            player.metadata.dialogueTree = originalTree;
        }
    } else {
        // Player or Npc dialogue.

        if (tag === undefined || dialogueAction.tag === tag) {
            tag = undefined;

            let npcId: number = -1;
            let npcName: string | undefined;

            if (dialogueAction.type === 'NPC') {
                npcId = (dialogueAction as NpcDialogueAction).npcId;
                npcName = (dialogueAction as NpcDialogueAction).name;

                if (npcId === -1) {
                    throw new Error('No npc found for dialogue action.');
                }
            }

            const actorDialogueAction = dialogueAction as ActorDialogueAction;
            const lines = actorDialogueAction.lines;

            if (lines.length > 4) {
                throw new Error(
                    `Too many lines for actor dialogue! Dialogue has ${lines.length} lines but ` +
                        `the maximum is 4: ${JSON.stringify(lines)}`,
                );
            }

            const animation = actorDialogueAction.animation;

            if (dialogueAction.type === 'NPC') {
                widgetId = npcWidgetIds[lines.length - 1];
                const { head } = dialogueAction as NpcDialogueAction;
                if (head === undefined) {
                    player.outgoingPackets.setWidgetNpcHead(widgetId, 0, npcId);
                } else {
                    player.outgoingPackets.updateWidgetModel1(widgetId, 0, head);
                }
                (dialogueAction as NpcDialogueAction).turnsSpeaker?.();

                const name = npcName ?? npcDefinition(npcId)?.name;

                if (name) {
                    player.outgoingPackets.updateWidgetString(widgetId, 1, name);
                }
            } else {
                widgetId = playerWidgetIds[lines.length - 1];
                player.outgoingPackets.setWidgetPlayerHead(widgetId, 0);
                player.outgoingPackets.updateWidgetString(widgetId, 1, player.displayName);
            }
            player.outgoingPackets.playWidgetAnimation(widgetId, 0, animation);

            for (let i = 0; i < lines.length; i++) {
                player.outgoingPackets.updateWidgetString(widgetId, 2 + i, lines[i]);
            }

            // The continue line follows the text lines
            setPrompt(player, widgetId, 2 + lines.length, additionalOptions?.held);
        }
    }

    if (tag === undefined && widgetId !== -1) {
        const permanent = additionalOptions?.permanent || false;

        if (permanent) {
            player.interfaceState.openChatOverlayWidget(widgetId);
        } else {
            player.interfaceState.openWidget(widgetId, {
                slot: 'chatbox',
                multi: false,
            });
            if (additionalOptions?.held) {
                return tag;
            }

            const widgetClosedEvent = await player.interfaceState.widgetClosed('chatbox');
            if (widgetClosedEvent.data !== undefined) {
                if (isOptions && typeof widgetClosedEvent.data === 'number') {
                    const optionsAction = dialogueAction as OptionsDialogueAction;
                    const options = Object.keys(optionsAction.options);
                    const trees = options.map(option => optionsAction.options[option]);
                    const tree: ParsedDialogueTree = trees[widgetClosedEvent.data - 1];
                    if (tree && tree.length !== 0) {
                        await runParsedDialogue(player, tree, tag, additionalOptions);
                    }
                }
            } else {
                return false;
            }
        }
    }
    return tag;
}

async function runParsedDialogue(
    player: Player,
    dialogueTree: ParsedDialogueTree,
    tag?: string | undefined | false,
    additionalOptions?: AdditionalOptions,
): Promise<boolean> {
    for (let i = 0; i < dialogueTree.length; i++) {
        tag = await runDialogueAction(player, dialogueTree[i], tag, additionalOptions);
        if (tag === false) {
            break;
        }
    }

    return tag === undefined;
}

export async function dialogue(
    participants: (Player | NpcParticipant)[],
    dialogueTree: DialogueTree,
    additionalOptions?: AdditionalOptions,
): Promise<boolean> {
    const player: Player | undefined = participants.find(p => p instanceof Actor && isPlayer(p));

    if (!player) {
        throw new Error('Player instance not provided to dialogue action.');
    }

    let npcParticipants = participants.filter(p => !(p instanceof Actor && isPlayer(p))) as NpcParticipant[];
    if (!npcParticipants) {
        npcParticipants = [];
    }

    player.metadata.dialogueIndices = {};
    const parsedDialogueTree = parseDialogueTree(player, npcParticipants, dialogueTree);
    player.metadata.dialogueTree = parsedDialogueTree;

    try {
        // False when the player closed the chatbox before the end (walked off, clicked something else), so that
        // callers do not treat an abandoned conversation as a finished one.
        const finished = await runParsedDialogue(player, parsedDialogueTree, undefined, additionalOptions);
        // A held box stays up for the script to replace
        if (!additionalOptions?.held) {
            player.interfaceState.closeAllSlots();
        }
        return finished;
    } catch (error) {
        player.interfaceState.closeAllSlots();
        logger.warn(error);
        return false;
    }
}

/**
 * What a link makes, read from its own button text in the cache ("Make 10", "Make X", "Cook All"): the 435's
 * chatboxes differ (303-306 offer Make 1/5/10/X, 309 Make 1/5/X/All, 307 Cook 1/5/X/All), so no list is kept here.
 */
/** "All": as many as the materials allow, each skill's loop stopping when they run out (Lost City's ^max_32bit_int). */
export const MAKE_ALL = 2 ** 31 - 1;

const linkAmount = (widgetId: number, childId: number): number | 'X' | 'All' => {
    const child = (filestore.widgetStore.decodeWidget(widgetId) as ParentWidget).children[childId] as { hintText?: string };
    const amount = (child.hintText ?? '').split(' ').pop() ?? '';
    if (amount === 'X' || amount === 'All') {
        return amount;
    }
    const count = Number(amount);
    if (!Number.isInteger(count) || count < 1) {
        throw new Error(`Chatbox ${widgetId} link ${childId} reads "${child.hintText}", not an amount`);
    }
    return count;
};
const itemSelectionDialogues = {
    // 303-306 - what would you like to make?
    303: {
        items: [2, 3],
        text: [7, 11],
        options: [
            [7, 6, 5, 4],
            [11, 10, 9, 8],
        ],
    },
    304: {
        items: [2, 3, 4],
        text: [8, 12, 16],
        options: [
            [8, 7, 6, 5],
            [12, 11, 10, 9],
            [16, 15, 14, 13],
        ],
    },
    305: {
        items: [2, 3, 4, 5],
        text: [9, 13, 17, 21],
        options: [
            [9, 8, 7, 6],
            [13, 12, 11, 10],
            [17, 16, 15, 14],
            [21, 20, 19, 18],
        ],
    },
    306: {
        items: [2, 3, 4, 5, 6],
        text: [10, 14, 18, 22, 26],
        options: [
            [10, 9, 8, 7],
            [14, 13, 12, 11],
            [18, 17, 16, 15],
            [22, 21, 20, 19],
            [26, 25, 24, 23],
        ],
    },
    307: {
        // 307 - how many would you like to cook?
        items: [2],
        text: [6],
        options: [[6, 5, 4, 3]],
    },
    309: {
        // 309 - how many would you like to make?
        items: [2],
        text: [6],
        options: [[6, 5, 4, 3]],
    },
};

export interface SelectableItem {
    itemId: number;
    itemName: string;
    zoom?: number;
}

export interface ItemSelection {
    itemId: number;
    amount: number;
}

export async function itemSelectionDialogue(player: Player, type: 'COOKING' | 'MAKING', items: SelectableItem[]): Promise<ItemSelection> {
    let widgetId = 307;

    if (type === 'MAKING') {
        if (items.length === 1) {
            widgetId = 309;
        } else {
            if (items.length > 5) {
                throw new Error(`Too many items provided to the item selection action!`);
            }

            widgetId = 301 + items.length;
        }
    }

    const childIds = itemSelectionDialogues[widgetId].items;
    childIds.forEach((childId, index) => {
        const itemInfo = items[index];

        if (itemInfo.zoom === undefined) {
            itemInfo.zoom = 180;
        }

        player.outgoingPackets.setItemOnWidget(widgetId, childId, itemInfo.itemId, itemInfo.zoom);
        player.outgoingPackets.updateWidgetString(
            widgetId,
            itemSelectionDialogues[widgetId].text[index],
            '\\n\\n\\n\\n' + itemInfo.itemName,
        );
    });

    player.interfaceState.openWidget(widgetId, { slot: 'chatbox', multi: true });

    // A choice closes the chatbox with the child clicked (item-selection.plugin.ts); walking off or anything else
    // closes it with none
    const closed = await player.interfaceState.widgetClosed('chatbox');
    const childId = closed.data;
    const options = itemSelectionDialogues[widgetId].options;
    const choiceIndex = typeof childId === 'number' ? options.findIndex(row => row.includes(childId)) : -1;
    if (choiceIndex === -1) {
        throw new Error('No item was chosen');
    }
    const itemId = items[choiceIndex].itemId;
    const amount = linkAmount(widgetId, childId as number);
    if (amount === 'All') {
        // Lost City's skillmulti: ^max_32bit_int, the skill's own loop stopping when the materials run out
        return { itemId, amount: MAKE_ALL };
    }
    if (typeof amount === 'number') {
        return { itemId, amount };
    }

    player.outgoingPackets.showNumberInputDialogue();
    const input = await new Promise<number>((resolve, reject) => {
        const inputSub = player.numericInputEvent.pipe(take(1)).subscribe(value => {
            interruptSub.unsubscribe();
            resolve(value);
        });
        const interruptSub = player.interrupted$.pipe(take(1)).subscribe(() => {
            inputSub.unsubscribe();
            reject(new Error('No amount was entered'));
        });
    });
    if (input < 1) {
        throw new Error('No amount was entered');
    }
    return { itemId, amount: input };
}

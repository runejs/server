import { WIDEST_JOURNAL_LINE } from '@plugins/quests/quest-journal.plugin';
import type { Interfaces, PlayerChannel, WidgetView } from './player';
import type { Lockstep } from './time';

/** A visible line of the dialogue box or chatbox with exactly this text. */
export const dialogueLine = (interfaces: Interfaces, text: string): WidgetView | undefined =>
    [...(interfaces.widgets.dialogue ?? []), ...(interfaces.widgets.chatbox ?? [])].find(widget => widget.visible && widget.text === text);

/**
 * Clicks a conversation on, picking `choices` where they are offered, only until it is `there`: the box then up is left there. A box that has
 * just changed is clicked only once drawn again, one that is clicked not again until it is answered, and a choice but once: the player then
 * says it, in a line that is not to be clicked.
 */
export const talkUntil = async (
    player: PlayerChannel,
    time: Lockstep,
    there: (interfaces: Interfaces) => boolean,
    choices: string[] = [],
    maxTicks = 120,
): Promise<void> => {
    const wanted = [...choices];
    for (let tick = 0, previous = ''; tick < maxTicks; tick++) {
        const interfaces = await player.interfaces();
        if (there(interfaces)) {
            return;
        }
        const text = JSON.stringify(interfaces.widgets);
        const choice = wanted.map(line => dialogueLine(interfaces, line)).find(Boolean);
        const next = choice ?? dialogueLine(interfaces, 'Click here to continue');
        const click = next && text === previous;
        if (click) {
            await player.click(next.ref);
            if (choice) {
                wanted.splice(wanted.indexOf(choice.text!), 1);
            }
        }
        previous = click ? '' : text;
        await time.advance(1);
    }
    const { dialogue = [], chatbox = [] } = (await player.interfaces()).widgets;
    const stands = [...dialogue, ...chatbox].filter(({ visible, text }) => visible && text).map(({ text }) => text);
    throw new Error(`The conversation never came that far: ${stands.length ? `it stands at "${stands.join(' / ')}"` : 'nobody speaks'}.`);
};

/**
 * Plays a conversation through as a player does: waits until the client has drawn each line, clicks the given options
 * when they are offered (each once, in any order) and "Click here to continue" otherwise, and stops when the dialogue
 * closes. Returns every line the client drew, in order and each once, joined by spaces: a sentence the client wrapped
 * over two lines reads whole.
 */
export const talkThrough = async (player: PlayerChannel, time: Lockstep, choices: string[] = [], maxTicks = 80): Promise<string> => {
    const wanted = [...choices];
    const seen: string[] = [];
    let previous = '';
    for (let tick = 0; tick < maxTicks; tick++) {
        await time.advance(1);
        const interfaces = await player.interfaces();
        // Top to bottom as they read: the cache numbers an item box's second line before its first
        const lines = [...(interfaces.widgets.dialogue ?? []), ...(interfaces.widgets.chatbox ?? [])]
            .filter(widget => widget.visible && widget.text)
            .sort((one, other) => one.y - other.y || one.x - other.x);
        const current = JSON.stringify(lines.map(line => line.text));
        seen.push(...lines.map(line => line.text!).filter(text => !seen.includes(text)));
        if (current !== previous) {
            previous = current;
            continue;
        }
        const choice = wanted.map(text => dialogueLine(interfaces, text)).find(Boolean);
        const next = dialogueLine(interfaces, 'Click here to continue');
        if (choice) {
            await player.click(choice.ref);
            wanted.splice(wanted.indexOf(choice.text!), 1);
            previous = '';
        } else if (next) {
            await player.click(next.ref);
            previous = '';
        } else if (seen.length > 0 && interfaces.interfaces.dialogue === null && interfaces.interfaces.chatbox === null) {
            break;
        }
    }
    return seen.join(' ');
};

/**
 * Opens a quest's journal as a player does, from its line in the quest tab, and returns its lines as the client holds
 * them, scrolled-off ones too, with those the client clips at both ends (a little wider than
 * their widget still fits the scrolling layer).
 */
export const readJournal = async (
    player: PlayerChannel,
    time: Lockstep,
    questName: string,
): Promise<{ text: string; clipped: string[] }> => {
    const QUEST_TAB = 2;
    await player.openTab(QUEST_TAB);
    await time.advance(1);
    const entry = ((await player.interfaces()).widgets.tabArea ?? []).find(widget => widget.text === questName);
    if (!entry) {
        throw new Error(`No quest-tab line reads "${questName}".`);
    }
    // The list is longer than the tab: bring the line into view first, as a player scrolls to it
    await player.scroll(entry.ref);
    await time.advance(1);
    await player.click(entry.ref);
    await time.advance(2);
    // Every line the journal holds, also those below the fold a player scrolls down to (`visible` means in the
    // scroll layer's bounds now); only lines the journal hides do not count
    const lines = ((await player.interfaces()).widgets.screen ?? []).filter(
        widget => widget.text && !widget.hidden && widget.textWidth !== undefined,
    );
    return {
        text: lines.map(line => line.text).join(' '),
        clipped: lines.filter(line => line.textWidth! > WIDEST_JOURNAL_LINE).map(line => line.text!),
    };
};

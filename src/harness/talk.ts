import type { Interfaces, PlayerChannel, WidgetView } from './player';
import type { Lockstep } from './time';

/** A visible line of the dialogue box or chatbox with exactly this text. */
export const dialogueLine = (interfaces: Interfaces, text: string): WidgetView | undefined =>
    [...(interfaces.widgets.dialogue ?? []), ...(interfaces.widgets.chatbox ?? [])].find(widget => widget.visible && widget.text === text);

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
        const lines = [...(interfaces.widgets.dialogue ?? []), ...(interfaces.widgets.chatbox ?? [])].filter(
            widget => widget.visible && widget.text,
        );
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

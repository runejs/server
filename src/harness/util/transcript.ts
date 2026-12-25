import type { Advance } from '../clock';
import type { Lockstep } from '../time';

/** One line of it, however the client wrapped and coloured it. */
const plain = (text: string): string =>
    text
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

export interface Transcript {
    /** Adds what a conversation showed, as `talkThrough` returns it. */
    add: (text: string) => string;
    /** Those of these lines that never stood in one conversation, or in the chatbox, word for word. */
    lacks: (lines: string[]) => string[];
}

/** Writes down what a scene's player reads from now on: every line of the chatbox, and each conversation given to `add`. */
export const transcript = (time: Lockstep): Transcript => {
    const read: string[] = [];
    const note = <Passed extends Advance>(passed: Passed): Passed => {
        for (const { type, message } of passed.observations) {
            if (type === 'message.ReceiveChatboxMessage') {
                read.push(plain(String(message)));
            }
        }
        return passed;
    };
    const { advance, until } = time;
    time.advance = async ticks => note(await advance.call(time, ticks));
    time.until = async options => note(await until.call(time, options));
    return {
        add: text => {
            read.push(plain(text));
            return text;
        },
        lacks: lines => lines.filter(line => !read.some(each => each.includes(plain(line)))),
    };
};

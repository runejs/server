import { Packet } from '@engine/net/packet';
import { ByteBuffer } from '@runejs/common';

/** What JavaScript writes for a value that is not there. */
const BROKEN = /[Uu]ndefined|\bnull\b|NaN|\[object/;

/** The packet that sets another player's menu option, in which the client reads the word "null" as an empty place. */
const PLAYER_OPTION = 223;

/** The texts with such words in them that were sent since they were last asked for, each with its tick and where it was sent from. */
let broken: string[] = [];

export const takeBrokenText = (): string[] => {
    const taken = broken;
    broken = [];
    return taken;
};

/** The plugin that sent a text, or else the server's code that did. */
const sentFrom = (stack: string): string => {
    const lines = stack.split('\n').filter(line => /[\\/]src[\\/]|[\\/]mods[\\/]/.test(line) && !line.includes('broken-text'));
    const from = lines.find(line => /[\\/](plugins|mods)[\\/]/.test(line)) ?? lines[0];
    return from?.match(/(?:src|mods)[\\/][^)]*/)?.[0] ?? 'unknown';
};

/**
 * Listens to every text the server writes for a client: a chat line, an interface's, a dialogue's, and the words over a head.
 * They all go through ByteBuffer's putString, the last in the updates of players and NPCs. A text that is no string counts
 * too: `undefined` would be sent as an empty line. Gives back what ends the listening.
 */
export const listenForBrokenText = (tick: () => number): (() => void) => {
    const original = ByteBuffer.prototype.putString;
    ByteBuffer.prototype.putString = function (this: ByteBuffer, text: string) {
        const emptiesOption = this instanceof Packet && this.packetId === PLAYER_OPTION && text === 'null';
        if (!emptiesOption && (typeof text !== 'string' || BROKEN.test(text))) {
            broken.push(`"${text}" on tick ${tick()}, from ${sentFrom(new Error().stack ?? '')}`);
        }
        return original.call(this, text);
    };
    return () => {
        ByteBuffer.prototype.putString = original;
    };
};

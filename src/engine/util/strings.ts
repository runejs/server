import { hexToHexString } from '@engine/util/colors';
import { FontName } from '@runejs/filestore';
import { filestore } from '@server/game/game-server';

export const startsWithVowel = (str: string): boolean => {
    str = str.trim().toLowerCase();

    const firstChar = str.charAt(0);

    return firstChar === 'a' || firstChar === 'e' || firstChar === 'i' || firstChar === 'o' || firstChar === 'u';
};

function getFont(font?: number | string) {
    if (font && typeof font === 'number') {
        return filestore.fontStore.getFontById(font);
    } else if (font && typeof font === 'string') {
        return filestore.fontStore.getFontByName(FontName[font]);
    } else {
        // Default font, subject to change
        return filestore.fontStore.getFontByName(FontName.p12_full);
    }
}

export enum TextDecoration {
    Color,
    Decoration,
}

function getStylingType(tag: string) {
    let _tag = tag;
    if (_tag.charAt(0) === '/') {
        _tag = _tag.substring(1);
    }

    if (_tag.startsWith('col')) {
        return TextDecoration.Color;
    } else {
        return TextDecoration.Decoration;
    }
}

/** The colour and decoration tags still open at the end of a line's text, outermost first. */
const openTagsIn = (line: string): { colors: string[]; decorations: string[] } => {
    const colors: string[] = [];
    const decorations: string[] = [];
    for (const [, tag] of line.matchAll(/<([^<>]*)>/g)) {
        const open = getStylingType(tag) === TextDecoration.Decoration ? decorations : colors;
        if (tag.startsWith('/')) {
            open.pop();
        } else {
            open.push(tag);
        }
    }
    return { colors, decorations };
};

// Thank you to the Apollo team for these values. :)
const charWidths = [
    3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 4, 4, 7, 14, 9, 12, 12, 4, 5, 5, 10, 8,
    4, 8, 4, 7, 9, 7, 9, 8, 8, 8, 9, 7, 9, 9, 4, 5, 7, 9, 7, 9, 14, 9, 8, 8, 8, 7, 7, 9, 8, 6, 8, 8, 7, 10, 9, 9, 8, 9, 8, 8, 6, 9, 8, 10,
    8, 8, 8, 6, 7, 6, 9, 10, 5, 8, 8, 7, 8, 8, 7, 8, 8, 4, 7, 7, 4, 10, 8, 8, 8, 8, 6, 8, 6, 8, 8, 9, 8, 8, 8, 6, 4, 6, 12, 3, 10, 3, 3, 3,
    3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 4, 8, 11, 8, 8, 4, 8, 7, 12, 6, 7, 9, 5, 12, 5,
    6, 10, 6, 6, 6, 8, 8, 4, 5, 5, 6, 7, 11, 11, 11, 9, 9, 9, 9, 9, 9, 9, 13, 8, 8, 8, 8, 8, 4, 4, 5, 4, 8, 9, 9, 9, 9, 9, 9, 8, 10, 9, 9,
    9, 9, 8, 8, 8, 8, 8, 8, 8, 8, 8, 13, 6, 8, 8, 8, 8, 4, 4, 5, 4, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8,
];

/** How wide the client draws a line in a font, its `<...>` tags left out. */
export const textWidth = (text: string, font?: number | string): number => {
    const selectedFont = getFont(font);
    return [...text.replace(/<[^<>]*>/g, '')].reduce((width, char) => width + selectedFont.getCharWidth(char), 0);
};

// TODO refactor a bit
export function wrapText(text: string, maxWidth: number, font?: number | string): string[] {
    const lines: string[] = [];
    const selectedFont = getFont(font);
    const colorQueue: string[] = [];
    const decorationQueue: string[] = [];
    const remainingText = text.split('').reverse();
    let currentLine = '';
    let currentWidth = 0;
    let currentTagIndex = -1;

    while (remainingText.length > 0) {
        const char = remainingText.pop();

        let hidden = false;
        let rendered = true;

        switch (char) {
            case '<':
                hidden = true;
                currentTagIndex = currentLine.length + 1;
                break;
            case '>':
                if (currentTagIndex === -1) {
                    // No tag is open: a sign like any other, which the client draws as one
                    break;
                }
                hidden = true;
                const currentTag = currentLine.substring(currentTagIndex, currentLine.length);
                currentTagIndex = -1;
                const isClosing = currentTag.charAt(0) === '/';
                const type = getStylingType(currentTag);
                if (type === TextDecoration.Decoration) {
                    if (!isClosing) {
                        decorationQueue.push(currentTag);
                    } else {
                        decorationQueue.pop();
                    }
                } else {
                    if (!isClosing) {
                        colorQueue.push(currentTag);
                    } else {
                        colorQueue.pop();
                    }
                }
                break;
            case '@':
                break;
            case '\n':
                hidden = true;
                currentWidth = maxWidth;
                rendered = false;
                break;
            case ' ':
                // None begins a line. Inside one two stay two, as the game draws them (Oltfw1gvWjQ, March 2013, 8:27)
                if (currentWidth === 0) {
                    hidden = true;
                    rendered = false;
                }
                break;
            default:
                break;
        }
        if (rendered) {
            currentLine += char;
        }
        if (!hidden && currentTagIndex == -1 && char !== undefined) {
            const charWidth = selectedFont.getCharWidth(char);
            currentWidth += charWidth;
        }

        if (currentWidth >= maxWidth) {
            // Break at the last space, the whole word moving on; the tags still open at the break are worked out from
            // the text the line keeps. (Breaking at a tag after the last space, as this once did, popped a colour that
            // a closing </col> had popped already, so a red name followed by a full stop started the next line with
            // an unmatched </col>, on which the client's text drawing threw and stopped drawing.)
            const breakAt = char !== '\n' ? currentLine.lastIndexOf(' ') : -1;
            let lineToPush = currentLine;
            let remainder = '';
            if (breakAt !== -1) {
                lineToPush = currentLine.substring(0, breakAt);
                remainder = currentLine.substring(breakAt);
            }
            const open = openTagsIn(lineToPush);
            colorQueue.splice(0, colorQueue.length, ...open.colors);
            decorationQueue.splice(0, decorationQueue.length, ...open.decorations);

            decorationQueue
                .slice(0)
                .reverse()
                .map(tag => (lineToPush += `</${tag.split('=')[0]}>`));
            colorQueue
                .slice(0)
                .reverse()
                .map(tag => (lineToPush += `</${tag.split('=')[0]}>`));
            lines.push(lineToPush.trim());
            currentLine = '';
            decorationQueue.slice(0).map(tag => (currentLine += `<${tag}>`));
            colorQueue.slice(0).map(tag => (currentLine += `<${tag}>`));
            remainingText.push(...remainder.split('').reverse());
            currentWidth = 0;
        }
    }
    if (currentLine !== '\n') {
        lines.push(currentLine);
    }

    // logger.info('split lines: ' + lines)
    return lines;
}

const VALID_CHARS = [
    '_',
    'a',
    'b',
    'c',
    'd',
    'e',
    'f',
    'g',
    'h',
    'i',
    'j',
    'k',
    'l',
    'm',
    'n',
    'o',
    'p',
    'q',
    'r',
    's',
    't',
    'u',
    'v',
    'w',
    'x',
    'y',
    'z',
    '0',
    '1',
    '2',
    '3',
    '4',
    '5',
    '6',
    '7',
    '8',
    '9',
    '!',
    '@',
    '#',
    '$',
    '%',
    '^',
    '&',
    '*',
    '(',
    ')',
    '-',
    '+',
    '=',
    ':',
    ';',
    '.',
    '>',
    '<',
    ',',
    '"',
    '[',
    ']',
    '|',
    '?',
    '/',
    '`',
];

/** The name a client packs into a long, 37 to a character: exact to its full twelve, which a number's 53 bits are not. */
export function longToString(nameLong: bigint): string {
    let name = '';
    for (let left = nameLong; left > 0n; left /= 37n) {
        name = VALID_CHARS[Number(left % 37n)] + name;
    }
    return name;
}

export function stringToLong(s: string): bigint {
    let l: bigint = BigInt(0);

    for (let i = 0; i < s.length && i < 12; i++) {
        const c = s.charAt(i);
        const cc = s.charCodeAt(i);
        l *= BigInt(37);
        if (c >= 'A' && c <= 'Z') l += BigInt(1 + cc - 65);
        else if (c >= 'a' && c <= 'z') l += BigInt(1 + cc - 97);
        else if (c >= '0' && c <= '9') l += BigInt(27 + cc - 48);
    }
    while (l % BigInt(37) == BigInt(0) && l != BigInt(0)) l /= BigInt(37);
    return l;
}

export const colorText = (s: string, hexColor: number): string => `<col=${hexToHexString(hexColor)}>${s}</col>`;

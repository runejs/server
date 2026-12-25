import { wrapText } from '@engine/util/strings';

/** `q8_full`, the font of every dialogue interface. */
const DIALOGUE_FONT = 'q8_full';
/**
 * How wide a line may run, in pixels: wider than the interfaces' own lines (350 and 441), over whose edges the client draws.
 * Lost City 377 has 380 beside a chathead or an item and 470 without one, and its lines may be exactly that wide. All 37
 * spoken lines read off a video of April 2007 break where these break them (research/TUTORIAL-2006.md).
 */
const LINE_WIDTH = { ACTOR: 381, TEXT: 471 };

/**
 * Wraps dialogue text into multiple lines.
 * @param text - The text to wrap.
 * @param type - 'ACTOR' if the widget has a chat-head or an item sprite on the left, 'TEXT' if the dialogue is text only
 */
export function wrapDialogueText(text: string, type: 'ACTOR' | 'TEXT'): string[] {
    return wrapText(text, LINE_WIDTH[type], DIALOGUE_FONT);
}

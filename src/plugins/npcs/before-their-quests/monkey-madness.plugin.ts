import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { plainTalk } from '../talk/plain-talk';

/**
 * Daero in the Grand Tree, to somebody who is not as far as him in Monkey Madness: OSRS's Transcript:Daero. The box is nobody's guess: it gives no words of his.
 *
 * UNVERIFIED (MF-188): that the box is of 2006. A film of 2006 of Daero clicked would settle it.
 */
export default {
    pluginId: 'rs:before_monkey_madness',
    hooks: [plainTalk('rs:daero', [text => `Daero seems like he is enjoying himself too much to talk.`])],
} satisfies ContentPlugin;

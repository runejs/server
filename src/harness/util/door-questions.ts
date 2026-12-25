import { currentSeed, rollAlways, seedRandom } from '@engine/util/rng';
import { QUESTIONS, type Question } from '@plugins/world/stronghold/questions';
import type { Lockstep } from '../time';
import type { Conversation } from './conversation';

/** A roll of the middle: no door lets by whoever it ought to ask, as one in twenty does. */
const ASKS = 0.5;

/** A test in which every door that may ask a question asks one. */
export const whereDoorsAsk =
    <T extends unknown[]>(test: (...args: T) => Promise<void>) =>
    async (...args: T): Promise<void> => {
        const seed = currentSeed()!;
        rollAlways(ASKS);
        try {
            await test(...args);
        } finally {
            seedRandom(seed);
        }
    };

/** The question a door of the Stronghold of Security puts, once it is on the screen. */
export const asked = async (chat: Conversation): Promise<Question> => {
    await chat.until('To pass you must answer me this:');
    const shown = (await chat.text()).join(' ');
    const question = QUESTIONS.find(({ ask }) => shown.includes(ask));
    if (!question) {
        throw new Error(`No question of the doors reads "${shown}".`);
    }
    return question;
};

/** Answers it rightly or wrongly, up to the door's reply. */
export const answer = async (chat: Conversation, time: Lockstep, { choices }: Question, rightly: boolean): Promise<void> => {
    const { say, reply } = choices.find(({ passes }) => (passes === true) === rightly)!;
    await time.advance(1);
    await chat.click('Click here to continue');
    await chat.until(say);
    await time.advance(1);
    await chat.click(say);
    await chat.until(reply);
    await time.advance(1);
};

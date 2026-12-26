import type { PlayerChannel, WidgetView } from '../player';
import type { Lockstep } from '../time';

/**
 * Reading and driving NPC conversations through the client's chatbox, the way a player does: read what the chatbox
 * shows, click "Click here to continue", click an option by its text.
 */
export class Conversation {
    public constructor(
        private readonly player: PlayerChannel,
        private readonly time: Lockstep,
    ) {}

    /** The visible chatbox widgets that carry text, top to bottom as they read: child order is not reading order. */
    public async widgets(): Promise<WidgetView[]> {
        return ((await this.player.interfaces()).widgets.chatbox ?? [])
            .filter(widget => widget.text && widget.visible)
            .sort((a, b) => a.y - b.y || a.x - b.x);
    }

    public async text(): Promise<string[]> {
        return (await this.widgets()).map(widget => widget.text!);
    }

    /** Advances until the chatbox shows the text (wrapped over lines or not), and returns what it shows. */
    public async until(text: string, maxTicks = 10): Promise<string[]> {
        for (let tick = 0; tick < maxTicks; tick++) {
            const shown = await this.text();
            if (shown.includes(text) || shown.join(' ').includes(text)) {
                return shown;
            }
            await this.time.advance(1);
        }
        throw new Error(`the chatbox never showed "${text}"; it shows ${JSON.stringify(await this.text())}`);
    }

    /** Clicks the chatbox line with exactly this text, and lets a tick pass. */
    public async click(text: string): Promise<void> {
        const widget = (await this.widgets()).find(candidate => candidate.text === text);
        if (!widget) {
            throw new Error(`no "${text}" in the chatbox; it shows ${JSON.stringify(await this.text())}`);
        }
        await this.player.click(widget.ref);
        await this.time.advance(1);
    }

    /** Clicks a line of a page that has only just come: it can be clicked once the client has drawn it, a tick on. */
    public async answer(text: string): Promise<void> {
        await this.time.advance(1);
        await this.click(text);
    }

    /**
     * Plays a conversation through: clicks continue whenever it is offered, picks each of `choices` in order when it
     * appears as an option, and returns everything the chatbox showed once it closes. Fails when the conversation
     * offers options none of which is the next choice, or never closes.
     */
    public async through(choices: string[], maxSteps = 60): Promise<string[]> {
        const remaining = [...choices];
        const seen: string[] = [];
        let quiet = 0;
        let previous = '';
        for (let step = 0; step < maxSteps; step++) {
            const shown = await this.text();
            // A chatbox that has just changed is not clickable until the client has drawn it once more.
            const current = JSON.stringify(shown);
            if (current !== previous) {
                previous = current;
                if (shown.length > 0) {
                    await this.time.advance(1);
                    continue;
                }
            }
            if (shown.length === 0) {
                if (remaining.length === 0 && seen.length > 0 && ++quiet >= 2) {
                    return seen;
                }
                await this.time.advance(1);
                continue;
            }
            quiet = 0;
            seen.push(...shown.filter(line => !seen.includes(line)));

            const next = remaining[0];
            // Or a menu with a title of its own: a quest offered
            const isOffered = !!next && shown.includes(next) && !shown.includes('Click here to continue');
            if (isOffered || shown.includes('Select an Option')) {
                if (!next || !shown.includes(next)) {
                    throw new Error(`options ${JSON.stringify(shown)} do not offer the next choice ${JSON.stringify(next ?? null)}`);
                }
                remaining.shift();
                await this.click(next);
                previous = '';
            } else if (shown.includes('Click here to continue')) {
                await this.click('Click here to continue');
                previous = '';
            } else {
                await this.time.advance(1);
            }
        }
        throw new Error(
            `the conversation did not end; choices left ${JSON.stringify(remaining)}; it shows ${JSON.stringify(await this.text())}`,
        );
    }
}

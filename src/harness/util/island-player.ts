import { widgets } from '@engine/config/config-handler';
import { tutorialStep } from '@plugins/tutorial-island/progress';
import type { EntityView, PlayerChannel } from '../player';
import type { Scene } from '../scene';
import { talkThrough } from '../talk';
import type { Lockstep } from '../time';
import { clickInView } from './click-in-view';

const INVENTORY = 3;
const MAGIC = 6;
const WIND_STRIKE = 0;
/** Terrova's floor, and the middle of the railing the chickens are cast at over: brick walls shut in the rest of the cage. */
const BY_THE_CAGE = [3140, 3088] as const;
const OVER_THE_RAILING = { x: 3139, y: 3092 };
const TRIES = 6;
const PROGRESS_VARP = 406;
/** Under the message, in the chatbox. */
const CONTINUE = { x: 256, y: 417 };

/** Plays Tutorial Island as a player does: by what is on the screen, one click after another. */
export class IslandPlayer {
    public constructor(
        private readonly scene: Scene,
        public readonly client: PlayerChannel,
        private readonly time: Lockstep,
    ) {}

    public get self() {
        return this.scene.world.findPlayer(this.scene.username)!;
    }

    public get step(): number | undefined {
        return tutorialStep(this.self);
    }

    /** What the tutorial's box says, or whatever lies over it. */
    public async instructions(): Promise<string> {
        return ((await this.client.interfaces()).widgets.dialogue ?? [])
            .filter(widget => widget.text && !widget.hidden)
            .map(widget => widget.text)
            .join(' ');
    }

    /** How many segments of the progress bar are lit. */
    public async progress(): Promise<number> {
        return (await this.client.varp(PROGRESS_VARP)).value - 1;
    }

    /** The side tabs there are, by their place. */
    public async tabs(): Promise<number[]> {
        const { interfaces } = await this.client.interfaces();
        return interfaces.tabs.flatMap((widget, tab) => (widget === -1 ? [] : [tab]));
    }

    /** The nearest thing of a name, or of an object id, to the player or to a place. */
    public async find(what: string | number, near: { x: number; y: number } = this.self.position): Promise<EntityView> {
        const far = ({ at }: EntityView): number => Math.hypot(at.x - near.x, at.y - near.y);
        const [nearest] = (await this.client.look(18)).entities
            .filter(entity => (typeof what === 'string' ? entity.name === what : entity.type === 'object' && entity.id === what))
            .sort((a, b) => far(a) - far(b));
        if (!nearest) {
            throw new Error(`No ${what} in sight of ${this.self.position.x},${this.self.position.y}`);
        }
        return nearest;
    }

    /** Clicks something and plays through what is said, once the player has got there. */
    public async click(what: string | number, option: string, choices: string[] = [], ticks = 120): Promise<string> {
        await clickInView(this.client, this.time, (await this.find(what)).ref, option);
        return talkThrough(this.client, this.time, choices, ticks);
    }

    public talk(npc: string, choices: string[] = []): Promise<string> {
        return this.click(npc, 'Talk-to', choices);
    }

    /** Uses something held on something else held, or on something in sight. */
    public async use(item: string, on: { item: string } | { object: number }): Promise<void> {
        await this.readMessage();
        await this.client.openTab(INVENTORY);
        await this.time.advance(1);
        await this.client.click(this.slot(item), 'Use');
        const ref = 'item' in on ? this.slot(on.item) : (await this.find(on.object)).ref;
        await clickInView(this.client, this.time, ref, 'Use');
    }

    public async wield(item: string): Promise<void> {
        await this.readMessage();
        await this.client.openTab(INVENTORY);
        await this.time.advance(1);
        await this.client.click(this.slot(item), 'Wield');
        await this.time.advance(2);
    }

    /** Opens a tab as it flashes; the client tells of the click as it redraws the tabs, a tick or two on. */
    public async openTab(tab: number): Promise<void> {
        await this.readMessage();
        await this.client.openTab(tab);
        await this.time.advance(4);
    }

    /**
     * Casts Wind Strike at a caged chicken until the lesson goes on to `step`. One behind a wall is out of reach, as the player is
     * told: they come back and try the one nearest the railing again.
     */
    public async castAtChicken(step: number): Promise<void> {
        for (let tries = 0; tries < TRIES && this.step !== step; tries++) {
            await this.walk([...BY_THE_CAGE]);
            await this.openTab(MAGIC);
            await this.client.click(`widget:${(widgets.standardSpellbookTab << 16) | WIND_STRIKE}`);
            await clickInView(this.client, this.time, (await this.find('Chicken', OVER_THE_RAILING)).ref, 'Cast');
            for (let tick = 0; tick < 8 && this.step !== step; tick++) {
                await this.time.advance(1);
            }
        }
        await this.until(() => this.step === step, 1, 'the spell');
    }

    /** Walks to each tile in turn. */
    public async walk(...tiles: [x: number, y: number][]): Promise<void> {
        for (const [x, y] of tiles) {
            await this.client.walkTo(x, y);
            await this.until(() => this.self.position.x === x && this.self.position.y === y, 60, `the player at ${x},${y}`);
        }
    }

    public async until(done: () => boolean, ticks: number, what: string): Promise<void> {
        for (let tick = 0; tick < ticks && !done(); tick++) {
            await this.time.advance(1);
        }
        if (!done()) {
            const { x, y } = this.self.position;
            throw new Error(`Not in ${ticks} ticks: ${what} (at ${x},${y}, step ${this.step})`);
        }
    }

    /**
     * Presses where a game message says "Click to continue", as it does over the tutorial's box: the first press anywhere
     * only takes it away, and the harness's menu clicks are not presses.
     */
    private async readMessage(): Promise<void> {
        // The mouse goes there first: the client clicks what it was last over
        await this.client.menuAt(CONTINUE.x, CONTINUE.y);
        await this.client.press(CONTINUE.x, CONTINUE.y);
        await this.time.advance(1);
    }

    public held(item: string): number {
        return this.self.inventory.amount(item);
    }

    private slot(item: string): string {
        return `item:${this.self.inventory.findIndex(item)}`;
    }
}

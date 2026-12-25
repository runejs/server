import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { combatStateOf, hitpointsOf, isDying, stillInTheFight } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import type { EntityView, PlayerChannel } from '../player';
import type { Scene } from '../scene';
import { dialogueLine } from '../talk';
import type { Lockstep } from '../time';

const MAGIC_TAB = 6;
const VARROCK_TELEPORT = 'widget:' + ((192 << 16) | 12);
/** More than the longest a character without a connection is kept (LINK_DEAD_TICKS). */
const KEPT_AT_MOST = 110;

/** What the Varrock Teleport spell takes, a few times over. */
export const teleportRunes = () => [
    { itemId: gameId('rs:law_rune'), amount: 9 },
    { itemId: gameId('rs:air_rune'), amount: 27 },
    { itemId: gameId('rs:fire_rune'), amount: 9 },
];
export const VARROCK = { x: 3213, y: 3424 };
export const LUMBRIDGE = { x: 3222, y: 3218 };

/** How the player stands, once whatever cut their fight short is over. */
export interface Stands {
    x: number;
    y: number;
    level: number;
    /** In the world everybody shares, not in a copy left behind. */
    shared: boolean;
    /** Held by a cutscene, an encounter or anything else. */
    held: boolean;
    /** Who still fights them. */
    foes: string[];
}

/**
 * A fighter whose fight is cut short, in each of the ways a player's can be: the scene's second player, as only the second client can
 * be lost and opened again. The first player stands by.
 */
export class Fighter {
    public constructor(
        private readonly scene: Scene,
        private readonly time: Lockstep,
        public channel: PlayerChannel,
    ) {}

    public get online(): Player | null {
        return this.scene.world.findPlayer(this.scene.secondUsername);
    }

    public get player(): Player {
        return this.online!;
    }

    public stands(): Stands {
        const { player } = this;
        const { x, y, level } = player.position;
        const foes = this.scene.world.npcList
            .filter((npc): npc is Npc => !!npc?.exists && !isDying(npc) && combatStateOf(npc).target === player)
            .map(npc => npc.key);
        const shared = player.instance.instanceId === this.scene.world.globalInstance.instanceId;
        return { x, y, level, shared, held: player.lock.locked, foes };
    }

    /** Casts Varrock Teleport from the spellbook, with runes for it whatever a death has cost them, and waits for where it leaves them. */
    public async teleports(): Promise<void> {
        const { player } = this;
        for (const rune of teleportRunes()) {
            if (!player.inventory.has(rune.itemId)) {
                player.giveItem(rune);
            }
        }
        const from = player.position.copy();
        await this.channel.openTab(MAGIC_TAB);
        await this.time.advance(1);
        await this.channel.click(VARROCK_TELEPORT);
        await this.time.advance(8);
        if (this.player.position.withinInteractionDistance(from, 8)) {
            throw new Error('The teleport never took them away.');
        }
    }

    /**
     * Until somebody has struck at them: before the first blow a player is in no fight yet, whoever is after them, and one who shuts the
     * window then is gone at once.
     */
    public async isStruckAt(): Promise<void> {
        for (let tick = 0; tick < 40 && !stillInTheFight(this.player); tick++) {
            this.heal();
            await this.time.advance(1);
        }
        if (!stillInTheFight(this.player)) {
            throw new Error('Nobody struck at the player.');
        }
    }

    /** Taken out of the world at once, as by a stop of the server; their client goes with it. */
    public async isTakenOut(): Promise<void> {
        this.player.logout();
        this.scene.loseSecondClient(this.time, 'killed');
        await this.time.advance(1);
    }

    /** The window is shut; the server hears of it in its own time. */
    public async shutsTheWindow(): Promise<void> {
        const { player } = this;
        this.scene.loseSecondClient(this.time, 'killed');
        for (let wait = 0; wait < 500 && !player.linkDead && this.online === player; wait++) {
            await new Promise(resolve => setTimeout(resolve, 10));
        }
    }

    /** Until the character left behind by a shut window has gone too; how many ticks that took. */
    public async untilGone(): Promise<number> {
        let ticks = 0;
        for (; ticks < KEPT_AT_MOST && this.online; ticks++) {
            await this.time.advance(1);
        }
        return ticks;
    }

    /** Logs in again with a new client. */
    public async comesBack(): Promise<void> {
        this.channel = await this.scene.openSecondClient(this.time);
        await this.time.advance(2);
    }

    /** Killed, and back where the dead come back. */
    public async dies(): Promise<void> {
        const { player } = this;
        dealDamage(player, { damage: hitpointsOf(player) });
        await this.time.advance(10);
    }

    /** Finds an object or NPC the client can click, turning the camera and waiting for whoever wanders. */
    public async inReach(option: string, wanted: (entity: EntityView) => boolean): Promise<string> {
        for (let tries = 0; tries < 24; tries++) {
            const found = (await this.channel.look(12)).entities.find(wanted);
            const menu = found ? await this.channel.menuFor(found.ref).catch(() => null) : null;
            if (found && menu?.menu.some(row => row.option.startsWith(option))) {
                return found.ref;
            }
            await this.channel.camera('left', 20);
            await this.time.advance(1);
        }
        throw new Error(`Nothing to ${option} came within reach.`);
    }

    /** Clicks an option of an object or NPC, once it is in reach. */
    public async clicks(option: string, wanted: (entity: EntityView) => boolean): Promise<void> {
        await this.channel.click(await this.inReach(option, wanted), option);
    }

    /** Clicks a conversation on, picking `choices` where they are offered, only until `done`: the box then up is left there. */
    public async talksUntil(done: () => boolean, choices: string[] = []): Promise<void> {
        const wanted = [...choices];
        for (let tick = 0, previous = ''; tick < 120 && !done(); tick++) {
            const shown = await this.channel.interfaces();
            const text = JSON.stringify(shown.widgets);
            const choice = wanted.map(line => dialogueLine(shown, line)).find(Boolean);
            const next = choice ?? dialogueLine(shown, 'Click here to continue');
            // A box that has just changed is clicked only once drawn again, and one that is clicked not again until it is answered
            const click = next && text === previous;
            if (click) {
                await this.channel.click(next.ref);
                // Picked once: the player then says it, in a line that is not to be clicked
                if (choice) {
                    wanted.splice(wanted.indexOf(choice.text!), 1);
                }
            }
            previous = click ? '' : text;
            await this.time.advance(1);
        }
        if (!done()) {
            throw new Error('The conversation never came that far.');
        }
    }

    /** Whole again: the fights here are about how they end, not about who is stronger. */
    public heal(): void {
        const { hitpoints } = this.player.skills;
        this.player.skills.setHitpoints(hitpoints.levelForExp);
    }
}

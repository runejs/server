import type { RunnableHooks } from '@engine/action/action-pipeline';
import npcPipe from '@engine/action/pipe/npc-interaction.action';
import type { NpcDetails } from '@engine/config/npc-config';
import { Shop } from '@engine/config/shop-config';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';

/** What a shopkeeper's option is called in the 435 cache: Trade nearly always, and Buy, Shop, Trade-with and the like. */
export const isTrade = (option: string): boolean => /^(trade|buy|shop)(-(?!pass$|plank$)|$)/i.test(option);

/** What an option on an NPC opens: the shops' keys, and what stopped it, if anything did. */
export interface Opened {
    shops: string[];
    failure?: string;
}

/** How long an option may take to open a shop, in milliseconds: one that talks first waits for a click that never comes. */
const PATIENCE = 50;

/** Something that has every property and does nothing: whatever a handler asks of a player beside what is given. */
const anything = (given: object = {}): unknown =>
    new Proxy(() => undefined, {
        get: (target, name) => {
            if (name in given) {
                return Reflect.get(given, name);
            }
            if (name === Symbol.toPrimitive) {
                return () => 0;
            }
            // No promise and no list, or awaiting it or walking through it would never end
            return name === 'then' || typeof name === 'symbol' ? undefined : anything();
        },
        apply: () => anything(),
    });

/**
 * Clicks an option for a player with `quests` done (new to every quest by default), through the engine's own pipe and the hooks' own handlers, and notes the
 * shops opened. Nothing is sent and no one is in the world: the player is a stand-in.
 */
export const shopsOpenedBy = async (npc: NpcDetails, shown: NpcDetails, option: string, quests: string[] = []): Promise<Opened> => {
    const shops = new Set<string>();
    let run: (() => unknown) | undefined;
    const player = anything({
        username: 'shops-register',
        metadata: {},
        savedMetadata: {},
        quests: quests.map(questId => ({ questId, complete: true, progress: 'complete' })),
        delayManager: { isDelayed: () => false },
        sendMessage: () => undefined,
        getMorphedNpcDetails: () => (shown.key === npc.key ? null : shown),
        interact: (interaction: { run: () => unknown }) => {
            run = interaction.run;
        },
    }) as Player;
    const position = new Position(0, 0, 0);
    const target = anything({ key: npc.key, name: npc.name, id: npc.gameId, position });

    const { open } = Shop.prototype;
    Shop.prototype.open = function () {
        shops.add(this.key);
    };
    let failure: string | undefined;
    try {
        const direct = (await npcPipe[1](player, target, position, option)) as RunnableHooks | null | undefined;
        const running = direct
            ? (direct.hooks ?? []).map(({ handler }: { handler?: (action: unknown) => unknown }) => handler?.(direct.action))
            : [run?.()];
        await Promise.race([Promise.all(running), new Promise(resolve => setTimeout(resolve, PATIENCE))]);
    } catch (error) {
        failure = error instanceof Error ? error.message : String(error);
    } finally {
        Shop.prototype.open = open;
    }
    return { shops: [...shops], ...(failure && !shops.size ? { failure } : {}) };
};

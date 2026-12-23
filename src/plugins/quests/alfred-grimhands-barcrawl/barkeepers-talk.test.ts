import { PlayerQuest } from '@engine/config/quest-config';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { BARS, CARD, QUEST_ID, Stage, blankCard, sign } from './stages';

/**
 * What the ten barkeepers who offer the barcrawl say to a player who is not on it: exactly what they say with no barcrawl on the
 * server. Every way through each talk is played, down every choice, with what is sold, paid and told at its end.
 */
const BARKEEPERS: [plugin: string, npcKey: string][] = [
    ['varrock/blue-moon-inn', 'rs:blue_moon_inn_bartender'],
    ['varrock/jolly-boar-bartender', 'rs:bartender'],
    ['karamja/brimhaven-bartender', 'rs:bartender:735'],
    ['seers-village/foresters-arms-bartender', 'rs:bartender:737'],
    ['ardougne/flying-horse-bartender', 'rs:bartender:738'],
    ['yanille/dragon-inn-bartender', 'rs:bartender:739'],
    ['karamja/zambo', 'rs:zambo'],
    ['falador/rising-sun', 'rs:kaylee'],
    ['port-sarim/rusty-anchor-bartender', 'rs:rusty_anchor_bartender'],
    ['gnome-stronghold/grand-tree-barman', 'rs:barman:849'],
];

const NPCS = '../../npcs';

/** The talk being played: the choices still to make, what has been said and done, and how many choices the last menu had. */
let choices: number[] = [];
let heard: string[] = [];
let undecided = 0;

const isAction = (step: unknown): step is { type: string; execute: () => void } =>
    typeof step === 'object' && step !== null && (step as { type?: string }).type === 'execute';

/** Plays a talk's tree as the chatbox would, taking the next of `choices` at each menu; false once none is left to take. */
const play = (tree: unknown[]): boolean => {
    for (const step of tree) {
        if (isAction(step)) {
            step.execute();
            continue;
        }
        const speaker = String(step)
            .split('=>')[0]
            .replace(/[()\s]/g, '');
        const said = (step as (speaker: string) => unknown[])(speaker);
        if (speaker !== 'options') {
            heard.push(`${speaker}: ${JSON.stringify(said)}`);
            continue;
        }
        const labels = said.filter((_, index) => index % 2 === 0);
        heard.push(`menu: ${labels.join(' / ')}`);
        const choice = choices.shift();
        if (choice === undefined) {
            undecided = labels.length;
            return false;
        }
        return play(said[choice * 2 + 1] as unknown[]);
    }
    return true;
};

jest.mock('@engine/world/actor/dialogue', () => ({
    ...jest.requireActual('@engine/world/actor/dialogue'),
    dialogue: async (_participants: unknown, tree: unknown[]) => play(tree),
}));

interface Visitor {
    coins: number;
    carries: string[];
    barcrawl: number | 'complete';
    signedBy: 'nobody' | 'all';
}

const NOT_ON_IT: Record<string, Visitor> = {
    'a player who has never heard of it': { coins: 1000, carries: [], barcrawl: 0, signedBy: 'nobody' },
    'one without a coin': { coins: 0, carries: [], barcrawl: 0, signedBy: 'nobody' },
    'one with an empty glass and a cocktail': {
        coins: 1000,
        carries: ['rs:beer_glass', 'rs:fruit_blast'],
        barcrawl: 0,
        signedBy: 'nobody',
    },
    'one who has lost the card': { coins: 1000, carries: [], barcrawl: Stage.started, signedBy: 'nobody' },
    'one every bar has signed for': { coins: 1000, carries: [CARD], barcrawl: Stage.started, signedBy: 'all' },
    'one who has done it, with a card left over': { coins: 1000, carries: [CARD], barcrawl: 'complete', signedBy: 'all' },
};

const visitor = ({ coins, carries, barcrawl, signedBy }: Visitor): Player => {
    const { gameId } = jest.requireActual<typeof import('@engine/config/item-keys')>('@engine/config/item-keys');
    const quests = new Map<string, PlayerQuest>();
    const getQuest = (id: string) => quests.get(id) ?? quests.set(id, new PlayerQuest(id)).get(id)!;
    getQuest(QUEST_ID).progress = barcrawl;
    getQuest(QUEST_ID).complete = barcrawl === 'complete';
    const held = new Map([[gameId('rs:coins'), coins], ...carries.map((key): [number, number] => [gameId(key), 1])]);
    const amount = (item: string | number) => held.get(typeof item === 'number' ? item : gameId(item)) ?? 0;
    const player = {
        getQuest,
        position: { copy: () => null },
        inventory: {
            has: (item: string | number) => amount(item) > 0,
            amount,
            hasSpace: () => true,
            findIndex: (item: string | number) => (amount(item) > 0 ? 0 : -1),
        },
        interfaceState: { closeAllSlots: () => undefined },
        giveItem: (item: unknown) => heard.push(`given ${JSON.stringify(item)}`),
        sendMessage: (text: string) => heard.push(`told ${text}`),
    } as unknown as Player;
    blankCard(player);
    if (signedBy === 'all') {
        BARS.forEach(bar => sign(player, bar));
    }
    return player;
};

jest.mock('@plugins/travel/fare', () => {
    const { gameId } = jest.requireActual('@engine/config/item-keys');
    return {
        coinsHeld: (player: Player) => player.inventory.amount(gameId('rs:coins')),
        payCoins: (_player: Player, amount: number) => heard.push(`paid ${amount}`),
        takeItems: (_player: Player, item: number, amount: number) => {
            heard.push(`took ${amount} of ${item}`);
            return amount;
        },
    };
});
jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/config-handler'),
    findShop: (key: string) => ({ open: () => heard.push(`opened ${key}`) }),
}));

type Hook = { type: string; npcs: string | string[]; options?: string; handler: (action: unknown) => unknown };

/** A barkeeper's talk with these choices taken: all that came of it. */
const oneWay = async (talk: Hook, npcKey: string, who: Visitor, path: number[]): Promise<string[]> => {
    [choices, heard, undecided] = [[...path], [], 0];
    const npc = { key: npcKey, name: 'the barkeeper' } as Npc;
    await talk.handler({ player: visitor(who), npc, option: 'talk-to', fallback: false });
    return heard;
};

/** Every way through it. */
const everyWayThrough = async (talk: Hook, npcKey: string, who: Visitor): Promise<string[]> => {
    const ways: string[] = [];
    const toTry: number[][] = [[]];
    for (let path = toTry.shift(); path; path = toTry.shift()) {
        const taken = path;
        ways.push(`${taken.join('.')} | ${(await oneWay(talk, npcKey, who, taken)).join(' | ')}`);
        toTry.push(...Array.from({ length: undecided }, (_, choice) => [...taken, choice]));
    }
    return ways;
};

/** The barkeepers' talks with the barcrawl's plugin loaded beside them, or without it: nothing is shared between the two. */
const talks = (withBarcrawl: boolean): Hook[] => {
    let found: Hook[] = [];
    jest.isolateModules(() => {
        if (withBarcrawl) {
            require('./alfred-grimhands-barcrawl.plugin');
        }
        found = BARKEEPERS.map(([plugin, npcKey]) =>
            (require(`${NPCS}/${plugin}.plugin`).default.hooks as Hook[]).find(
                hook => hook.type === 'npc_interaction' && hook.options === 'talk-to' && [hook.npcs].flat().includes(npcKey),
            ),
        ) as Hook[];
    });
    return found;
};
describe("the barkeepers' own talk beside the barcrawl", () => {
    const beside = talks(true);
    const without = talks(false);

    describe.each(BARKEEPERS.map(([plugin, npcKey], index) => ({ plugin, npcKey, index })))('$plugin', ({ npcKey, index }) => {
        it.each(Object.entries(NOT_ON_IT))('is to the letter what it was, for %s', async (_who, who) => {
            const before = await everyWayThrough(without[index], npcKey, who);
            expect(before.length).toBeGreaterThan(2);
            expect(await everyWayThrough(beside[index], npcKey, who)).toEqual(before);
        });

        it('has one choice more for a player on it', async () => {
            const who: Visitor = { coins: 1000, carries: [CARD], barcrawl: Stage.started, signedBy: 'nobody' };
            const menu = async (talk: Hook) => (await oneWay(talk, npcKey, who, [])).at(-1)!;
            expect(await menu(without[index])).not.toMatch(/barcrawl/i);
            expect((await menu(beside[index])).match(/barcrawl/gi)).toHaveLength(1);
        });
    });
});

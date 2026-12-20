import { PlayerQuest } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import plugin from './alfred-grimhands-barcrawl.plugin';
import { cardLines } from './card';
import { PASS } from '@engine/action/hook/action-hook';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { barcrawlFirst } from './pub';
import { DRINKS, drinkDamage } from './drinks';
import { BARS, CARD, QUEST_ID, Stage, allSigned, blankCard, hasSigned, offersBarcrawl, sign, signedBars } from './stages';

const playerWith = (progress: number | 'complete', carrying: string[] = []): Player => {
    const quest = new PlayerQuest(QUEST_ID);
    quest.progress = progress;
    quest.complete = progress === 'complete';
    return {
        getQuest: () => quest,
        inventory: { has: (key: string) => carrying.includes(key) },
    } as unknown as Player;
};

describe("Alfred Grimhand's Barcrawl", () => {
    it('is a miniquest: no quest-tab line, no points, no completion scroll', () => {
        const [quest] = plugin.quests;
        expect(quest.questTabId).toBeUndefined();
        expect(quest.points).toBe(0);
        expect(quest.onComplete.questCompleteWidget).toBeUndefined();
    });

    describe('the card', () => {
        it('is signed bar by bar, each once, in the card’s order', () => {
            const player = playerWith(Stage.started, [CARD]);
            blankCard(player);
            sign(player, 'rustyAnchor');
            sign(player, 'blueMoon');
            sign(player, 'blueMoon');
            expect(signedBars(player.getQuest(QUEST_ID).metadata)).toEqual(['blueMoon', 'rustyAnchor']);
            expect(hasSigned(player, 'blueMoon')).toBe(true);
            expect(hasSigned(player, 'jollyBoar')).toBe(false);
        });

        it('is done when all ten bars have signed', () => {
            expect(allSigned({ signed: BARS.slice(1) })).toBe(false);
            expect(allSigned({ signed: [...BARS] })).toBe(true);
        });

        it('reads each bar completed or not, as 2004scape’s scroll does', () => {
            const lines = cardLines({ signed: ['blurberry'] });
            expect(lines).toHaveLength(12);
            expect(lines[0]).toBe('@blu@The Official Alfred Grimhand Barcrawl!');
            expect(lines[2]).toBe('@red@BlueMoon Inn - Not Completed...');
            expect(lines[3]).toBe("@gre@Blurberry's Bar - Completed!");
            expect(lines[11]).toBe('@red@Rusty Anchor Inn - Not Completed...');
        });
    });

    describe('a barkeeper offers the barcrawl’s drink', () => {
        it('to a player under way with the card, until the bar has signed', () => {
            const player = playerWith(Stage.started, [CARD]);
            blankCard(player);
            expect(offersBarcrawl(player, 'dragonInn')).toBe(true);
            sign(player, 'dragonInn');
            expect(offersBarcrawl(player, 'dragonInn')).toBe(false);
        });

        it('not without the card, nor before the guard gave one, nor after the barcrawl is done', () => {
            expect(offersBarcrawl(playerWith(Stage.started), 'karamjaSpirits')).toBe(false);
            expect(offersBarcrawl(playerWith(Stage.notStarted, [CARD]), 'blueMoon')).toBe(false);
            expect(offersBarcrawl(playerWith('complete', [CARD]), 'blueMoon')).toBe(false);
        });
    });

    describe('the drinks', () => {
        it('cost what 2004scape’s barkeepers ask', () => {
            const prices = Object.fromEntries(BARS.map(bar => [bar, DRINKS[bar].price]));
            expect(prices).toEqual({
                blueMoon: 50,
                blurberry: 10,
                deadMansChest: 15,
                dragonInn: 12,
                flyingHorse: 8,
                forestersArms: 18,
                jollyBoar: 10,
                karamjaSpirits: 7,
                risingSun: 70,
                rustyAnchor: 8,
            });
        });

        it('each sign the card once, for their own bar', () => {
            for (const bar of BARS) {
                expect(DRINKS[bar].bar).toBe(bar);
                expect(DRINKS[bar].drinking.filter(step => 'sign' in step)).toHaveLength(1);
            }
        });

        it('hurt by a share of the hitpoints the player has, rounded down', () => {
            expect(drinkDamage(99, 25)).toBe(24);
            expect(drinkDamage(10, 3)).toBe(0);
            expect(drinkDamage(40, 5)).toBe(2);
        });
    });

    it('passes a player Blurberry has no drink for to whoever else answers, and with nobody behind gives the ordinary answer', () => {
        const hook = barcrawlFirst('rs:blurberry', BARS[0]);
        const messages: string[] = [];
        const player = { ...playerWith(0), sendMessage: (text: string) => messages.push(text) } as unknown as Player;
        const action = (fallback: boolean) => ({ player, npc: { name: 'Blurberry' }, fallback }) as unknown as NpcInteractionAction;
        expect(hook.handler!(action(true))).toBe(PASS);
        expect(messages).toEqual([]);
        expect(hook.handler!(action(false))).toBeUndefined();
        expect(messages).toEqual(['Blurberry is not interested in talking.']);
    });
});

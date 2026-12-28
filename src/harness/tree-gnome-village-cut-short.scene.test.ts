import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import {
    AMULET,
    MONTAI,
    ORBS,
    QUEST_ID,
    Stage,
    WARLORD,
    isFriendOfGnomes,
    orbsAreBack,
    stageOf,
} from '@plugins/quests/tree-gnome-village/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { Walker } from './util/walker/walker';

/** Tree Gnome Village where something goes otherwise: a full pack, orbs lost, the thanks walked away from; and Montai's catapult, for everybody. */
describe('Tree Gnome Village, cut short', () => {
    const PLAY = 600_000;
    const BY_BOLREN = { x: 2541, y: 3169 };
    const KING = 'King Bolren';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    /** The second player, whose client can be lost and opened again. */
    let hero: Fighter;
    const said = (lines: string[]): string => lines.join(' / ');
    /** The walker knows no way by the loose railing: up to it, and through, either way. */
    const throughRailing = async (way: 'in' | 'out') => {
        await walker.go(2515, way === 'in' ? 3160 : 3161);
        await walker.use('Loose Railing', 'Squeeze-through', { near: { x: 2515, y: 3161 } });
        expect(walker.at.y).toBe(way === 'in' ? 3161 : 3160);
    };
    const one = (key: string) => ({ itemId: gameId(key), amount: 1 });

    beforeAll(async () => {
        scene = await Scene.create({ seed: 113, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: BY_BOLREN,
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 },
            settings: { runEnabled: true, autoRetaliateEnabled: true },
            equipment: { main_hand: one('rs:abyssal_whip'), torso: one('rs:rune_platebody'), legs: one('rs:rune_platelegs') },
            inventory: Array.from({ length: 28 }, () => one('rs:logs')),
        });
        scene.placeSecondPlayer({ at: { x: 2541, y: 3170 }, skills: { attack: 60, hitpoints: 60 } });
        const begun = await scene.begin();
        ({ player, time } = begun);
        walker = new Walker(scene, player, time);
        hero = new Fighter(scene, time, begun.second!);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'puts the orbs under a player whose pack is full, and gives them again once they are lost',
        async () => {
            walker.me.setQuestProgress(QUEST_ID, Stage.returnedOrb);
            await throughRailing('out');
            await walker.go(2457, 3299, 3);
            await walker.fight('Khazard warlord');
            expect(said(await walker.outcome())).toContain('You search his satchel and find the orbs of protection.');
            expect([walker.count(ORBS), stageOf(walker.me)]).toEqual([0, Stage.beatWarlord]);
            walker.me.removeFirstItem(gameId('rs:logs'));
            await walker.take(ORBS, 10);
            expect(walker.count(ORBS)).toBe(1);
            walker.me.removeFirstItem(gameId(ORBS));
            for (let wait = 0; wait < 320 && !scene.world.findNpcsByKey(WARLORD).some(({ exists }) => exists); wait++) {
                await walker.step();
            }
            await walker.fight('Khazard warlord');
            await walker.outcome();
            expect(walker.count(ORBS)).toBe(1);
        },
        PLAY,
    );

    it(
        'has done the quest for whoever walks off from the thanks',
        async () => {
            await walker.go(2504, 3194, 1);
            await walker.talk('Elkoy', ['Yes please.']);
            await throughRailing('in');
            await walker.go(BY_BOLREN.x, BY_BOLREN.y, 1);
            // The orbs are taken as the tree has them, and the thanks begin: gone from them a tick later
            const { interfaceState } = walker.me;
            const takes = walker.me.removeFirstItem.bind(walker.me);
            walker.me.removeFirstItem = item => {
                const slot = takes(item);
                if (item === gameId(ORBS)) {
                    void scene.world.ticks(1).then(() => interfaceState.closeAllSlots());
                }
                return slot;
            };
            const heard = said(await walker.talk(KING));
            expect(heard).not.toContain('Thank you King Bolren.');
            await walker.step(3);
            expect(isFriendOfGnomes(walker.me)).toBe(true);
        },
        PLAY,
    );

    it(
        'thanks whoever left the world in the midst of it, when they are back',
        async () => {
            const { player: him } = hero;
            him.setQuestProgress(QUEST_ID, Stage.beatWarlord);
            him.giveItem(one(ORBS));
            him.teleport(new Position(BY_BOLREN.x, BY_BOLREN.y, 0));
            await time.advance(2);
            const readsUntil = async (last: string) => {
                await hero.clicks('Talk-to', ({ type, name }) => type === 'npc' && name === KING);
                const talk = new Conversation(hero.channel, time);
                const box = async () => (await talk.text()).join(' ');
                for (let step = 0; step < 160 && !(await box()).includes(last); step++) {
                    await talk.click('Click here to continue').catch(() => time.advance(1));
                }
                expect(await box()).toContain(last);
                return talk;
            };
            await readsUntil('come to rest gently');
            await hero.isTakenOut();
            await hero.comesBack();
            const held = () => hero.player.inventory.amount(gameId(ORBS));
            expect([stageOf(hero.player), orbsAreBack(hero.player), held(), hero.player.lock.locked]).toEqual([
                Stage.beatWarlord,
                true,
                0,
                false,
            ]);
            await readsUntil('come to rest gently');
            hero.player.interfaceState.closeAllSlots();
            await time.advance(3);
            expect([isFriendOfGnomes(hero.player), hero.player.inventory.amount(gameId(AMULET))]).toEqual([true, 1]);
        },
        PLAY,
    );

    it(
        'has the catapult throw every ten ticks, and its stone seen where it lands',
        async () => {
            const [montai] = scene.world.findNpcsByKey(MONTAI);
            await walker.closeScreen();
            await throughRailing('out');
            await walker.go(2526, 3216, 3);
            expect(montai.exists).toBe(true);
            const { outgoingPackets, tickQueue } = walker.me;
            const throws: number[] = [];
            const lands: { tick: number; x: number; y: number }[] = [];
            const sends = outgoingPackets.sendProjectile.bind(outgoingPackets);
            outgoingPackets.sendProjectile = (...shot: Parameters<typeof sends>) => {
                if (shot[3] === 70) {
                    throws.push(tickQueue.currentTick);
                }
                sends(...shot);
            };
            const shows = outgoingPackets.sendStationaryGraphic.bind(outgoingPackets);
            outgoingPackets.sendStationaryGraphic = (at, id, height, delay) => {
                if (id === 71) {
                    lands.push({ tick: tickQueue.currentTick, x: at.x, y: at.y });
                }
                shows(at, id, height, delay);
            };
            await walker.step(45);
            const gaps = throws.slice(1).map((tick, nth) => tick - throws[nth]);
            expect(throws.length).toBeGreaterThan(2);
            expect(gaps.every(gap => gap === 10)).toBe(true);
            expect(lands.length).toBeGreaterThan(1);
            expect(lands.every(({ x, y }) => x >= 2518 && x <= 2528 && y >= 3233 && y <= 3243)).toBe(true);
        },
        PLAY,
    );
});

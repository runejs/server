import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { BLASTS, type CrestState } from '@plugins/quests/family-crest/stages';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack, lyingAbout } from './util/full-pack';

/**
 * Family Crest cut short: a player gone at every stage, with levers half pulled and blasts half done, and in the middle of the last talk; a pack
 * without room; each thing lost and had again; and two players in the mine and at Chronozon at once.
 * plans/server/review/family-crest-should-be-so.md, L1 to L5 and 28.
 */
describe('Family Crest, cut short', () => {
    const QUEST = 'rs:family_crest';
    const CONTINUE = 'Click here to continue';
    const INVENTORY_TAB = 3;
    const PLAY = 600_000;
    type Tile = { x: number; y: number; level?: number };

    const BY_DIMINTHEIS: Tile = { x: 3279, y: 3403 };
    const BY_CALEB: Tile = { x: 2819, y: 3450 };
    const BY_AVAN: Tile = { x: 3295, y: 3284 };
    const BY_CHRONOZON: Tile = { x: 3087, y: 9934 };
    const BY_LEVER: Tile = { x: 2722, y: 9709 };
    const LEVER: Tile = { x: 2722, y: 9710 };
    const NORTH_DOOR: Tile = { x: 2723, y: 9711 };
    const Id = { leverDown: 2421, leverUp: 2422 } as const;

    /** What the quest holds of somebody at each stage. */
    const WAY: [QuestKey, Partial<CrestState>][] = [
        ...([0, 1, 2, 3, 4, 5, 6] as const).map((stage): [QuestKey, Partial<CrestState>] => [stage, {}]),
        [7, { northUp: true, southUp: true }],
        [8, { northUp: true, northRoomUp: true }],
        [9, {}],
        [10, { blasts: ['wind', 'fire'] }],
        ['complete', { gauntlets: 'chaos' }],
    ];

    let scene: Scene;
    let time: Lockstep;
    let other: PlayerChannel;
    let hero: Fighter;

    const them = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string, who = hero.player) => who.inventory.amount(gameId(key));
    const stage = (who = hero.player) => who.getQuest(QUEST).progress;
    const state = (who = hero.player) => who.getQuest(QUEST).metadata as Partial<CrestState>;
    const set = (progress: QuestKey, metadata: Partial<CrestState> = {}, who = hero.player) => {
        Object.assign(who.getQuest(QUEST), {
            progress,
            complete: progress === 'complete',
            metadata: { piecesAreRight: true, ...metadata },
        });
        who.sendQuestVarps(QUEST);
    };
    const carry = (...items: string[]) => {
        hero.player.inventory.clear();
        items.forEach(item => hero.player.giveItem(item));
    };
    const puts = async (who: Player, { x, y, level = 0 }: Tile) => {
        who.teleport(new Position(x, y, level));
        await time.advance(3);
    };
    const objectAt =
        ({ x, y }: Tile) =>
        ({ type, at, name }: EntityView) =>
            type === 'object' && !!name && at.x === x && at.y === y;
    const called =
        (wanted: string) =>
        ({ name }: EntityView) =>
            name === wanted;
    const until = async (done: () => boolean, most = 40) => {
        for (let wait = 0; wait < most && !done(); wait++) {
            await time.advance(1);
        }
        expect(done()).toBe(true);
    };
    /** Reads on, picking each choice as it is offered, until the box says this. */
    const readsTo = async (text: string, choices: string[] = []) => {
        const talk = new Conversation(hero.channel, time);
        const left = [...choices];
        for (let step = 0; step < 60; step++) {
            const shown = await talk.text();
            if (shown.join(' ').includes(text)) {
                return;
            }
            const next = left.length > 0 && shown.includes(left[0]) ? left.shift()! : shown.includes(CONTINUE) ? CONTINUE : null;
            if (next) {
                await talk.click(next).catch(() => time.advance(1));
            } else {
                await time.advance(1);
            }
        }
        throw new Error(`never got to "${text}"; the box says ${JSON.stringify(await talk.text())}`);
    };
    const readsOut = async () => {
        await new Conversation(hero.channel, time).click(CONTINUE).catch(() => undefined);
        await time.advance(1);
    };
    const leavesAndComesBack = async () => {
        await hero.isTakenOut();
        await hero.comesBack();
        expect(hero.stands().held).toBe(false);
    };
    const told = (who: Player): string[] => {
        const lines: string[] = [];
        const { sendMessage } = who;
        who.sendMessage = ((line: string, ...rest: []) => {
            lines.push(String(line));
            return sendMessage.call(who, line, ...rest);
        }) as never;
        return lines;
    };
    const leverSeen = async (channel: PlayerChannel) => (await channel.look(8)).entities.find(objectAt(LEVER))?.id;
    const chronozon = () => scene.world.npcList.find(npc => npc?.exists && npc.key === 'rs:chronozon')!;
    /** Strikes at him, a hitpoint from his end, until it is done. */
    const strikes = async (done: () => boolean) => {
        const demon = chronozon();
        for (let turn = 0; turn < 150 && !done(); turn++) {
            hero.heal();
            if (demon.exists && demon.skills.hitpoints.level > 1) {
                setHitpoints(demon, 1);
            }
            if (!hero.player.interaction.active) {
                await hero.clicks('Attack', called('Chronozon')).catch(() => undefined);
            }
            await time.advance(1);
        }
        expect(done()).toBe(true);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 149, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const skills = { attack: 99, strength: 99, defence: 99, hitpoints: 99, magic: 60 };
        const settings = { autoRetaliateEnabled: false };
        const equipment = { main_hand: gameId('rs:rune_scimitar') };
        scene.placePlayer({ at: { x: 3278, y: 3402 }, skills, settings, equipment });
        scene.placeSecondPlayer({ at: { ...BY_DIMINTHEIS }, skills, settings, equipment });
        const begun = await scene.begin();
        ({ time, player: other } = begun);
        hero = new Fighter(scene, time, begun.second!);
        // The spiders by Chronozon's lair would take his fights for themselves
        for (const spider of scene.world.npcList.filter(npc => npc?.exists && npc.key === 'rs:poison_spider')) {
            spider.despawn();
        }
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is as it was at every stage for who logs in again',
        async () => {
            for (const [progress, metadata] of WAY) {
                set(progress, metadata);
                await time.advance(1);
                const before = { stage: stage(), state: { ...state() }, varp: (await hero.channel.varp(148)).value };
                await leavesAndComesBack();
                expect({ stage: stage(), state: { ...state() }, varp: (await hero.channel.varp(148)).value }).toEqual(before);
            }
        },
        PLAY,
    );

    it(
        'keeps the crest for who walks off or is gone while Dimintheis gives his thanks',
        async () => {
            set(10);
            carry('rs:family_crest');
            await puts(hero.player, BY_DIMINTHEIS);
            await hero.clicks('Talk-to', called('Dimintheis'));
            await readsTo('You are truly a hero in every sense');
            await leavesAndComesBack();
            expect([stage(), held('rs:family_crest'), held('rs:steel_gauntlets')]).toEqual([10, 1, 0]);
            await hero.clicks('Talk-to', called('Dimintheis'));
            await readsTo('They can also be granted extra powers.');
            await readsOut();
            await until(() => stage() === 'complete');
            expect([held('rs:family_crest'), held('rs:steel_gauntlets')]).toEqual([0, 1]);
            hero.player.interfaceState.closeAllSlots();
        },
        PLAY,
    );

    it(
        'turns a lever for everybody and lets it fall back, while each player keeps their own setting for the doors',
        async () => {
            const FALLS_BACK_AFTER = 500;
            set(7, { southUp: true });
            set(7, { southUp: true }, them());
            await puts(them(), { ...BY_LEVER, x: BY_LEVER.x - 1 });
            await puts(hero.player, BY_LEVER);
            await hero.clicks('Pull', objectAt(LEVER));
            await until(() => state().northUp === true);
            const pulled = scene.world.currentTick;
            await time.advance(1);
            expect([await leverSeen(hero.channel), await leverSeen(other)]).toEqual([Id.leverUp, Id.leverUp]);
            expect(state(them()).northUp).toBeUndefined();

            // The door asks for it down: it is, for the one who has not touched it
            const lines = told(hero.player);
            await hero.clicks('Open', objectAt(NORTH_DOOR));
            await until(() => lines.includes('This door is locked.'));
            const { ref } = (await other.look(8)).entities.find(objectAt(NORTH_DOOR))!;
            await other.click(ref, 'Open');
            await until(() => them().position.y > LEVER.y);
            await puts(them(), { ...BY_LEVER, x: BY_LEVER.x - 1 });

            while (scene.world.currentTick < pulled + FALLS_BACK_AFTER - 3) {
                await time.advance(1);
            }
            expect(await leverSeen(hero.channel)).toBe(Id.leverUp);
            await time.advance(6);
            expect([await leverSeen(hero.channel), await leverSeen(other)]).toEqual([Id.leverDown, Id.leverDown]);
            expect(state().northUp).toBe(true);

            // It was up for them all along, and is put up once more before it can be let down
            lines.splice(0);
            await leavesAndComesBack();
            const after = told(hero.player);
            await hero.clicks('Pull', objectAt(LEVER));
            await until(() => after.includes('The lever is now up.'));
            await time.advance(1);
            await hero.clicks('Pull', objectAt(LEVER));
            await until(() => after.includes('The lever is now down.'));
            await time.advance(1);
            expect([state().northUp, await leverSeen(hero.channel)]).toEqual([false, Id.leverDown]);
        },
        PLAY,
    );

    it(
        'has each piece that was lost to be had again, the crest whole too, and loses none for a full pack',
        async () => {
            for (const [before, progress] of ([5, 10] as const).entries()) {
                set(progress);
                fillPack(hero.player);
                await puts(hero.player, BY_CALEB);
                await hero.clicks('Talk-to', called('Caleb'));
                await readsTo('I suggest you be less careless', ['I have lost the piece you gave me.']);
                // The one of the time before lies there still
                expect(lyingAbout(hero.player, 'rs:crest_part:780')).toBe(before + 1);
                await readsOut();
                await puts(hero.player, BY_DIMINTHEIS);
            }
            await puts(hero.player, BY_AVAN);
            await hero.clicks('Talk-to', called('Man'));
            await readsTo('In hindsight, it seems I was right.', ['I have lost the fragment you gave me.']);
            await readsOut();
            await until(() => atFeet(hero.player, 'rs:crest_part') === 1);

            // Banked, it is not lost
            hero.player.inventory.clear();
            hero.player.bank.add({ itemId: gameId('rs:family_crest'), amount: 1 });
            await hero.clicks('Talk-to', called('Man'));
            await readsTo("I hope you succeed for my father's sake.");
            await readsOut();
            hero.player.bank.clear();

            // Two are not enough, and three are
            const lines = told(hero.player);
            carry('rs:crest_part', 'rs:crest_part:780');
            await hero.channel.openTab(INVENTORY_TAB);
            await time.advance(1);
            const joins = async () => {
                const slot = (key: string) => `item:${hero.player.inventory.findIndex(gameId(key))}`;
                await hero.channel.click(slot('rs:crest_part'), 'Use');
                await time.advance(1);
                const row = (await hero.channel.menuFor(slot('rs:crest_part:780'))).menu.find(({ option }) => option.startsWith('Use'))!;
                await hero.channel.click(slot('rs:crest_part:780'), row.option);
                await time.advance(3);
            };
            await joins();
            expect(lines).toContain('You still need one more piece of the crest.');
            hero.player.giveItem('rs:crest_part:781');
            await time.advance(1);
            await joins();
            expect(held('rs:family_crest')).toBe(1);
        },
        PLAY,
    );

    it(
        'puts the pieces right of who had them while the brothers handed out each other’s, once, and neither brother gives another',
        async () => {
            const [calebs, avans] = ['rs:crest_part:780', 'rs:crest_part'];
            const pieces = () => [held(calebs), held(avans), ...[calebs, avans].map(key => hero.player.bank.amount(gameId(key)))];
            hero.player.bank.clear();
            // Caleb's, as it was handed out then, in the pack
            set(5, { piecesAreRight: false });
            carry(avans);
            await leavesAndComesBack();
            expect(pieces()).toEqual([1, 0, 0, 0]);
            await puts(hero.player, BY_CALEB);
            await hero.clicks('Talk-to', called('Caleb'));
            await readsTo('Then why are you wasting your time here?');
            await readsOut();
            // Avan's in the bank beside it; and a second login changes nothing
            set(9, { piecesAreRight: false });
            carry(avans);
            hero.player.bank.add({ itemId: gameId(calebs), amount: 1 });
            for (let logins = 0; logins < 2; logins++) {
                await leavesAndComesBack();
                expect(pieces()).toEqual([1, 0, 0, 1]);
            }
            await puts(hero.player, BY_AVAN);
            await hero.clicks('Talk-to', called('Man'));
            await readsTo("I hope you succeed for my father's sake.");
            await readsOut();
            hero.player.bank.clear();
        },
        PLAY,
    );

    it(
        'has Chronozon ask for the blasts of whoever strikes the last blow, and leave the piece again to who lost it',
        async () => {
            set(10);
            set(10, { blasts: [...BLASTS] }, them());
            carry();
            await puts(hero.player, BY_CHRONOZON);
            const lines = told(hero.player);
            await strikes(() => lines.includes('Chronozon regenerates...'));
            const demon = chronozon();
            expect(demon.skills.hitpoints.level).toBe(maxHitpointsOf(demon));
            await leavesAndComesBack();
            expect(state().blasts ?? []).toEqual([]);

            for (let lost = 0; lost < 2; lost++) {
                set(10, { blasts: [...BLASTS] });
                const at = chronozon();
                const lies = () =>
                    [at.position].some(
                        tile =>
                            !!hero.player.instance
                                .getTileModifications(tile)
                                .mods.worldItems.find(item => item.itemId === gameId('rs:crest_part:781')),
                    );
                await strikes(() => !at.exists || lies());
                expect(lies()).toBe(true);
                // Where nobody takes it up it is gone, and he is there again
                await until(() => (!!chronozon() && chronozon() !== at) || (at.exists && at.skills.hitpoints.level > 1), 400);
            }
        },
        PLAY,
    );

    it(
        'keeps the gauntlets for whoever has no room for them, and gives them once there is',
        async () => {
            set('complete', { gauntlets: 'chaos' });
            fillPack(hero.player);
            await puts(hero.player, BY_DIMINTHEIS);
            await hero.clicks('Talk-to', called('Dimintheis'));
            await readsTo('Clear some space and you can have them back.');
            await readsOut();
            carry();
            await hero.clicks('Talk-to', called('Dimintheis'));
            await readsTo('Here you go.', ['Yes please.']);
            await readsOut();
            expect([held('rs:chaos_gauntlets'), held('rs:steel_gauntlets')]).toEqual([1, 0]);
        },
        PLAY,
    );
});

import { findItem, findQuest } from '@engine/config/config-handler';
import { equipmentIndex } from '@engine/config/item-config';
import { questMap } from '@engine/plugins/loader';
import type { Player } from '@engine/world/actor/player/player';
import type { Quest } from '@engine/world/actor/player/quest';
import { Position } from '@engine/world/position';
import { PLAYER_DEATH_ANIMATION, PLAYER_RESPAWN } from '@plugins/combat/core/death';
import { dealDamage } from '@plugins/combat/core/hits';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';

const FENKENSTRAIN = 'rs:creature_of_fenkenstrain';
const id = (key: string) => findItem(key)!.gameId;

/**
 * The Werewolf agility course under Canifis, a lap as OSRS was recorded running it: the trapdoor (Creature of
 * Fenkenstrain and a ring of charos), the stepping stones and the Agility Boss's stick, the hurdles, the pipe, the
 * skull slope, the deathslide, and the stick handed in for the lap's bonus.
 */
describe('the Werewolf agility course', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;
    const self = () => scene.world.findPlayer(scene.username)!;
    const xp = () => self().skills.agility.exp;
    const where = () => `${self().position.x},${self().position.y},${self().position.level}`;
    const put = async (x: number, y: number, level = 0) => {
        self().teleport(new Position(x, y, level));
        for (let tick = 0; tick < 12; tick++) {
            await time.advance(1);
            const seen = (await player.look(0)).self;
            if (seen.position.x === x && seen.position.y === y && seen.level === level) {
                break;
            }
        }
        await time.advance(2);
    };
    const object = async (objectId: number, x: number, y: number) => {
        const found = (await player.look(15)).entities.find(e => e.type === 'object' && e.id === objectId && e.at.x === x && e.at.y === y);
        if (!found) {
            throw new Error(`no object ${objectId} at ${x},${y} in view from ${where()}`);
        }
        return found.ref;
    };
    /** From `from`, uses the object at `tile` and waits for the player at `to`; the XP it paid. */
    const cross = async (from: [number, number], objectId: number, tile: [number, number], option: string, to: [number, number]) => {
        await put(...from);
        const before = xp();
        await clickInView(player, time, await object(objectId, ...tile), option);
        for (let tick = 0; tick < 25 && where() !== `${to[0]},${to[1]},0`; tick++) {
            await time.advance(1);
        }
        expect([where(), objectId]).toEqual([`${to[0]},${to[1]},0`, objectId]);
        await time.advance(5);
        return xp() - before;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 93 });
        scene.placePlayer({
            at: { x: 3543, y: 3464 },
            skills: { agility: 60, hitpoints: 99 },
            quests: { [FENKENSTRAIN]: 'complete' },
            equipment: { head: id('rs:bronze_med_helm') },
        });
        ({ player, time } = await scene.begin());
        chat = new Conversation(player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        delete questMap[FENKENSTRAIN];
        await scene.destroy();
    });

    it('opens the trapdoor for anyone, as recorded: its line, the open trapdoor and trapdoor_open', async () => {
        const sounds: number[] = [];
        await clickInView(player, time, await object(5131, 3543, 3462), 'Open');
        for (let tick = 0; tick < 8; tick++) {
            for (const o of (await time.advance(1)).observations) {
                if (o.type === 'message.PlaySound') {
                    sounds.push((o as { soundId?: number }).soundId ?? -1);
                }
            }
        }
        expect((await player.look(0)).chat.map(line => line.text)).toContain('The trapdoor opens...');
        expect(sounds).toContain(91);
        expect(await object(5132, 3543, 3462)).toBeDefined();
    });

    it('lets anyone down while Creature of Fenkenstrain is not on the server, and up again', async () => {
        expect(findQuest(FENKENSTRAIN)).toBeNull();
        const done = self().quests;
        self().quests = done.filter(({ questId }) => questId !== FENKENSTRAIN);
        await clickInView(player, time, await object(5132, 3543, 3462), 'Climb-down');
        await chat.until('Good luck down there, my friend.');
        await time.advance(1);
        await chat.click('Click here to continue');
        await time.advance(3);
        expect(where()).toBe('3549,9865,0');
        const ladder = (await player.look(6)).entities.find(e => e.type === 'object' && e.name === 'Ladder')!;
        await clickInView(player, time, ladder.ref, 'Climb-up');
        await time.advance(5);
        expect(where()).toBe('3543,3461,0');
        self().quests = done;
    });

    it("turns a human away on Climb-down, in the guard's words, once the quest is on the server", async () => {
        questMap[FENKENSTRAIN] = { id: FENKENSTRAIN } as Quest;
        await clickInView(player, time, await object(5132, 3543, 3462), 'Climb-down');
        await chat.until("You can't go down there, human.");
        await time.advance(1);
        await chat.click('Click here to continue');
        await time.advance(2);
        expect(self().position.y).toBeLessThan(4000);
    });

    it('has the guard tell a human nothing, and a werewolf of the courses', async () => {
        // The guard by the trapdoor (the cache spells his option Talk-To), not the town's other werewolves
        const guard = async () => {
            const found = (await player.look(6)).entities.find(
                e => e.type === 'npc' && e.name === 'Werewolf' && e.options.some(option => /^talk-to$/i.test(option ?? '')),
            )!;
            return { ref: found.ref, option: found.options.find(option => /^talk-to$/i.test(option ?? ''))! };
        };
        let talk = await guard();
        await clickInView(player, time, talk.ref, talk.option);
        expect((await chat.through([])).join(' ')).toContain("No, human - it's werewolves only.");
        self().equipment.set(equipmentIndex('ring'), { itemId: id('rs:ring_of_charos'), amount: 1 });
        talk = await guard();
        await clickInView(player, time, talk.ref, talk.option);
        expect((await chat.through([])).join(' ')).toContain('on the west side is a Level 60 Agility Course');
    });

    it('lets a werewolf down, the guard wishing them luck, the climb on "continue"', async () => {
        await clickInView(player, time, await object(5132, 3543, 3462), 'Climb-down');
        await chat.until('Good luck down there, my friend.');
        await time.advance(1);
        await chat.click('Click here to continue');
        for (let tick = 0; tick < 2 && where() !== '3549,9865,0'; tick++) {
            await time.advance(1);
        }
        expect(where()).toBe('3549,9865,0');
    });

    it('walks up to the first stone from the bank and jumps, and will not reach a stone further on', async () => {
        await put(3538, 9871);
        await clickInView(player, time, await object(5138, 3538, 9875), 'Jump-to');
        for (let tick = 0; tick < 8 && where() !== '3538,9875,0'; tick++) {
            await time.advance(1);
        }
        expect(where()).toBe('3538,9875,0');
        await put(3538, 9873);
        await clickInView(player, time, await object(5138, 3540, 9877), 'Jump-to');
        await time.advance(2);
        expect((await player.look(0)).chat.map(line => line.text)).toContain("You can't reach that from here.");
        expect(where()).not.toBe('3540,9877,0');
    });

    it('jumps the stepping stones, the first setting the Agility Boss throwing the stick', async () => {
        // The Agility Boss's throw flies as spot anim 338 (recorded), from 3540,9873 to the stick's tile past the pipe
        let thrown: { endX?: number; endY?: number } | undefined;
        const advance = time.advance.bind(time);
        time.advance = async (ticks?: number) => {
            const result = await advance(ticks);
            thrown ??= result.observations.find(o => o.type === 'message.CreateProjectile' && (o as { gfxId?: number }).gfxId === 338) as
                | typeof thrown
                | undefined;
            return result;
        };
        expect(await cross([3538, 9873], 5138, [3538, 9875], 'Jump-to', [3538, 9875])).toBeCloseTo(10);
        time.advance = advance;
        expect(thrown).toMatchObject({ endX: 3, endY: 38 });
        const stick = self().instance.getTileModifications(new Position(3543, 9911, 0)).mods.worldItems;
        expect(stick.some(item => item.itemId === id('rs:stick'))).toBe(true);
        for (const [from, tile] of [
            [
                [3538, 9875],
                [3538, 9877],
            ],
            [
                [3538, 9877],
                [3540, 9877],
            ],
        ] as [number, number][][]) {
            expect(await cross(from as [number, number], 5138, tile as [number, number], 'Jump-to', tile as [number, number])).toBeCloseTo(
                10,
            );
        }
    });

    it('jumps a hurdle', async () => {
        expect(await cross([3539, 9892], 5133, [3539, 9893], 'Jump', [3539, 9894])).toBeCloseTo(20);
    });

    it('squeezes through a pipe', async () => {
        expect(await cross([3541, 9904], 5152, [3541, 9905], 'Squeeze-through', [3541, 9910])).toBeCloseTo(15);
    });

    it('climbs the skull slope', async () => {
        expect(await cross([3532, 9910], 5136, [3532, 9910], 'Climb-up', [3530, 9910])).toBeCloseTo(25);
    });

    it('will not slide with headgear on, and slides by the teeth without it', async () => {
        await put(3529, 9911);
        await clickInView(player, time, await object(5139, 3528, 9911), 'Teeth-grip');
        await chat.until('You need to take your headgear off before you try the Deathslide');
        await time.advance(1);
        await chat.click('Click here to continue');
        self().equipment.remove(equipmentIndex('head'));
        const moved = jest.spyOn(self(), 'stopAnimation');
        expect(await cross([3529, 9911], 5139, [3528, 9911], 'Teeth-grip', [3529, 9873])).toBeCloseTo(200);
        // Off the line as they land, or they would hang on it for as long as it goes round: 80 ticks (OSRS recording 1858, t16005)
        expect(moved).toHaveBeenCalledTimes(1);
        moved.mockRestore();
    });

    it('hears the trainer by the ladder on every twelfth tick, of the stick and the bonus', async () => {
        await put(3533, 9865);
        const trainer = scene.world.npcList.find(npc => npc?.key === 'rs:agility_trainer:1664')!;
        const said: { tick: number; line: string }[] = [];
        const say = jest.spyOn(trainer, 'say').mockImplementation(line => void said.push({ tick: scene.world.currentTick, line }));
        await time.advance(12 * 20 + 1);
        say.mockRestore();
        expect(said).toHaveLength(20);
        expect(new Set(said.slice(1).map(({ tick }, i) => tick - said[i].tick))).toEqual(new Set([12]));
        expect(new Set(said.map(({ line }) => line))).toEqual(
            new Set([
                'Remember - no stick, no agility bonus!',
                "Bring me the stick when you've finished the course!",
                "Don't forget to give me the stick when you're done!",
            ]),
        );
    }, 60_000);

    it("hands an Agility Trainer the stick for the lap's 190", async () => {
        self().giveItem({ itemId: id('rs:stick'), amount: 1 });
        await put(3528, 9867);
        const trainer = (await player.look(6)).entities.find(
            e => e.type === 'npc' && e.name === 'Agility Trainer' && e.options.includes('Give-Stick'),
        )!;
        const before = xp();
        await clickInView(player, time, trainer.ref, 'Give-Stick');
        for (let tick = 0; tick < 6 && self().inventory.has(id('rs:stick')); tick++) {
            await time.advance(1);
        }
        // The message alone, as recorded: no dialogue
        expect((await player.look(0)).chat.map(line => line.text)).toContain('You give the stick to the werewolf.');
        expect((await player.look(0)).interfaces.chatbox).toBeNull();
        expect(xp() - before).toBeCloseTo(190);
        expect(self().inventory.has(id('rs:stick'))).toBe(false);
    });

    it('lets nobody die on the slide: they land, fall, and stay where they come back', async () => {
        await put(3529, 9911);
        await clickInView(player, time, await object(5139, 3528, 9911), 'Teeth-grip');
        for (let tick = 0; tick < 12 && self().position.y === 9911; tick++) {
            await time.advance(1);
        }
        expect(self().position.y).toBe(9905);
        const falls: string[] = [];
        const { playAnimation } = self();
        const played = jest.spyOn(self(), 'playAnimation').mockImplementation(function (this: Player, animation) {
            if ((typeof animation === 'object' ? animation?.id : animation) === PLAYER_DEATH_ANIMATION) {
                falls.push(where());
            }
            return playAnimation.call(this, animation);
        });
        // As poison would
        dealDamage(self(), { damage: 99, atOnce: true });
        const way: string[] = [];
        for (let tick = 0; tick < 30; tick++) {
            await time.advance(1);
            way.push(where());
        }
        played.mockRestore();
        // Not on the line, three ticks after the blow, but once, at the end of it
        expect(falls).toEqual([expect.stringMatching(/^352[89],9873,0$/)]);
        // Lying there for four; then where the dead come back, and nowhere else for the rest of it
        const landed = way.lastIndexOf(falls[0]);
        const after = new Set(way.slice(landed + 1));
        expect(after.size).toBe(1);
        expect([...after][0]).toBe([PLAYER_RESPAWN.x, PLAYER_RESPAWN.y, PLAYER_RESPAWN.level].join());
    }, 60_000);
});

import { findItem, soundId } from '@engine/config/config-handler';
import { equipmentIndices } from '@engine/config/item-config';
import { Skill } from '@engine/world/actor/skills';
import { turnClock } from '@engine/world/actor/tick-queue';
import * as chance from '@plugins/skills/mining/chance';
import { MINING_MESSAGES, MINING_SOUNDS, PROSPECT_MESSAGES } from '@plugins/skills/mining/mining.constants';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { trainedTo } from './util/trained-to';

/**
 * The mining review's findings, played through the client: a wielded pickaxe, the pace of the rolls per pickaxe, the
 * 435's own sounds (mine_quick on every tick of the action, mine with the ore), the lines, the second rock of a pair
 * emptying to rocks2 (452), an empty rock and prospecting, and the refusals in mesboxes.
 */
describe('mining, as the review checks it', () => {
    const AT = { x: 3222, y: 3218 };
    // The second rock of its pair
    const ADAMANTITE_2 = { id: 2105, at: { x: 3222, y: 3220 } };
    const TIN = { id: 2094, at: { x: 3220, y: 3218 } };
    const COAL = { id: 2096, at: { x: 3224, y: 3218 } };
    const ROCKS2 = 452;
    const BRONZE_PICKAXE = 1265;
    const RUNE_PICKAXE = 1275;
    const BRONZE_ANIMATION = 625;
    const RUNE_ANIMATION = 624;

    const SWING_SOUND = () => soundId(MINING_SOUNDS.SWING);
    const ORE_SOUND = () => soundId(MINING_SOUNDS.ORE);
    const PROSPECT_SOUND = () => soundId(MINING_SOUNDS.PROSPECT);
    const OSRS_SOUNDS = [3220, 3600, 2277];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    /** What the server sent the player, by its own tick: sounds, lines, animations. */
    const sent: Array<{ tick: number; kind: 'sound' | 'message' | 'animation'; value: number | string }> = [];
    const self = () => scene.world.findPlayer(scene.username)!;
    const ref = (rock: { id: number; at: { x: number; y: number } }) => `object:${rock.id}@${rock.at.x},${rock.at.y}`;
    const held = (key: string) => self().inventory.items.filter(item => item?.itemId === findItem(key)!.gameId).length;
    const ofType = (observations: Observation[], type: string) => observations.filter(o => o.type === type);
    /** Everything sent from the given count of entries on: `sentSince(sent.length)` taken before an action. */
    const sentSince = (count: number) => sent.slice(count);
    const ticksOf = (entries: typeof sent, kind: string, value: number | string) =>
        entries.filter(entry => entry.kind === kind && entry.value === value).map(entry => entry.tick);
    /** No gem, and the ore at the third roll: two that miss are what shows the pace, whatever the world's dice. Gives back what lets the rolls go. */
    const oreAtTheThirdRoll = () => {
        const gem = jest.spyOn(chance, 'rollForGem').mockReturnValue(false);
        const ore = jest.spyOn(chance, 'rollOre').mockReturnValue(true).mockReturnValueOnce(false).mockReturnValueOnce(false);
        return () => {
            gem.mockRestore();
            ore.mockRestore();
        };
    };
    const mesbox = async () =>
        ((await player.interfaces()).widgets.chatbox ?? [])
            .filter(widget => widget.visible && widget.text)
            .map(widget => widget.text)
            .join(' ');

    beforeAll(async () => {
        scene = await Scene.create({ seed: 106 });
        scene.placePlayer({ at: AT, skills: { mining: 70 }, equipment: { main_hand: BRONZE_PICKAXE } });
        scene.spawnObject({ id: ADAMANTITE_2.id, at: ADAMANTITE_2.at });
        scene.spawnObject({ id: TIN.id, at: TIN.at });
        scene.spawnObject({ id: COAL.id, at: COAL.at });
        ({ player, time } = await scene.begin());

        const packets = self().outgoingPackets;
        const playSound = packets.playSound.bind(packets);
        packets.playSound = (id: number, ...rest: [number?, number?]) => {
            sent.push({ tick: turnClock.tick, kind: 'sound', value: id });
            playSound(id, ...rest);
        };
        const chatboxMessage = packets.chatboxMessage.bind(packets);
        packets.chatboxMessage = (message: string) => {
            sent.push({ tick: turnClock.tick, kind: 'message', value: message });
            chatboxMessage(message);
        };
        const actor = self();
        const playAnimation = actor.playAnimation.bind(actor);
        actor.playAnimation = (animation: Parameters<typeof playAnimation>[0]) => {
            sent.push({
                tick: turnClock.tick,
                kind: 'animation',
                value: typeof animation === 'number' ? animation : (animation?.id ?? -1),
            });
            playAnimation(animation);
        };
        const stopAnimation = actor.stopAnimation.bind(actor);
        actor.stopAnimation = () => {
            sent.push({ tick: turnClock.tick, kind: 'animation', value: -1 });
            stopAnimation();
        };
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    describe('an adamantite rock with the bronze pickaxe wielded', () => {
        let observations: Observation[];
        let mined: boolean;
        let sentBefore: number;
        let swingTick: number;
        let oreTick: number;
        let afterwards: Array<number | null | undefined>;

        beforeAll(async () => {
            const letGo = oreAtTheThirdRoll();
            sentBefore = sent.length;
            await player.click(ref(ADAMANTITE_2), 'Mine');
            const until = await time.until({
                observation: 'inventory.gained',
                where: { id: findItem('rs:adamantite_ore')!.gameId },
                maxTicks: 600,
            });
            ({ observations, matched: mined } = until);
            letGo();
            await time.advance(2);
            observations = [...observations, ...(await time.advance(1)).observations];
            const log = sentSince(sentBefore);
            swingTick = ticksOf(log, 'message', MINING_MESSAGES.SWING)[0];
            oreTick = ticksOf(log, 'message', 'You manage to mine some adamantite.')[0];
            afterwards = (await player.look(3)).entities
                .filter(entity => entity.type === 'object' && entity.at.x === ADAMANTITE_2.at.x && entity.at.y === ADAMANTITE_2.at.y)
                .map(entity => entity.id);
        }, 180_000);

        it('mines with the pickaxe in hand, none in the inventory', () => {
            expect(self().inventory.items.some(item => item?.itemId === BRONZE_PICKAXE)).toBe(false);
            expect(mined).toBe(true);
        });

        it('swings two ticks after arriving, with the line and the bronze animation', () => {
            const arrival = Number(ofType(observations, 'self.moved')[0]?.tick);
            const swing = ofType(observations, 'message.ReceiveChatboxMessage').find(o => o.message === MINING_MESSAGES.SWING);
            expect(Number(swing?.tick)).toBe(arrival + 2);
            expect(ofType(observations, 'self.animation').map(o => Number(o.id))).toContain(BRONZE_ANIMATION);
        });

        it('rolls six ticks after the swing (seven after the op) and every eight after, the animation sent again on each', () => {
            const animations = ticksOf(sentSince(sentBefore), 'animation', BRONZE_ANIMATION);
            // The swing, and the three rolls
            expect(animations.map(tick => tick - swingTick)).toEqual([0, 6, 14, 22]);
            expect(animations.at(-1)).toBe(oreTick);
        });

        it('plays mine_quick on every tick from the one after the swing to the ore', () => {
            const quick = ticksOf(sentSince(sentBefore), 'sound', SWING_SOUND());
            expect(quick).toEqual(Array.from({ length: oreTick - swingTick }, (_, i) => swingTick + 1 + i));
            const heard = ofType(observations, 'message.PlaySound').filter(o => Number(o.soundId) === SWING_SOUND());
            expect(heard.length).toBe(quick.length);
        });

        it('plays mine with the ore, stops the animation, and says so', () => {
            const log = sentSince(sentBefore);
            expect(ticksOf(log, 'sound', ORE_SOUND())).toEqual([oreTick]);
            expect(ticksOf(log, 'animation', -1)).toEqual([oreTick]);
            expect(ofType(observations, 'message.PlaySound').map(o => Number(o.soundId))).toContain(ORE_SOUND());
            expect(ofType(observations, 'message.ReceiveChatboxMessage').map(o => o.message)).toContain(
                'You manage to mine some adamantite.',
            );
            expect(self().skills.get(Skill.MINING).exp - self().skills.getExpForLevel(70)).toBe(95);
        });

        it("plays none of OSRS's sounds, nor pillory_wrong", () => {
            const ids = ofType(observations, 'message.PlaySound').map(o => Number(o.soundId));
            for (const id of OSRS_SOUNDS) {
                expect(ids).not.toContain(id);
            }
        });

        it('empties the second rock of the pair to rocks2', () => {
            expect(afterwards).toContain(ROCKS2);
            expect(afterwards).not.toContain(451);
        });
    });

    describe('the empty rock', () => {
        it('has no ore, with the prospect sound', async () => {
            const sentBefore = sent.length;
            await player.click(`object:${ROCKS2}@${ADAMANTITE_2.at.x},${ADAMANTITE_2.at.y}`, 'Mine');
            const until = await time.until({
                observation: 'message.ReceiveChatboxMessage',
                where: { message: MINING_MESSAGES.EMPTY },
                maxTicks: 10,
            });
            expect(until.matched).toBe(true);
            const log = sentSince(sentBefore);
            expect(ticksOf(log, 'sound', PROSPECT_SOUND())).toEqual(ticksOf(log, 'message', MINING_MESSAGES.EMPTY));
        });

        it('prospects as empty, the sound a tick after the line and the answer two after that', async () => {
            const sentBefore = sent.length;
            await player.click(`object:${ROCKS2}@${ADAMANTITE_2.at.x},${ADAMANTITE_2.at.y}`, 'Prospect');
            const until = await time.until({
                observation: 'message.ReceiveChatboxMessage',
                where: { message: PROSPECT_MESSAGES.EMPTY },
                maxTicks: 10,
            });
            expect(until.matched).toBe(true);
            const log = sentSince(sentBefore);
            const [start] = ticksOf(log, 'message', PROSPECT_MESSAGES.START);
            expect(ticksOf(log, 'sound', PROSPECT_SOUND())).toEqual([start + 1]);
            expect(ticksOf(log, 'message', PROSPECT_MESSAGES.EMPTY)).toEqual([start + 3]);
        });
    });

    describe('a tin rock', () => {
        it('prospects as tin', async () => {
            await player.click(ref(TIN), 'Prospect');
            const until = await time.until({
                observation: 'message.ReceiveChatboxMessage',
                where: { message: 'This rock contains tin.' },
                maxTicks: 12,
            });
            expect(until.matched).toBe(true);
        });

        it('refuses without a pickaxe, in a mesbox', async () => {
            self().equipment.remove(equipmentIndices.main_hand);
            await player.click(ref(TIN), 'Mine');
            await time.advance(3);
            expect(await mesbox()).toContain(MINING_MESSAGES.NO_PICKAXE);
            expect(held('rs:tin_ore')).toBe(0);
        });

        it('refuses a full inventory in a mesbox, with the sound of a wrong answer (OSRS 1637 t4074)', async () => {
            self().inventory.add(BRONZE_PICKAXE);
            while (self().inventory.hasSpace()) {
                self().inventory.add(findItem('rs:copper_ore')!.gameId);
            }
            const sentBefore = sent.length;
            await player.click(ref(TIN), 'Mine');
            const { observations } = await time.advance(3);
            expect(await mesbox()).toContain('Your inventory is too full to hold any more tin.');
            expect(observations.filter(({ type }) => type === 'message.PlaySound').map(({ soundId }) => soundId)).toEqual([2277]);
            expect(sentSince(sentBefore).filter(entry => entry.kind === 'message')).toEqual([]);
        });
    });

    describe('a coal rock with a rune pickaxe', () => {
        let sentBefore: number;
        let mined: boolean;

        beforeAll(async () => {
            self().inventory.clear();
            self().inventory.add(RUNE_PICKAXE);
            trainedTo(self(), Skill.MINING, 41);
            await time.advance(1);
            sentBefore = sent.length;
            const letGo = oreAtTheThirdRoll();
            await player.click(ref(COAL), 'Mine');
            ({ matched: mined } = await time.until({
                observation: 'inventory.gained',
                where: { id: findItem('rs:coal')!.gameId },
                maxTicks: 200,
            }));
            letGo();
            await time.advance(1);
        }, 180_000);

        it('gets the coal', () => {
            expect(mined).toBe(true);
        });

        it('rolls a tick after the swing (two after the op) and every three after', () => {
            const log = sentSince(sentBefore);
            const [swing] = ticksOf(log, 'message', MINING_MESSAGES.SWING);
            const animations = ticksOf(log, 'animation', RUNE_ANIMATION);
            // The swing, and the three rolls
            expect(animations.map(tick => tick - swing)).toEqual([0, 1, 4, 7]);
        });
    });
});

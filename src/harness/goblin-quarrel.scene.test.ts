import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { withinMeleeReach } from '@plugins/combat/core/reach';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';

/**
 * Goblin Village as it is, with a player looking on: two of its armed goblins quarrel over their colours, one pair at a time,
 * to the death (research/GOBLIN-VILLAGE-QUARREL.md; plans/server/review/quests-f2p.md GD-12).
 */
describe('the goblins’ quarrel', () => {
    const RED = ['Red armour best!', 'Red not green!', 'Red red red!', 'Stupid greenie!', 'Green armour stupid!'];
    const GREEN = ['Green armour best!', 'Green not red!', 'Green!', 'Stupid reddie!', 'Red armour stupid!'];
    const AMID_THE_VILLAGE = { x: 2956, y: 3498 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const server = () => scene.world.findPlayer(scene.username)!;

    const isRed = (goblin: Npc) => goblin.key.startsWith('rs:goblin_red');
    const armed = () =>
        scene.world.npcList.filter((npc): npc is Npc => !!npc && /^rs:goblin_(red|green)_with_/.test(npc.key) && npc.position.y > 3400);
    /** The goblins fighting another goblin, not counting one that is dying. */
    const fighting = () => armed().filter(goblin => !isDying(goblin) && armed().includes(combatStateOf(goblin).target as Npc));
    const pair = async (ticks: number): Promise<[Npc, Npc]> => {
        for (let tick = 0; tick < ticks; tick++) {
            const [one] = fighting();
            if (one) {
                return [one, combatStateOf(one).target as Npc];
            }
            await time.advance(1);
        }
        throw new Error(`No quarrel in ${ticks} ticks.`);
    };
    const messages = (observations: Observation[]) =>
        observations.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));

    beforeAll(async () => {
        scene = await Scene.create({ seed: 95, leaveOutNpcSpawns: [] });
        // Too strong for the goblins to set upon
        scene.placePlayer({ at: AMID_THE_VILLAGE, skills: { attack: 60, strength: 60, defence: 60, hitpoints: 60 } });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('breaks out between a red and a green one side by side', async () => {
        const [one, other] = await pair(200);
        expect(isRed(one)).not.toBe(isRed(other));
        // The one set upon may still take the step it was about to in that very tick, before it strikes back: a tick on, the other is beside it
        for (let tick = 0; tick < 5; tick++) {
            await time.advance(1);
            expect(withinMeleeReach(one, other)).toBe(true);
        }
    }, 240_000);

    it('will not have a player join in', async () => {
        const [one] = await pair(1);
        // Beside it and on its own side of the hut's walls, wherever in the village they quarrel
        const { x, y } = one.position;
        const beside = [new Position(x, y - 1, 0), new Position(x, y + 1, 0), new Position(x - 1, y, 0), new Position(x + 1, y, 0)];
        server().teleport(beside.find(tile => one.pathfinding.canStep(one.position, tile))!);
        await time.advance(8);
        const [still] = await pair(1);
        await player.click(`npc:${still.worldIndex}`, 'Attack');
        expect(messages((await time.advance(5)).observations)).toContain('Someone else is fighting that.');
        expect(combatStateOf(server()).target).toBeNull();
        expect(fighting()).toContain(still);
    }, 120_000);

    it('says what it is about, and goes on fighting', async () => {
        const [one, other] = await pair(1);
        await player.click(`npc:${one.worldIndex}`, 'Talk-to');
        const said = await talkThrough(player, time, [], 40);
        const [mine, theirs] = isRed(one) ? ['red', 'green'] : ['green', 'red'];
        const [my, their] = isRed(one) ? ['Bentnoze', 'Wartface'] : ['Wartface', 'Bentnoze'];
        expect(said).toContain('Why are you fighting?');
        expect(said).toContain(`He wearing ${theirs} armour! General ${my} tell us wear ${mine}!`);
        expect(said).toContain(`But General ${their} say we must wear ${theirs}!`);
        expect(fighting()).toEqual(expect.arrayContaining([one, other]));
    }, 120_000);

    it('goes on, one pair at a time, till one is dead with nothing left lying; and then two others start', async () => {
        const [one, other] = await pair(1);
        const shouted = new Map<number, string[]>();
        let most = 0;
        for (let tick = 0; tick < 900 && !isDying(one) && !isDying(other); tick++) {
            const { observations } = await time.advance(1);
            most = Math.max(most, fighting().length);
            for (const o of observations.filter(o => o.type === 'npc.chat')) {
                shouted.set(Number(o.index), [...(shouted.get(Number(o.index)) ?? []), String(o.text)]);
            }
        }
        const [dead, winner] = isDying(one) ? [one, other] : [other, one];
        expect(isDying(dead)).toBe(true);
        const fell = dead.position.copy();
        // It goes back to its wandering, a step at most in the first tick, with its wounds
        const stood = winner.position.copy();
        const wounds = winner.skills.hitpoints.level;
        const ended = time.tick;
        await time.advance(1);
        expect(Math.max(Math.abs(winner.position.x - stood.x), Math.abs(winner.position.y - stood.y))).toBeLessThanOrEqual(1);
        expect(winner.skills.hitpoints.level).toBe(wounds);
        const next = await pair(200);
        expect(time.tick - ended).toBeGreaterThanOrEqual(5);
        expect(most).toBe(2);
        const heard = (goblin: Npc) => shouted.get(goblin.worldIndex) ?? [];
        const [red, green] = isRed(one) ? [one, other] : [other, one];
        expect(heard(red).filter(line => !RED.includes(line))).toEqual([]);
        expect(heard(green).filter(line => !GREEN.includes(line))).toEqual([]);
        expect(heard(red).length + heard(green).length).toBeGreaterThan(0);
        expect(dead.exists).toBe(false);
        expect(next).not.toContain(dead);
        for (let tick = 0; tick < 60 && winner.position.equals(stood); tick++) {
            await time.advance(1);
        }
        expect(winner.position.key).not.toBe(stood.key);
        const lying = (await player.look(12)).groundItems.filter(item => item.at.x === fell.x && item.at.y === fell.y);
        expect(lying).toEqual([]);
    }, 900_000);
});

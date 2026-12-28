import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { Position } from '@engine/world/position';
import { combatStateOf, maxHitpointsOf, rememberAttack, setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { startFight } from '@plugins/quests/dynamic/fights';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

// The plugin reads its quests when the world loads it, so the fixture root has to be set before the scene boots.
process.env.RUNEJS_DYNAMIC_QUESTS = join(__dirname, 'fixtures', 'dynamic-quests-unwon');
process.env.RUNEJS_DQ_STAGING = mkdtempSync(join(tmpdir(), 'dq-staging-'));

/**
 * A quest fight in the shared world (`"arena": false`) that the player does not win. The cast member itself is the fighter there, for
 * everybody, so however the fight ends he has to be himself again, whole, and back in his place: Romeo as a black knight.
 */
describe('a quest fight in the shared world that nobody wins', () => {
    const QUEST = 'dq:harness_unwon';
    const HOME = { x: 3223, y: 3218 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;
    let romeoIndex: number;

    const self = () => scene.world.findPlayer(scene.username)!;
    const other = () => scene.world.playerList.find(each => each && each.username !== scene.username)!;
    const npc = () => scene.world.npcList[romeoIndex]!;
    const party = () => ({ npc: npc(), quest: QUEST, role: 'knight', castKey: 'rs:romeo' });

    /** Talks him into a fight, as a player does, and has him strike once. */
    const challenge = async (words: string) => {
        await player.click(`npc:${romeoIndex}`, 'Talk-to');
        await chat.through([words]);
        await time.advance(1);
        expect(npc().key).toBe('rs:black_knight');
        for (let tick = 0; tick < 30 && !combatStateOf(self()).attackers.has(npc()); tick++) {
            await time.advance(1);
        }
        expect(combatStateOf(self()).attackers.has(npc())).toBe(true);
    };

    const isHimself = () => {
        expect(npc().key).toBe('rs:romeo');
        expect(npc().skills.hitpoints.level).toBe(maxHitpointsOf(npc()));
        expect(combatStateOf(npc()).target).toBeNull();
    };

    const untilHimself = async (ticks: number) => {
        for (let tick = 0; tick < ticks && npc().key !== 'rs:romeo'; tick++) {
            await time.advance(1);
        }
        isHimself();
    };

    const untilHome = async (ticks: number) => {
        for (let tick = 0; tick < ticks && !(npc().position.x === HOME.x && npc().position.y === HOME.y); tick++) {
            await time.advance(1);
        }
        expect({ x: npc().position.x, y: npc().position.y }).toEqual(HOME);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 13 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 } });
        scene.placeSecondPlayer({ at: { x: 3222, y: 3216 }, skills: { defence: 99, hitpoints: 99 } });
        const spawned = await scene.spawnNpc('rs:romeo', HOME);
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        chat = new Conversation(player, time);
        romeoIndex = spawned.worldIndex;
        // As every cast member inside its quest's areas is: he stays where he is put, and no rule of the game's walks him home
        npc().markScripted();
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('is not begun with one who is dying, and leaves him who he is', async () => {
        const state = combatStateOf(self());
        state.dying = true;
        await startFight(self(), party(), { as: 'rs:black_knight', arena: false });
        state.dying = false;
        isHimself();
    });

    it('the player runs away: he lets go, is himself again, and walks back to his place', async () => {
        await challenge('Have at you!');
        // Led off a little first, so that there is a way back
        await player.walkTo(3231, 3218);
        await time.advance(8);
        expect(npc().position.x).toBeGreaterThan(HOME.x);
        self().teleport(new Position(3167, 3250, 0));
        await time.advance(1);
        expect(npc().key).toBe('rs:black_knight');
        await untilHimself(12);
        await untilHome(60);
    });

    it('nothing of it is in the save, nor in how he comes back: a server that stops in the middle starts with him as he was', async () => {
        self().teleport(new Position(3222, 3218, 0));
        await time.advance(3);
        await challenge('Once more!');
        expect(npc().original.position).toMatchObject(HOME);
        expect(JSON.stringify(self().getQuest(QUEST))).not.toMatch(/black_knight|turned|foes/);
    });

    it('the player logs out with an arrow in the air: he is himself again, and the arrow does not find him', async () => {
        const knight = npc();
        dealDamage(knight, { damage: 200, source: self(), delay: 5 });
        await scene.relog(time);
        await time.advance(6);
        expect(npc()).toBe(knight);
        isHimself();
    });

    it('the player dies: he is himself again, and whoever else struck him leaves off', async () => {
        await untilHome(60);
        self().teleport(new Position(3222, 3218, 0));
        await time.advance(3);
        await challenge('Once more!');
        combatStateOf(other()).target = npc();
        rememberAttack(npc(), other());
        setHitpoints(self(), 1);
        dealDamage(self(), { damage: 1, source: npc() });
        await untilHimself(4);
        expect(combatStateOf(other()).target).toBeNull();
        await time.advance(12);
    });

    it('goes on for one it was turned on as well, when the first is gone, and ends with the last', async () => {
        await untilHome(60);
        self().teleport(new Position(3222, 3218, 0));
        await time.advance(3);
        await challenge('Once more!');
        await startFight(other(), party(), { as: 'rs:black_knight', arena: false });
        self().teleport(new Position(3167, 3250, 0));
        await time.advance(12);
        expect(npc().key).toBe('rs:black_knight');
        other().teleport(new Position(3170, 3250, 0));
        await untilHimself(12);
    });

    it('can be fought again after all that, and won', async () => {
        await untilHome(60);
        self().teleport(new Position(3222, 3218, 0));
        await time.advance(3);
        await challenge('Once more!');
        await player.click(`npc:${romeoIndex}`, 'Attack');
        await chat.until('Enough! I yield.', 200);
        isHimself();
        await chat.through([]);
        expect(self().getQuest(QUEST).progress).toBe('complete');
    });
});

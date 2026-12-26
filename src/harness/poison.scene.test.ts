import { dialogue } from '@engine/world/actor/dialogue';
import { POISON_INTERVAL_TICKS, poisonDamage } from '@plugins/combat/core/poison';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

/**
 * Poison: a poison scorpion's sting that draws blood leaves a poison of fifteen, said once, that hits for a
 * fifth of itself every thirty ticks with the green splat, and a death is the cure.
 */
describe('stung by a poison scorpion', () => {
    const SEED = 33;
    const PLAYER = { x: 3222, y: 3218 };
    const SCORPION_TILE = { x: 3223, y: 3218 };
    const SEVERITY = 15;
    const POISON_SPLAT = 2;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let poisoned: Observation[] = [];
    let afterwards: Observation[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        // Hitpoints enough to take the stings, no weapon, no retaliation: the scorpion does the fighting
        scene.placePlayer({ at: PLAYER, skills: { hitpoints: 60, defence: 1 }, settings: { autoRetaliateEnabled: false } });
        await scene.spawnNpc('rs:poison_scorpion', SCORPION_TILE);
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;

        const scorpion = (await player.look(2)).entities.find(entity => entity.type === 'npc' && entity.name === 'Poison Scorpion');
        await player.click(scorpion!.ref, 'Attack');
        poisoned = (
            await time.until({
                observation: 'message.ReceiveChatboxMessage',
                where: { message: 'You have been poisoned!' },
                maxTicks: 120,
            })
        ).observations;
        // Walk away so only the poison hits from here on
        await player.walkTo(PLAYER.x - 6, PLAYER.y);
        afterwards = (await time.advance(POISON_INTERVAL_TICKS * 2 + 4)).observations;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is told once it is poisoned', () => {
        const said = poisoned.filter(o => o.type === 'message.ReceiveChatboxMessage' && o.message === 'You have been poisoned!');
        expect(said).toHaveLength(1);
    });

    it('takes poison hits in the green, a fifth of the poison at a time, thirty ticks apart', () => {
        const hits = afterwards.filter(o => o.type === 'self.hit' && Number(o.splat) === POISON_SPLAT);
        expect(hits.length).toBeGreaterThanOrEqual(1);
        expect(Number(hits[0].damage)).toBeLessThanOrEqual(poisonDamage(SEVERITY));
        expect(Number(hits[0].damage)).toBeGreaterThan(0);
        for (let i = 1; i < hits.length; i++) {
            expect(Number(hits[i].tick) - Number(hits[i - 1].tick)).toBe(POISON_INTERVAL_TICKS);
        }
    });

    it('waits for a talk to be over, and strikes the tick after its last box is clicked away', async () => {
        const chat = new Conversation(player, time);
        const strikes = (seen: Observation[]) => seen.filter(o => o.type === 'self.hit' && Number(o.splat) === POISON_SPLAT).length;
        void dialogue([scene.world.findPlayer(scene.username)!], [text => 'A long story.', text => 'And its end.']);
        expect(strikes((await time.advance(POISON_INTERVAL_TICKS + 10)).observations)).toBe(0);
        expect(await chat.text()).toContain('A long story.');
        await chat.click('Click here to continue');
        await chat.answer('Click here to continue');
        const { interfaceState } = scene.world.findPlayer(scene.username)!;
        // Whichever tick the click reaches the server in: it sees the poison's time come, and the one after shows it
        const ticks: { isOpen: boolean; strikes: number }[] = [];
        for (let tick = 0; tick < 6; tick++) {
            const { observations } = await time.advance(1);
            ticks.push({ isOpen: interfaceState.widgetOpen('chatbox'), strikes: strikes(observations) });
        }
        const shut = ticks.findIndex(({ isOpen }) => !isOpen);
        expect(shut).toBeGreaterThanOrEqual(0);
        expect(ticks.map(each => each.strikes)).toEqual(ticks.map((_, tick) => (tick === shut + 1 ? 1 : 0)));
    });

    it('holds the poison in the truth', () => {
        expect(scene.truth().player.combat.poison).toBeGreaterThan(0);
    });
});

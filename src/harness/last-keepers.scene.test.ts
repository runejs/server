import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * The last keepers who answered neither Trade nor Talk-to: Tostig sells across his bar, Roavar a pint at a time, Gu'Tanoth's two
 * hostile traders go for whoever asks, and Ali the Camel Man talks. Each at their own place, for the bars.
 */
describe('the last of the keepers', () => {
    const SHOP = 300;
    const COINS = 'rs:coins';
    const MEAD = 'rs:moonlight_mead';
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;
    const screen = () => self().interfaceState.getWidget('screen')?.widgetId ?? null;
    const chat = async () => (await player.look(1)).chat.map(line => line.text);

    const goTo = async (x: number, y: number, coins = 0) => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        if (coins) {
            self().giveItem({ itemId: 995, amount: coins });
        }
        self().teleport(new Position(x, y, 0));
        await time.advance(4);
    };
    const click = async (npc: Npc, option: string) => {
        await clickInView(player, time, `npc:${npc.worldIndex}`, option);
        await time.advance(3);
    };
    const ask = async (npc: Npc, answers: string[]) => {
        await click(npc, 'Talk-to');
        return talkThrough(player, time, answers, 90);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 211 });
        npcs.tostig = await scene.spawnNpc('rs:tostig', { x: 2906, y: 3537 }, 'NORTH');
        npcs.sam = await scene.spawnNpc('rs:sam', { x: 2201, y: 4942 }, 'NORTH');
        npcs.roavar = await scene.spawnNpc('rs:roavar', { x: 3493, y: 3471 }, 'NORTH');
        npcs.cook = await scene.spawnNpc('rs:ogre_trader:875', { x: 2506, y: 3021 }, 'SOUTH');
        npcs.liar = await scene.spawnNpc('rs:ogre_trader:876', { x: 2525, y: 3043 }, 'SOUTH');
        npcs.ali = await scene.spawnNpc('rs:ali_the_camel_man', { x: 3350, y: 2967 }, 'SOUTH');
        scene.placePlayer({ at: { x: 2906, y: 3540 }, skills: { hitpoints: 99, defence: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('Tostig serves across the bar, by Trade and by talk', async () => {
        await click(npcs.tostig, 'Trade');
        expect(screen()).toBe(SHOP);
        expect(self().position).toMatchObject({ x: 2906, y: 3540 });
        await goTo(2906, 3540);
        expect(await ask(npcs.tostig, ['Yes, please.'])).toContain('our speciality is Asgarnian Ale');
        expect(screen()).toBe(SHOP);
    });

    it('Tostig asks for the password of one who wants no drink', async () => {
        await goTo(2906, 3540);
        const said = await ask(npcs.tostig, ['No, thanks.', 'Yes, and the black cat dances in the sink.']);
        expect(said).toContain('does the grey squirrel sing in the grove?');
        expect(said).toContain("Ah you'll be wanting the trapdoor behind the bar.");
        expect(screen()).toBeNull();
    });

    it('Roavar pours a pint for five coins, by Trade and by talk', async () => {
        await goTo(3494, 3472, 11);
        await click(npcs.roavar, 'Trade');
        expect(await talkThrough(player, time, [], 5)).toContain('Here ya go pal. Enjoy!');
        expect(self().inventory.amount(MEAD)).toBe(1);
        expect(await ask(npcs.roavar, ['Can I buy a beer?', 'Yes please.'])).toContain('Here ya go pal. Enjoy!');
        expect(self().inventory.amount(MEAD)).toBe(2);
        expect(self().inventory.amount(COINS)).toBe(1);
        expect(screen()).toBeNull();
    });

    it('Roavar gives nothing to one who cannot pay', async () => {
        await goTo(3494, 3472, 4);
        await click(npcs.roavar, 'Trade');
        expect(await chat()).toContain('You do not have enough gold to buy a beer.');
        const said = await ask(npcs.roavar, ['Can I buy a beer?', 'Yes please.']);
        expect(said).toContain('can I start a tab?');
        expect(said).toContain('Bingo.');
        expect(self().inventory.amount(MEAD)).toBe(0);
        expect(self().inventory.amount(COINS)).toBe(4);
    });

    it('Roavar tells his gossip', async () => {
        await goTo(3494, 3472);
        const said = await ask(npcs.roavar, ['Can I hear some gossip?', 'Tell me about the land of Morytania.']);
        expect(said).toContain('adventurous little human wannabe-heroes keep trying to kill him!');
    });

    it.each([
        ['cook', 'Talk-to', 2506, 3019, "I'll teach you to deal with ogres!"],
        ['cook', 'Trade', 2506, 3019, "I'll teach you to deal with ogres!"],
        ['liar', 'Talk-to', 2525, 3041, 'I shall destroy you!'],
        ['liar', 'Trade', 2525, 3041, 'Who do you think you are?'],
    ])('the ogre trader (%s) threatens and attacks on %s, and opens no shop', async (which, option, x, y, threat) => {
        await goTo(x, y);
        expect(combatStateOf(npcs[which]).target).not.toBe(self());
        await click(npcs[which], option);
        expect(combatStateOf(npcs[which]).target).not.toBe(self());
        expect(await talkThrough(player, time, [], 5)).toContain(threat);
        await time.advance(1);
        expect(combatStateOf(npcs[which]).target).toBe(self());
        expect(screen()).toBeNull();
        // Away from it, until it has given up
        await goTo(3222, 3218);
        await time.advance(12);
    });

    it('Ali the Camel Man talks and comes back to his questions, and his Trade does nothing', async () => {
        await goTo(3350, 2965);
        const said = await ask(npcs.ali, [
            'A discount camel store?',
            'So is the discount camel business good then?',
            "Well yes actually I'd like to ask about something else.",
            "Lovely day isn't it?",
            'No but thanks for your time.',
        ]);
        expect(said).toContain('get people to return the camels...');
        expect(said).toContain('When have you ever known it to rain here in Gielinor?');
        await click(npcs.ali, 'Trade');
        expect(await chat()).toContain('Nothing interesting happens.');
    });

    it('Sam of the Games Room serves across her bar too', async () => {
        await goTo(2204, 4942);
        await click(npcs.sam, 'Trade');
        expect(screen()).toBe(SHOP);
        expect(self().position).toMatchObject({ x: 2204, y: 4942 });
    });
});

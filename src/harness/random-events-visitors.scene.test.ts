import { gameId } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { combatStateOf, hitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { bringEvent, eventOver, eventWith } from '@plugins/random-events/core/events';
import { LANDINGS } from '@plugins/random-events/core/thrown';
import type { Observation } from './clock';
import { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

/**
 * The random events that talk and then strike (plans/server/review/random-events.md, part 5): the highwayman, the lost pirate, the
 * certers, the sandwich lady, the security guard and the evil chicken. What each gives, and what each does to one who will not listen
 * or answers wrong: no more than it should.
 */
const FIELD = new Position(3222, 3218, 0);
const VISITORS = [
    'rs:rick_turpentine',
    'rs:cap_n_hand',
    'rs:niles',
    'rs:miles',
    'rs:giles',
    'rs:sandwich_lady',
    'rs:security_guard',
    'rs:evil_chicken',
];
const BOLT = 27;
const CERTERS = 184;
const TRAY = 297;

describe('a random event that wants a word', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string): number => me().inventory.amount(gameId(key));
    const visitors = (): Npc[] => scene.world.npcList.filter(npc => npc?.exists && VISITORS.some(key => npc.key.startsWith(key)));
    const lines = (seen: Observation[]): string[] => seen.filter(o => o.type === 'npc.chat').map(o => String(o.text));
    const said = (seen: Observation[]): string[] =>
        seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
    const hasLanded = (): boolean => LANDINGS.some(({ at }) => at.equals(me().position));
    const talk = async (): Promise<void> => {
        const [visitor] = visitors();
        const found = (await player.look(12)).entities.find(entity => entity.type === 'npc' && entity.index === visitor.worldIndex)!;
        await player.click(found.ref, 'Talk-to');
    };
    const until = async (done: () => boolean, ticks: number): Promise<Observation[]> => {
        const seen: Observation[] = [];
        for (let tick = 0; tick < ticks && !done(); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        expect(done()).toBe(true);
        return seen;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2216 });
        scene.placePlayer({ at: FIELD, skills: { hitpoints: 99, defence: 1, attack: 60, strength: 60 } });
        ({ player, time } = await scene.begin());
    }, 300_000);

    beforeEach(async () => {
        visitors().forEach(npc => npc.despawn());
        eventOver(me());
        me().interfaceState.closeAllSlots();
        await time.advance(10);
        me().teleport(FIELD.copy());
        me().inventory.clear();
        setHitpoints(me(), 99);
        await time.advance(2);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ['highwayman', 'Good day to you, milord Harness.', 'Today is your lucky day, sirrah!'],
        ['lost pirate', 'Ahoy there, Harness!', 'My mistake milord'],
    ])('is a %s with something to give', async (key, greeting, thanks) => {
        expect(bringEvent(me(), key)).toBe(true);
        expect(lines((await time.advance(3)).observations)).toEqual([greeting]);
        await talk();
        await new Conversation(player, time).until(thanks);
        expect(me().inventory.items.filter(Boolean)).toHaveLength(1);
        await time.advance(8);
        expect(visitors()).toEqual([]);
        expect(eventWith(me())).toBeUndefined();
    });

    it('is a highwayman who shoots one who ignores him, and has their coins but nothing else', async () => {
        me().giveItem({ itemId: gameId('rs:coins'), amount: 250 });
        me().giveItem(gameId('rs:rune_scimitar'));
        bringEvent(me(), 'highwayman');
        const waited = lines((await time.advance(48)).observations);
        expect(waited.slice(1)).toEqual([
            'You there! Harness! Stand and deliver!',
            'Your money or your life, Harness!',
            'Hey Harness! Pay up or taste my bow!',
            'Your rudeness is unforgivable Harness!',
        ]);
        expect(held('rs:coins')).toBe(250);
        const seen = await until(() => held('rs:coins') === 0, 120);
        expect(seen.some(o => o.type === 'message.CreateProjectile' && o.gfxId === BOLT)).toBe(true);
        expect(Math.max(...seen.filter(o => o.type === 'self.hit').map(o => Number(o.damage)))).toBe(1);
        expect(held('rs:rune_scimitar')).toBe(1);
        expect(combatStateOf(me()).target).toBeNull();

        // Spoken to after all, he gives what he came with
        await talk();
        await time.advance(8);
        expect(me().inventory.items.filter(Boolean)).toHaveLength(2);
        expect(visitors()).toEqual([]);
    }, 180_000);

    it('is a pirate who gives up on one who gets away', async () => {
        bringEvent(me(), 'lost pirate');
        await time.advance(60);
        expect(combatStateOf(visitors()[0]).target).toBe(me());
        me().teleport(new Position(FIELD.x, FIELD.y - 90, 0));
        await until(() => visitors().length === 0, 20);
    }, 120_000);

    /** The certer's three answers, with the one that is right. */
    const certerAsks = async (): Promise<{ right: number }> => {
        const seen: Observation[] = [];
        await talk();
        for (let tick = 0; tick < 10 && !me().interfaceState.widgetOpen('screen', CERTERS); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        seen.push(...(await time.advance(1)).observations);
        const model = seen
            .filter(o => o.type === 'message.SetWidgetModel')
            .map(o => Number(o.modelId))
            .at(-1);
        const names: Record<number, string> = {
            8829: 'A fish.',
            8836: 'A sword.',
            8828: 'An axe.',
            8837: 'A spade.',
            8835: 'A pair of shears.',
            8834: 'A ring.',
        };
        const texts = ((await player.interfaces()).widgets.screen ?? []).filter(widget => widget.text);
        const shown = [1, 2, 3].map(child => texts.find(widget => widget.ref === `widget:${(CERTERS << 16) | child}`)?.text);
        expect(shown.every(text => Object.values(names).includes(text!))).toBe(true);
        const right = shown.indexOf(names[model!]);
        expect(right).toBeGreaterThanOrEqual(0);
        return { right };
    };
    const letter = (answer: number): string => `widget:${(CERTERS << 16) | (8 + answer)}`;

    it('is a certer whose question can be answered', async () => {
        bringEvent(me(), 'certers');
        expect(lines((await time.advance(3)).observations)).toEqual(['Greetings Harness, I need your help.']);
        const { right } = await certerAsks();
        await player.click(letter(right));
        await new Conversation(player, time).until('Thank you, I hope you like your present.');
        expect(me().inventory.items.filter(Boolean)).toHaveLength(1);
        await time.advance(10);
        expect(visitors()).toEqual([]);
    }, 120_000);

    it('is a certer who makes notes of what one carries who answers wrong, and loses none of it', async () => {
        me().giveItem({ itemId: gameId('rs:coins'), amount: 90 });
        for (const key of ['rs:logs', 'rs:logs', 'rs:rune_scimitar', 'rs:mime_mask']) {
            me().giveItem(gameId(key));
        }
        bringEvent(me(), 'certers');
        await time.advance(3);
        const { right } = await certerAsks();
        await player.click(letter((right + 1) % 3));
        await until(hasLanded, 20);
        expect([held('rs:coins'), held('rs:logs:noted'), held('rs:rune_scimitar:noted'), held('rs:mime_mask')]).toEqual([90, 2, 1, 1]);
        expect([held('rs:logs'), held('rs:rune_scimitar')]).toEqual([0, 0]);
        await time.advance(3);
        expect(visitors()).toEqual([]);
    }, 120_000);

    it('is a sandwich lady, whose snack is the one she names', async () => {
        bringEvent(me(), 'sandwich lady');
        expect(lines((await time.advance(3)).observations)).toEqual(['Sandwiches, Harness!']);
        await talk();
        const conversation = new Conversation(player, time);
        const offer = (await conversation.until('You look hungry to me.')).join(' ');
        await conversation.click('Click here to continue');
        await time.advance(1);
        const names = ['baguette', 'triangle sandwich', 'square sandwich', 'roll', 'meat pie', 'kebab', 'chocolate bar'];
        const part = 1 + names.findIndex(name => offer.includes(`have a ${name} on me`));
        expect(part).toBeGreaterThan(0);
        // Shut, the tray is offered again, with the same snack
        me().interfaceState.closeAllSlots();
        await time.advance(1);
        await talk();
        expect((await conversation.until('You look hungry to me.')).join(' ')).toBe(offer);
        await conversation.click('Click here to continue');
        await time.advance(1);
        await player.click(`widget:${(TRAY << 16) | part}`);
        await conversation.until('Hope that fills you up!!');
        expect(me().inventory.items.filter(Boolean)).toHaveLength(1);
        await time.advance(8);
        expect(visitors()).toEqual([]);
        expect(hasLanded()).toBe(false);
    }, 120_000);

    it('is a sandwich lady who knocks out one who does not listen, and takes nothing', async () => {
        me().giveItem({ itemId: gameId('rs:coins'), amount: 90 });
        bringEvent(me(), 'sandwich lady');
        const seen = await until(hasLanded, 110);
        expect(lines(seen)).toHaveLength(8);
        expect(lines(seen).at(-1)).toBe("Let's see how you like this!");
        const told = said(seen).concat(said((await time.advance(3)).observations));
        const [hit, woken] = ['The sandwich lady hits you with a baguette.', 'You wake up some time later in a strange place ...'];
        expect(told).toEqual(expect.arrayContaining([hit, woken]));
        expect(told.indexOf(hit)).toBeLessThan(told.indexOf(woken));
        expect(held('rs:coins')).toBe(90);
        await time.advance(8);
        expect(visitors()).toEqual([]);
    }, 180_000);

    it('is a security guard with his book', async () => {
        bringEvent(me(), 'security guard');
        await time.advance(3);
        await talk();
        await new Conversation(player, time).until("My records show you don't have your recovery");
        expect(held('rs:security_book')).toBe(1);
        await time.advance(8);
        expect(visitors()).toEqual([]);
    });

    it('is a security guard who strikes one who ignores him, for no more than 2', async () => {
        bringEvent(me(), 'security guard');
        const seen = (await time.advance(3)).observations;
        // He puts up with a blow, too, as long as he only talks
        dealDamage(visitors()[0], { damage: 1, source: me() });
        seen.push(...(await time.advance(145)).observations);
        expect(lines(seen)).toEqual([
            'Stop right there Harness!',
            "Harness, I'm talking to you!",
            'Are you there Harness?!',
            "Don't ignore me, Harness!",
            'Right, that does it Harness!',
        ]);
        const hits = seen.filter(o => o.type === 'self.hit').map(o => Number(o.damage));
        expect(hits.length).toBeGreaterThan(5);
        const said = seen.filter(o => o.type === 'npc.chat').at(-1)!.tick;
        expect(seen.find(o => o.type === 'self.hit')!.tick - said).toBeGreaterThanOrEqual(4);
        expect(Math.max(...hits)).toBeLessThanOrEqual(2);
        // His fists are heard as he strikes, and he as he is struck
        const strikes = seen.filter(o => o.type === 'npc.animation' && o.animation === 422).map(o => o.tick);
        const heard = (sound: number) => seen.filter(o => o.type === 'message.PlaySound' && o.soundId === sound).map(o => o.tick);
        expect(strikes.length).toBeGreaterThan(5);
        expect(heard(2566)).toEqual(expect.arrayContaining(strikes));
        expect(heard(513).length).toBeGreaterThan(0);
        me().teleport(new Position(FIELD.x, FIELD.y - 90, 0));
        await until(() => visitors().length === 0, 20);
    }, 180_000);

    it('is an evil chicken that stays where it is, and is gone when the player is', async () => {
        bringEvent(me(), 'evil chicken');
        const begun = (await time.advance(9)).observations;
        expect(lines(begun)).toEqual(['Begone, Harness!']);
        expect(begun.some(o => o.type === 'self.hit')).toBe(false);
        const [chicken] = visitors();
        const at = chicken.position.copy();
        me().interrupt('movement');
        me().teleport(new Position(FIELD.x - 4, FIELD.y, 0));
        const seen = (await time.advance(40)).observations;
        expect(chicken.position.equals(at)).toBe(true);
        // A word with every attack
        expect(lines(seen).length).toBeGreaterThanOrEqual(9);
        expect(seen.some(o => o.type === 'message.CreateProjectile' && o.gfxId === 94)).toBe(true);
        expect(Math.max(...seen.filter(o => o.type === 'self.hit').map(o => Number(o.damage)))).toBeLessThanOrEqual(5);
        me().teleport(new Position(FIELD.x + 40, FIELD.y, 0));
        await until(() => visitors().length === 0, 20);
    }, 120_000);

    it('is an evil chicken with nothing more to say to one it has killed, who is back beside it', async () => {
        bringEvent(me(), 'evil chicken');
        await until(() => visitors().length === 1, 3);
        const [chicken] = visitors();
        await until(() => combatStateOf(chicken).target === me(), 14);
        dealDamage(me(), { damage: 99 });
        // The one who died comes back where they had stood, in Lumbridge
        const died = await until(() => hitpointsOf(me()) === 0, 3);
        died.push(...(await until(() => hitpointsOf(me()) === 99, 20)));
        expect(said(died)).toContain('Oh dear, you are dead!');
        expect(me().position.distanceBetween(chicken.position)).toBeLessThanOrEqual(3);
        expect(lines((await time.advance(24)).observations)).toEqual([]);
    }, 120_000);
});

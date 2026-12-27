import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { trainedTo } from './util/trained-to';

const id = (key: string) => findItem(key)!.gameId;
const chat = (observations: Observation[]): string[] =>
    observations.filter(({ type }) => type === 'message.ReceiveChatboxMessage').map(({ message }) => String(message));

/** Members' objects that belong to no quest or minigame: the beehives' wax, the palms' leaves and Harry's pet fish. */
describe('members’ objects', () => {
    const INVENTORY_TAB = 3;
    const BEEHIVE = 68;
    const LEAFY_PALM = 2975;
    const BARE_PALM = 2976;
    const BARE_TICKS = 58;
    const AQUARIUM = 10091;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let talk: Conversation;
    const self = () => scene.world.findPlayer(scene.username)!;
    const nearest = async (objectId: number): Promise<string> => {
        const { entities, self: me } = await player.look(6);
        const away = (at: { x: number; y: number }) => Math.abs(at.x - me.position.x) + Math.abs(at.y - me.position.y);
        return entities
            .filter(({ type, id: object }) => type === 'object' && object === objectId)
            .sort((a, b) => away(a.at) - away(b.at))[0].ref;
    };
    const use = async (item: string, objectId: number, ticks: number): Promise<Observation[]> => {
        await player.click(`item:${self().inventory.findIndex(id(item))}`, 'Use');
        await player.click(await nearest(objectId), 'Use');
        return (await time.advance(ticks)).observations;
    };
    const take = async (ticks: number): Promise<Observation[]> => {
        await player.click(await nearest(BEEHIVE), 'Take-from');
        return (await time.advance(ticks)).observations;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 21 });
        scene.placePlayer({ at: { x: 2757, y: 3443 }, inventory: [{ itemId: id('rs:insect_repellent'), amount: 1 }] });
        ({ player, time } = await scene.begin());
        talk = new Conversation(player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('stings whoever takes wax with the bees at home, once they have a bucket for it', async () => {
        await take(4);
        await talk.until("You'd need a suitable container to carry the wax in.");
        await talk.click('Click here to continue');
        self().giveItem(id('rs:bucket'));
        await time.advance(1);
        const stung = await take(4);
        expect(chat(stung)).toContain('Suddenly bees fly out of the hive and sting you.');
        expect(stung.filter(({ type }) => type === 'self.hit').map(({ damage }) => damage)).toEqual([2]);
        expect(self().inventory.has(id('rs:bucket'))).toBe(true);
    });

    it('gives a bucket of wax for each use of repellent', async () => {
        await use('rs:insect_repellent', BEEHIVE, 3);
        await talk.until('You see bees leaving the hive.');
        await talk.click('Click here to continue');
        await use('rs:insect_repellent', BEEHIVE, 3);
        await talk.until('The bees have already left.');
        await talk.click('Click here to continue');

        await take(3);
        await talk.until('You try to get some wax from the beehive.');
        expect(self().inventory.has(id('rs:bucket_of_wax'))).toBe(false);
        await talk.click('Click here to continue');
        await talk.until('You get some wax from the hive.');
        expect([id('rs:bucket'), id('rs:bucket_of_wax'), id('rs:insect_repellent')].map(item => self().inventory.amount(item))).toEqual([
            0, 1, 1,
        ]);
        await talk.click('Click here to continue');
        await talk.until('The bees fly back to the hive as the repellent wears off.');
        await talk.click('Click here to continue');

        self().giveItem(id('rs:bucket'));
        await time.advance(1);
        expect(chat(await take(4))).toContain('Suddenly bees fly out of the hive and sting you.');
    });

    it('drops a palm leaf beside whoever shakes a leafy palm, bare until it has grown another', async () => {
        const palms = async (objectId: number) =>
            (await player.look(6)).entities.filter(({ type, id: object }) => type === 'object' && object === objectId).length;
        self().teleport(new Position(2779, 2925, 0));
        await time.advance(3);
        await player.click(await nearest(LEAFY_PALM), 'Shake');
        const seen = (await time.advance(4)).observations;
        expect(chat(seen)).toEqual(expect.arrayContaining(['You give the bamboo tree a good shake.', 'A palm leaf falls to the ground.']));
        expect(seen.some(({ type, id: animation }) => type === 'self.animation' && animation === 810)).toBe(true);
        const leaf = (await player.look(4)).groundItems.find(item => item.id === id('rs:palm_leaf'))!;
        const { x, y } = self().position;
        expect(Math.max(Math.abs(leaf.at.x - x), Math.abs(leaf.at.y - y))).toBe(1);
        expect([await palms(LEAFY_PALM), await palms(BARE_PALM)]).toEqual([0, 1]);
        await time.advance(BARE_TICKS);
        expect([await palms(LEAFY_PALM), await palms(BARE_PALM)]).toEqual([1, 0]);
    });

    it("catches a pet fish in Harry's aquarium, with a tiny net and a bowl with seaweed", async () => {
        const fishIn = async () => {
            await player.click(await nearest(AQUARIUM), 'Fish-In');
            return (await time.advance(4)).observations;
        };
        self().inventory.clear();
        self().teleport(new Position(2832, 3443, 0));
        await time.advance(3);
        expect(chat(await fishIn())).toContain('You need a Fishing level of 10 to fish here.');
        trainedTo(self(), 'fishing', 10);
        expect(chat(await fishIn())).toContain('You see some tiny fish swimming around... but how to catch them?');
        self().giveItem(id('rs:tiny_net'));
        self().giveItem(id('rs:fishbowl:6668'));
        self().giveItem(id('rs:seaweed'));
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        expect(chat(await fishIn())).toContain("You can't fish here as you don't have a suitable bowl to put your fish in.");

        await player.click(`item:${self().inventory.findIndex(id('rs:seaweed'))}`, 'Use');
        await player.click(`item:${self().inventory.findIndex(id('rs:fishbowl:6668'))}`, 'Use');
        expect(chat((await time.advance(2)).observations)).toContain('You place the seaweed in the bowl.');
        expect(self().inventory.has(id('rs:seaweed'))).toBe(false);

        const caught = await fishIn();
        await talk.until('You wave the net around and you catch a tiny');
        const fish = ['rs:fishbowl:6670', 'rs:fishbowl:6671'].filter(bowl => self().inventory.has(id(bowl)));
        expect(fish).toHaveLength(1);
        expect(self().inventory.has(id('rs:fishbowl:6669'))).toBe(false);
        expect(self().inventory.has(id('rs:tiny_net'))).toBe(true);
        expect(caught.some(({ type, id: animation }) => type === 'self.animation' && animation === 827)).toBe(true);
        expect(caught.some(observation => observation.type === 'message.PlaySound' && observation.soundId === 2603)).toBe(true);
    });
});

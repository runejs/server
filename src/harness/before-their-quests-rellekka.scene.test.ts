import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { talkInPlace } from './util/talk-in-place';
import { Walker } from './util/walker/walker';

/**
 * Rellekka and the country about it, spoken to where they stand by an outerlander: somebody who has begun none of their quests
 * (src/plugins/npcs/before-their-quests).
 */
describe('the Fremennik to an outerlander', () => {
    const PLAY = 240_000;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let people: ReturnType<typeof talkInPlace>;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 161, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 2650, y: 3665 }, skills: { hitpoints: 99, defence: 99 } });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        people = talkInPlace(scene, time, walker);
        await walker.step(2);
    }, PLAY);

    afterAll(async () => {
        await scene.destroy();
    });

    const SENDS_TO_BRUNDT = 'I cannot speak to you outerlander! Talk to Brundt, the Chieftain!';

    it.each([
        ...['agnar', 'borrokar', 'freidir', 'freygerd', 'inga', 'jennella', 'lanzig', 'lensa', 'pontak', 'sassilik', 'reeso'].map(
            name => [`rs:${name}`, 1, SENDS_TO_BRUNDT] as [string, number, string],
        ),
        ['rs:askeladden', 10, 'Well, see ya around buddy!'],
        ['rs:bjorn', 4, `He's da bosh!`],
        ['rs:eldgrim', 4, `He's da bosh!`],
        ['rs:fisherman:1302', 2, 'you can say to the Chieftain. Goodbye.'],
        ['rs:fridgeir', 1, `Shhh! I'm waiting for the show!`],
        ['rs:ospak', 1, `Shhh! I'm waiting for the show!`],
        ['rs:styrmir', 1, `Shhh! I'm waiting for the show!`],
        ['rs:fur_trader:1316', 1, `I don't sell to outerlanders.`],
        ['rs:fish_monger', 1, `I don't sell to outerlanders.`],
        ['rs:lalli', 3, 'Uh.... okay...'],
        ['rs:longhall_bouncer', 1, 'Talent only, backstage.'],
        ['rs:manni_the_reveller', 4, 'He will speak for the tribe.'],
        ['rs:olaf_the_bard', 2, 'I am busy composing an epic.'],
        ['rs:peer_the_seer', 1, 'I have no interest in talking to you just now outerlander.'],
        ['rs:sigli_the_huntsman', 1, 'go and speak to the Chieftain.'],
        ['rs:sigmund_the_merchant', 4, 'In the longhall, outerlander.'],
        ['rs:skulgrimen', 2, 'Against our beliefs.'],
        ['rs:swensen_the_navigator', 4, 'This is our way.'],
        ['rs:thorvald_the_warrior', 1, 'I have nothing to say to the likes of you.'],
        ['rs:yrsa', 2, 'Our customs forbid it.'],
        ['rs:blanin', 2, 'Good day to you sir.'],
        ['rs:dron', 2, `Leave me or I'll destroy you!`],
    ] as [string, number, string][])(
        '%s has %d boxes to say',
        async (key, boxes, last) => {
            const said = await people.talk(key);
            expect(said).toHaveLength(boxes);
            expect(said.at(-1)).toContain(last);
        },
        PLAY,
    );

    it(
        'Svidi in the wood, where a black unicorn goes for whoever comes near and a blow ends a talk',
        async () => {
            await people.aloneWith('rs:svidi');
            const said = await people.talk('rs:svidi');
            expect(people.setUpon.map(npc => npc.key)).toEqual([]);
            expect(said).toHaveLength(5);
            expect(said.at(-1)).toContain('Okay, okay.');
        },
        PLAY,
    );

    it(
        'Thora at her bar, whose option is written "Talk to"',
        async () => {
            const said = await walker.talk(await people.goTo('rs:thora_the_barkeep'), [], 'Talk to');
            expect(said).toHaveLength(7);
            expect(said.at(-1)).toContain('it happens so rarely.');
        },
        PLAY,
    );

    it.each([
        [
            'rs:brundt_the_chieftain',
            ['What is this place?', 'Why will no-one talk to me?', `I don't want to become a Fremennik.`],
            'I thought perhaps you might have been different to all the others...',
        ],
        [
            'rs:brundt_the_chieftain',
            ['Do you have any quests?', `No, I'm not interested.`],
            'we feel the same about you. This is the way of the world.',
        ],
        ['rs:council_workman', ['Yes'], 'from that poison salesman guy at the tavern!'],
        ['rs:council_workman', ['No'], 'from that poison salesman guy at the tavern!'],
        [
            'rs:larrissa',
            ['With what?', 'But how can I help?', 'Sorry, just passing through'],
            'I just know something terrible has happened...',
        ],
        ['rs:larrissa', ['Sorry, just passing through'], 'I just know something terrible has happened...'],
    ] as [string, string[], string][])(
        '%s, asked %j',
        async (key, choices, last) => {
            expect((await people.talk(key, choices)).at(-1)).toContain(last);
        },
        PLAY,
    );
});

import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { MOVE_RESTRICTS } from '@engine/world/map/move-restrict';
import { dataPath } from './data-dir';

const NPCS = dataPath('config', 'npcs');
const configs: Record<string, { move_restrict?: string }> = Object.assign(
    {},
    ...(readdirSync(NPCS, { recursive: true }) as string[])
        .filter(file => file.endsWith('.json'))
        .map(file => JSON.parse(readFileSync(join(NPCS, file), 'utf8'))),
);

/** `move_restrict` by its source: Lost City's own for the id, or where 518 recordings of OSRS have the NPC of that name in that place, on its ground. */
const WALKS: Record<string, Record<string, string[]>> = {
    'Lost City 377': {
        blocked: ['rs:shark', 'rs:duck', 'rs:duck:45', 'rs:duckling', 'rs:will_o_the_wisp'],
        'blocked+normal': ['rs:gull', 'rs:ghast', 'rs:ghast:1053'],
        indoors: [
            'rs:a_abla',
            'rs:aemad',
            'rs:alkharid_dommik',
            'rs:alkharid_louie',
            'rs:alkharid_ranael',
            'rs:almera',
            'rs:apothecary',
            'rs:aubury',
            'rs:bailey',
            'rs:betty',
            'rs:billy_rehnison',
            'rs:brian',
            'rs:candle_maker',
            'rs:cap_n_izzy_no_beard',
            'rs:captain_rovin',
            'rs:cassie',
            'rs:chadwell',
            'rs:chancy:339',
            'rs:chemist',
            'rs:da_vinci:337',
            'rs:denulth',
            'rs:doric',
            'rs:dunstan',
            'rs:emily',
            'rs:fancy_dress_shop_owner',
            'rs:fat_tony',
            'rs:father_aereck',
            'rs:father_lawrence',
            'rs:father_urhney',
            'rs:fidelio',
            'rs:flynn',
            'rs:frenita',
            'rs:frincos',
            'rs:gaius',
            'rs:galahad',
            'rs:gerrant',
            'rs:grandpa_jack',
            'rs:guidor_s_wife',
            'rs:gypsy_aris',
            'rs:hairdresser',
            'rs:harry',
            'rs:herquin',
            'rs:hetty',
            'rs:hickton',
            'rs:hops:341',
            'rs:jaraah',
            'rs:jatix',
            'rs:jerico',
            'rs:jiminua',
            'rs:kanel',
            'rs:kortan',
            'rs:lowe',
            'rs:lumbridge_bob',
            'rs:lumbridge_castle_cook',
            'rs:luthas',
            'rs:magic_instructor',
            'rs:make_over_mage',
            'rs:martha_rehnison',
            'rs:master_crafter',
            'rs:milli_rehnison',
            'rs:morgan',
            'rs:noterazzo',
            'rs:nurse_sarah',
            'rs:observatory_assistant',
            'rs:observatory_professor',
            'rs:peksa',
            'rs:philop',
            'rs:pirate_jackie_the_fruit',
            'rs:priest',
            'rs:radimus_erkle',
            'rs:restless_ghost',
            'rs:rommik',
            'rs:sabreen',
            'rs:scavvo',
            'rs:shop_assistant',
            'rs:shop_assistant:525',
            'rs:shop_assistant:527',
            'rs:shop_assistant:529',
            'rs:shop_assistant:531',
            'rs:shop_assistant:533',
            'rs:shop_assistant:552',
            'rs:shop_keeper',
            'rs:shop_keeper:522',
            'rs:shop_keeper:524',
            'rs:shop_keeper:526',
            'rs:shop_keeper:528',
            'rs:shop_keeper:530',
            'rs:shop_keeper:532',
            'rs:shop_keeper:551',
            'rs:shop_keeper:555',
            'rs:sir_prysin',
            'rs:surgeon_general_tafani',
            'rs:tanner',
            'rs:ted_rehnison',
            'rs:thessalia',
            'rs:traiborn',
            'rs:trufitus',
            'rs:valaine',
            'rs:varrock_horvic',
            'rs:varrock_shop_assistant',
            'rs:varrock_zaff',
            'rs:wayne',
            'rs:wistan',
            'rs:wizard_cromperty',
            'rs:wydin',
            'rs:zahwa',
            'rs:zeke',
            'rs:zenesha',
        ],
        outdoors: ['rs:camel', 'rs:hans', 'rs:sergeant:1062'],
        nomove: ['rs:black_knight_titan'],
    },
    'Lost City 289, which 377 leaves without': {
        blocked: ['rs:gull:1322', 'rs:gull:1323', 'rs:gull:1324'],
        'blocked+normal': ['rs:gull:1325', 'rs:loar_shadow', 'rs:loar_shade'],
        indoors: [
            'rs:aberab',
            'rs:afflicted_razmire',
            'rs:afflicted_ulsquire',
            'rs:borrokar',
            'rs:derrik',
            'rs:freidir',
            'rs:hild',
            'rs:lanzig',
            'rs:penda',
            'rs:pontak',
            'rs:quartermaster',
            'rs:razmire_keelgan',
            'rs:servant',
            'rs:thorvald_the_warrior',
            'rs:trefaji',
            'rs:ulsquire_shauncy',
            'rs:yrsa',
        ],
        outdoors: ['rs:bird', 'rs:bird:1476', 'rs:breoca', 'rs:ceolburg', 'rs:hygd', 'rs:market_guard', 'rs:ocga', 'rs:warrior:1318'],
        nomove: [
            'rs:awowogei',
            'rs:bunkwicket',
            'rs:elf_tracker',
            'rs:foreman:1470',
            'rs:g_l_o_caranock:1428',
            'rs:lord_iorwerth',
            'rs:monkey_archer:1458',
            'rs:thistle',
            'rs:waydar:1409',
            'rs:waymottin',
        ],
    },
    'recorded on water alone': { blocked: ['rs:swan', 'rs:giant_bat:2482', 'rs:bald_headed_eagle', 'rs:gull:2726'] },
    'recorded on both': { 'blocked+normal': ['rs:light_creature', 'rs:will_o_the_wisp:1211', 'rs:will_o_the_wisp:1212', 'rs:crocodile'] },
};

describe('where the NPCs walk', () => {
    it.each(Object.entries(WALKS))('is as the source has it: %s', (_source, byRestrict) => {
        for (const [restrict, keys] of Object.entries(byRestrict)) {
            expect(keys.filter(key => configs[key]?.move_restrict !== restrict)).toEqual([]);
        }
    });

    it('leaves two shopkeepers of Canifis free, whom the recordings have out of doors too, against Lost City', () => {
        expect(['rs:rufus', 'rs:barker'].map(key => configs[key]?.move_restrict)).toEqual([undefined, undefined]);
    });

    it('is one of the ways there are, for whoever has it', () => {
        const ways: readonly (string | undefined)[] = MOVE_RESTRICTS;
        const unknown = Object.entries(configs).filter(
            ([, { move_restrict: restrict }]) => restrict !== undefined && !ways.includes(restrict),
        );
        expect(unknown.map(([key]) => key)).toEqual([]);
    });
});

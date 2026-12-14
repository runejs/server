import { describeStaffAndShield, describeWeaponParity, weaponCases } from './weapon-parity';

/**
 * The weapon parity matrix (two-handers, polearms, claws, the whip and staves); see `weapon-parity.ts`.
 */
describeWeaponParity(weaponCases.slice(15, 25).concat(weaponCases.filter(([name]) => name === 'mystic fire staff')));
describeStaffAndShield();

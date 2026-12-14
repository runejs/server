import { describeStaffAndShield, describeWeaponParity, weaponCases } from './weapon-parity';

/**
 * The weapon parity matrix (bows, crossbows and thrown weapons); see `weapon-parity.ts`.
 */
describeWeaponParity(weaponCases.slice(25).filter(([name]) => name !== 'mystic fire staff'));

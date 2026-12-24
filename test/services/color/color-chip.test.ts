/**
 * ArtistAssistApp
 * Copyright (C) 2023-2026  Eugene Khyst
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program.  If not, see <http://www.gnu.org/licenses/>.
 */

import {toHexString} from '@eugene-khyst/artistassistapp-color-mixer';
import {describe, expect, it} from 'vitest';

import {getChipStops, getChipTextColor} from '@/services/color/color-chip';

const MASSTONE = '060D29';
const UNDERTONES = ['074777', '166996', '5DA7C2', 'A9D3E2'];

describe('color chip', () => {
  it.each([1, 2, 3, 4])('spreads the masstone and %i undertones evenly', n => {
    const hexes = [MASSTONE, ...UNDERTONES.slice(0, n)];
    expect(getChipStops(hexes)).toEqual(
      hexes.map((hex, i) => ({offset: i / n, hex: toHexString(hex)}))
    );
  });

  it('uses the higher contrast text color on the center stop', () => {
    expect(getChipTextColor('042B60', ['7CC5E4', 'BEE3F2'])).toBe('#000');
    expect(getChipTextColor(MASSTONE, UNDERTONES)).toBe('#fff');
  });

  it('reads the part count against the sRGB midpoint between stops', () => {
    expect(getChipTextColor('#000', ['#ddd'])).toBe('#fff');
    expect(getChipTextColor('#000', ['#fff'])).toBe('#000');
    expect(getChipTextColor('#000', ['#333', '#999', '#fff'])).toBe('#fff');
  });

  it('chooses contrasting text for solid chips too', () => {
    expect(getChipTextColor('#757575')).toBe('#fff');
    expect(getChipTextColor('#767676')).toBe('#000');
  });
});

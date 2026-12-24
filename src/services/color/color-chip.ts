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

import {
  getRgbLuminance,
  hexToRgb,
  type RgbTuple,
  toHexString,
} from '@eugene-khyst/artistassistapp-color-mixer';

interface ChipStop {
  offset: number;
  hex: string;
}

export function getChipStops(hexes: readonly string[]): ChipStop[] {
  return hexes.map((hex, i) => ({offset: i / (hexes.length - 1), hex: toHexString(hex)}));
}

function getChipMiddleRgb(hex: string, undertones: readonly string[]): RgbTuple {
  const colors = [hex, ...undertones];
  const middle = undertones.length / 2;
  // SVG interpolates the two surrounding stops in sRGB.
  const [r1, g1, b1] = hexToRgb(colors[Math.floor(middle)]!);
  const [r2, g2, b2] = hexToRgb(colors[Math.ceil(middle)]!);
  return [(r1 + r2) / 2, (g1 + g2) / 2, (b1 + b2) / 2];
}

export function getChipTextColor(hex: string, undertones: readonly string[] = []): string {
  const luminance = getRgbLuminance(...getChipMiddleRgb(hex, undertones));
  const contrastWithBlack = (luminance + 0.05) / 0.05;
  const contrastWithWhite = 1.05 / (luminance + 0.05);
  return contrastWithBlack >= contrastWithWhite ? '#000' : '#fff';
}

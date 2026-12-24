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
  Colorant,
  type ColorDefinition,
  ColorType,
  type CustomColorBrandSource,
  evaluateColorWarmth,
  fitAbsorptionScattering,
  hasWhiteName,
  hexToRgb,
  isMixable,
  isValidUndertone,
  PAPER_WHITE,
  rgbToOklch,
  type RgbTuple,
  sortHexesByLightness,
  TINT_WHITE,
} from '@eugene-khyst/artistassistapp-color-mixer';

import type {ArrayElement} from '@/utils/array';

type CustomColorSource = ArrayElement<CustomColorBrandSource['colors']>;

function getUndertoneWhite(type: ColorType): RgbTuple {
  return type === ColorType.WatercolorPaint ? PAPER_WHITE : TINT_WHITE;
}

export function isValidCustomUndertone(hex: string, swatch: string, type: ColorType): boolean {
  return isValidUndertone(hex, swatch, getUndertoneWhite(type));
}

// Only the editor sorts before saving or exporting. Restores must preserve the cloud state hash.
export function sortBrandUndertonesByLightness(
  brand: CustomColorBrandSource
): CustomColorBrandSource {
  if (!brand.type || !isMixable(brand.type) || !brand.colors) {
    return brand;
  }
  return {
    ...brand,
    colors: brand.colors.map(color =>
      color.undertones ? {...color, undertones: sortHexesByLightness(color.undertones)} : color
    ),
  };
}

export function toCustomColorDefinition(
  {id, name, hex, undertones, opacity}: CustomColorSource,
  type?: ColorType
): ColorDefinition {
  const rgb = hexToRgb(hex);
  const masstone = Colorant.fromRgb(...rgb);
  // Keep legacy swatches in the source even if they can't describe a tint or wash.
  const valid =
    type && isMixable(type)
      ? undertones?.filter(swatch => isValidCustomUndertone(hex, swatch, type))
      : undefined;
  const coefficients =
    type && valid?.length
      ? fitAbsorptionScattering(
          masstone,
          valid.map(swatch => Colorant.fromRgb(...hexToRgb(swatch))),
          Colorant.fromRgb(...getUndertoneWhite(type))
        )
      : undefined;
  return {
    id,
    name,
    hex,
    rho: [...masstone.toRho()],
    ...coefficients,
    undertones,
    opacity,
    warmth: evaluateColorWarmth(rgbToOklch(...rgb)),
    isWhite: (!!name && hasWhiteName(name)) || undefined,
  };
}

// Sort only the display copy. The original swatch order is part of the cloud state hash.
export function prepareCustomColor(color: ColorDefinition, type: ColorType): ColorDefinition {
  if (!isMixable(type)) {
    if (!color.undertones && !color.k && !color.s) {
      return color;
    }
    const {k: _k, s: _s, undertones: _undertones, ...rest} = color;
    return rest;
  }
  const {undertones} = color;
  if (!undertones?.length) {
    return color;
  }
  const needsFit =
    !color.k ||
    !color.s ||
    undertones.some(swatch => !isValidCustomUndertone(color.hex, swatch, type));
  const fitted = needsFit ? toCustomColorDefinition(color, type) : color;
  return {...fitted, undertones: sortHexesByLightness(undertones)};
}

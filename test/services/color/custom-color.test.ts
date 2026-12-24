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
  fitAbsorptionScattering,
  hexToRgb,
  PAPER_WHITE,
  TINT_WHITE,
} from '@eugene-khyst/artistassistapp-color-mixer';
import {describe, expect, it} from 'vitest';

import {
  fromCustomColorBrandSource,
  parseCloudState,
  serializeCloudState,
  toCustomColorBrandSource,
} from '@/services/cloud/cloud-state';
import {EMPTY_CLOUD_STATE} from '@/services/cloud/types';
import {fetchColors} from '@/services/color/color-queries';
import {
  sortBrandUndertonesByLightness,
  toCustomColorDefinition,
} from '@/services/color/custom-color';
import {saveCustomColorBrands} from '@/services/db/custom-brand-db';

const blue = {id: 1, name: 'Blue', hex: '#060D29'};
const undertones = ['#4182B6', 'A2CCEC'];
const paint = {...blue, undertones};
const masstone = Colorant.fromRgb(...hexToRgb(blue.hex));
const swatches = undertones.map(hex => Colorant.fromRgb(...hexToRgb(hex)));
const paper = Colorant.fromRgb(...PAPER_WHITE);
const tintWhite = Colorant.fromRgb(...TINT_WHITE);

describe('custom paint swatches', () => {
  it.each([
    ColorType.WatercolorPaint,
    ColorType.OilPaint,
    ColorType.AcrylicPaint,
    ColorType.Gouache,
    ColorType.AcrylicGouache,
  ])('fits the swatches for %s and restores them from the source alone', type => {
    const brand = {type, name: 'Paints', colors: [paint]};
    const stored = fromCustomColorBrandSource(brand);
    const color = stored.colors![0]!;
    const white = type === ColorType.WatercolorPaint ? paper : tintWhite;
    expect(color).toMatchObject(fitAbsorptionScattering(masstone, swatches, white));
    const fitted = Colorant.fromColor(color);
    expect(fitted.toRgbTuple()).toEqual(masstone.toRgbTuple());
    const tintRgb = (color: Colorant) => Colorant.mixKM([color, white], [[1, 1]])[0]!.toRgbTuple();
    expect(tintRgb(fitted)).not.toEqual(tintRgb(masstone));
    const source = toCustomColorBrandSource(stored);
    expect(source).toEqual(brand);
    const json = serializeCloudState({...EMPTY_CLOUD_STATE, customBrands: [source]});
    const restored = parseCloudState(json)!.customBrands[0]!;
    expect(fromCustomColorBrandSource(restored)).toEqual(stored);
  });

  it.each([ColorType.DryPastel, ColorType.ColoredPencils, ColorType.AcrylicMarkers])(
    'keeps imported swatches without fitting them for %s',
    type => {
      const color = toCustomColorDefinition(paint, type);
      expect(color.undertones).toEqual(undertones);
      expect(color.k).toBeUndefined();
      expect(color.s).toBeUndefined();
    }
  );

  it.each([
    [ColorType.WatercolorPaint, '#f7f5ef', paper],
    [ColorType.OilPaint, 'F4F4F1', tintWhite],
  ] as const)('ignores white samples in %s without changing the source', (type, hex, white) => {
    const invalid = {...blue, undertones: [hex, '#FFF']};
    const color = toCustomColorDefinition(invalid, type);
    expect(color.undertones).toEqual(invalid.undertones);
    expect(color.k).toBeUndefined();
    expect(color.s).toBeUndefined();
    const mixed = {...paint, undertones: [...invalid.undertones, ...undertones]};
    const fitted = toCustomColorDefinition(mixed, type);
    expect(fitted).toMatchObject(fitAbsorptionScattering(masstone, swatches, white));
  });

  it('discards stored coefficients fitted from bare paper', async () => {
    const type = ColorType.WatercolorPaint;
    const stale = {...toCustomColorDefinition(paint, type), undertones: ['F7F5EF']};
    await saveCustomColorBrands([{id: 447, type, name: 'Paints', colors: [stale]}]);
    const [color] = await fetchColors(type, 'custom:447', null);
    expect(color?.undertones).toEqual(stale.undertones);
    expect(color?.s).toBeUndefined();
    expect(color?.k).toBeUndefined();
  });

  it('drops fitted coefficients after the final wash is removed', () => {
    const fitted = toCustomColorDefinition(paint, ColorType.WatercolorPaint);
    const cleared = toCustomColorDefinition({...fitted, undertones: []}, ColorType.WatercolorPaint);
    expect(cleared).toEqual({
      ...toCustomColorDefinition(blue, ColorType.WatercolorPaint),
      undertones: [],
    });
  });

  it('preserves old swatches but excludes those no lighter than the paint from the fit', () => {
    const mixed = {...paint, undertones: [blue.hex, '000', ...undertones]};
    const color = toCustomColorDefinition(mixed, ColorType.OilPaint);
    expect(color.undertones).toEqual(mixed.undertones);
    expect(color).toMatchObject(fitAbsorptionScattering(masstone, swatches, tintWhite));
  });

  it('saves washes in display order without reordering the open form or hidden swatches', () => {
    const type = ColorType.WatercolorPaint;
    const brand = {type, colors: [{...blue, undertones: [...undertones].reverse()}]};
    const saved = sortBrandUndertonesByLightness(brand);
    expect(saved.colors).toEqual([paint]);
    expect(brand.colors[0]?.undertones).toEqual([...undertones].reverse());
    const pencils = {...brand, type: ColorType.ColoredPencils};
    expect(sortBrandUndertonesByLightness(pencils)).toEqual(pencils);
  });

  it('orders custom tints by Oklab lightness without changing the fit', async () => {
    const type = ColorType.OilPaint;
    const source = {...blue, undertones: ['00FF00', '#FF0000', '0000FF']};
    const fitted = toCustomColorDefinition(source, type);
    await saveCustomColorBrands([{id: 446, type, name: 'Paints', colors: [fitted]}]);

    const [color] = await fetchColors(type, 'custom:446', null);
    expect(color).toEqual({...fitted, undertones: ['0000FF', '#FF0000', '00FF00']});
  });

  it('hides stored swatches and coefficients for non-mixable media when loaded', async () => {
    const type = ColorType.ColoredPencils;
    const fitted = toCustomColorDefinition(paint, ColorType.OilPaint);
    await saveCustomColorBrands([{id: 448, type, name: 'Pencils', colors: [fitted]}]);

    const [color] = await fetchColors(type, 'custom:448', null);
    expect(color?.undertones).toBeUndefined();
    expect(color?.k).toBeUndefined();
    expect(color?.s).toBeUndefined();
  });

  it('fits an already stored custom brand when the mixer first loads it', async () => {
    const type = ColorType.WatercolorPaint;
    const legacy: ColorDefinition = {...paint, rho: [...masstone.toRho()]};
    await saveCustomColorBrands([{id: 445, type, name: 'Legacy', colors: [legacy]}]);
    const [color] = await fetchColors(type, 'custom:445', null);
    expect(color).toMatchObject(fitAbsorptionScattering(masstone, swatches, paper));
  });
});

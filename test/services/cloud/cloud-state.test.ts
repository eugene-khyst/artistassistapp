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
  type Color,
  type ColorMixture,
  ColorOpacity,
  ColorType,
  RHO_SIZE,
} from '@eugene-khyst/artistassistapp-color-mixer';
import {describe, expect, it} from 'vitest';

import {
  createCloudState,
  fromCustomColorBrandSource,
  parseCloudState,
  serializeAndHashCloudState,
  serializeCloudState,
  toCustomColorBrandSource,
} from '@/services/cloud/cloud-state';
import {EMPTY_CLOUD_STATE} from '@/services/cloud/types';
import type {ImageMetadata} from '@/services/image/image-file';
import {validateCloudState, validateCustomColorBrandJson} from '@/services/validation';

const FIRST_DIGEST = '1'.repeat(64);
const SECOND_DIGEST = '2'.repeat(64);
const LAYER_RHO = Float64Array.from({length: RHO_SIZE}, (_, i) => (i + 1) / RHO_SIZE);

function image(digest: string, name: string, date: Date): ImageMetadata {
  return {digest, name, type: 'image/png', date};
}

function stateFromImages(images: ImageMetadata[]) {
  return createCloudState({customBrands: [], colorSets: [], images, colorMixtures: []});
}

function mixture(id: number, imageFileDigest: string, date: Date): ColorMixture {
  return {
    id,
    key: `mixture-${id}`,
    type: ColorType.OilPaint,
    colorMixtureRgb: [1, 2, 3],
    parts: [],
    whiteFraction: [0, 1],
    tintRgb: [1, 2, 3],
    consistency: [1, 1],
    layerRgb: [1, 2, 3],
    layerRho: LAYER_RHO,
    imageFileDigest,
    date,
  };
}

describe('cloud state', () => {
  it('produces the same canonical state regardless of image dates and input order', () => {
    const first = stateFromImages([
      image(SECOND_DIGEST, 'second.png', new Date('2025-01-01T00:00:00.000Z')),
      image(FIRST_DIGEST, 'first.png', new Date('2025-02-01T00:00:00.000Z')),
    ]);
    const second = stateFromImages([
      image(FIRST_DIGEST, 'first.png', new Date('2030-01-01T00:00:00.000Z')),
      image(SECOND_DIGEST, 'second.png', new Date('2030-02-01T00:00:00.000Z')),
    ]);

    expect(first).toEqual(second);
    expect(first.images.map(({digest}) => digest)).toEqual([FIRST_DIGEST, SECOND_DIGEST]);
  });

  it('canonicalizes brands, color sets, mixtures, dates, and typed reflectance arrays', () => {
    const early = new Date('2025-01-01T00:00:00.000Z');
    const late = new Date('2030-01-01T00:00:00.000Z');
    const first = createCloudState({
      customBrands: [
        {id: 2, name: 'Second brand', date: early},
        {id: 1, name: 'First brand', date: late},
      ],
      colorSets: [
        {id: 2, name: 'Second set', date: early},
        {id: 1, name: 'First set', date: late},
      ],
      images: [],
      colorMixtures: [mixture(2, 'b', early), mixture(1, 'a', late)],
    });
    const second = createCloudState({
      customBrands: [
        {id: 1, name: 'First brand', date: early},
        {id: 2, name: 'Second brand', date: late},
      ],
      colorSets: [
        {id: 1, name: 'First set', date: early},
        {id: 2, name: 'Second set', date: late},
      ],
      images: [],
      colorMixtures: [mixture(1, 'a', early), mixture(2, 'b', late)],
    });

    expect(first).toEqual(second);
    expect(first.customBrands.map(({id}) => id)).toEqual([1, 2]);
    expect(first.colorSets.map(({id}) => id)).toEqual([1, 2]);
    expect(first.colorMixtures.map(({id}) => id)).toEqual([1, 2]);
    expect(first.colorMixtures[0]?.layerRho).toEqual([...LAYER_RHO]);
  });

  it('changes the hash when serialized content changes', async () => {
    const original = stateFromImages([
      image(FIRST_DIGEST, 'first.png', new Date('2025-01-01T00:00:00.000Z')),
    ]);
    const renamed = stateFromImages([
      image(FIRST_DIGEST, 'renamed.png', new Date('2025-01-01T00:00:00.000Z')),
    ]);

    expect((await serializeAndHashCloudState(original)).hash).not.toBe(
      (await serializeAndHashCloudState(renamed)).hash
    );
  });

  it('round-trips serialized state', () => {
    const state = stateFromImages([
      image(FIRST_DIGEST, 'first.png', new Date('2025-01-01T00:00:00.000Z')),
    ]);

    expect(parseCloudState(serializeCloudState(state))).toEqual(state);
  });

  it('round-trips a focal point and hashes a photo without one as before', async () => {
    const date = new Date('2025-01-01T00:00:00.000Z');
    const withoutFocalPoint = stateFromImages([image(FIRST_DIGEST, 'first.png', date)]);
    const withFocalPoint = stateFromImages([
      {...image(FIRST_DIGEST, 'first.png', date), focalPoint: {x: 0.25, y: 0.75}},
    ]);

    expect(parseCloudState(serializeCloudState(withFocalPoint))).toEqual(withFocalPoint);
    expect(serializeCloudState(withoutFocalPoint)).toBe(
      `{"colorMixtures":[],"colorSets":[],"customBrands":[],"images":[{"digest":"${FIRST_DIGEST}","name":"first.png","type":"image/png"}]}`
    );
    expect((await serializeAndHashCloudState(withFocalPoint)).hash).not.toBe(
      (await serializeAndHashCloudState(withoutFocalPoint)).hash
    );
  });
});

describe('external state validation', () => {
  it('rejects malformed JSON and incomplete state objects', () => {
    expect(parseCloudState('{')).toBeUndefined();
    expect(validateCloudState({images: []})).toBeUndefined();
  });

  it('rejects invalid image and color-mixture shapes', () => {
    expect(
      validateCloudState({
        ...EMPTY_CLOUD_STATE,
        images: [{digest: 42, type: 'image/png'}],
      })
    ).toBeUndefined();
    expect(
      validateCloudState({
        ...EMPTY_CLOUD_STATE,
        images: [{digest: 'invalid', type: 'image/png'}],
      })
    ).toBeUndefined();
    expect(
      validateCloudState({
        ...EMPTY_CLOUD_STATE,
        images: [{digest: FIRST_DIGEST, type: ''}],
      })
    ).toBeUndefined();
    expect(
      validateCloudState({
        ...EMPTY_CLOUD_STATE,
        images: [{digest: FIRST_DIGEST, type: 'image/png', focalPoint: {x: 1.5, y: 0}}],
      })
    ).toBeUndefined();
    expect(
      validateCloudState({
        ...EMPTY_CLOUD_STATE,
        colorMixtures: [{}],
      })
    ).toBeUndefined();
  });

  it.each(['oops', '#1234', 'fffffff', '##fff', '12345g', ''])(
    'rejects an invalid undertone %j in a custom brand or backup',
    hex => {
      const brand = {colors: [{id: 1, name: 'Red', hex: '#f00', undertones: ['FCC', hex]}]};

      expect(validateCustomColorBrandJson(brand)).toBeUndefined();
      expect(validateCloudState({...EMPTY_CLOUD_STATE, customBrands: [brand]})).toBeUndefined();
    }
  );

  it("keeps undertones in a custom brand's JSON", () => {
    const source = {
      name: 'Custom',
      colors: [
        {id: 1, name: 'Red', hex: '#ff0000', undertones: ['f80', '#Fcc', 'FF8080', '#ffb0b0']},
      ],
    };

    expect(validateCustomColorBrandJson(source)).toEqual(source);
  });

  it('accepts a custom brand source without derived reflectance values', () => {
    expect(
      validateCustomColorBrandJson({
        name: 'Custom',
        colors: [{id: 1, name: 'Red', hex: '#ff0000'}],
      })
    ).toEqual({
      name: 'Custom',
      colors: [{id: 1, name: 'Red', hex: '#ff0000'}],
    });
  });

  it.each([
    ColorOpacity.Transparent,
    ColorOpacity.SemiTransparent,
    ColorOpacity.SemiOpaque,
    ColorOpacity.Opaque,
  ])('accepts supported custom-brand opacity %s', opacity => {
    const source = {
      name: 'Custom',
      colors: [{id: 1, name: 'Red', hex: '#ff0000', opacity}],
    };

    expect(validateCustomColorBrandJson(source)).toEqual(source);
  });

  it.each([0, -1, 1.5, 5, 100])(
    'accepts unsupported opacity %s in custom-brand imports, leaving the fallback to use',
    opacity => {
      const source = {
        name: 'Custom',
        colors: [{id: 1, name: 'Red', hex: '#ff0000', opacity}],
      };

      expect(validateCustomColorBrandJson(source)).toEqual(source);
    }
  );

  it.each(['Opaque', null])('rejects non-numeric opacity %s in custom-brand imports', opacity => {
    expect(
      validateCustomColorBrandJson({
        name: 'Custom',
        colors: [{id: 1, name: 'Red', hex: '#ff0000', opacity}],
      })
    ).toBeUndefined();
  });

  it('preserves legacy cloud opacity values without changing the state hash', async () => {
    const state = {
      ...EMPTY_CLOUD_STATE,
      customBrands: [{id: 1, colors: [{id: 1, name: 'Red', hex: '#ff0000', opacity: 0}]}],
    };
    const {json, hash} = await serializeAndHashCloudState(state);
    const parsed = parseCloudState(json);

    expect(parsed).toEqual(state);
    expect((await serializeAndHashCloudState(parsed!)).hash).toBe(hash);
  });

  describe('saved mixture colors', () => {
    const color: Color = {
      brand: 1,
      id: 1,
      name: 'Blue',
      rgb: [40, 60, 160],
      rho: new Array<number>(RHO_SIZE).fill(0.2),
      undertones: ['3050C0'],
    };
    const k = new Array<number>(RHO_SIZE).fill(0);
    const s = new Array<number>(RHO_SIZE).fill(1);
    const stateWithColor = (paint: Color) =>
      createCloudState({
        customBrands: [],
        images: [],
        colorSets: [],
        colorMixtures: [
          {
            ...mixture(1, FIRST_DIGEST, new Date(0)),
            parts: [{color: paint, part: 1}],
            white: paint,
          },
        ],
      });

    it('preserves colors with and without optical coefficients', () => {
      for (const paint of [color, {...color, k, s}]) {
        const parsed = parseCloudState(serializeCloudState(stateWithColor(paint)));

        expect(parsed?.colorMixtures[0]?.parts[0]?.color).toEqual(paint);
        expect(parsed?.colorMixtures[0]?.white).toEqual(paint);
      }
    });

    it('preserves the cloud hash of a tint with a marked white', async () => {
      const state = stateWithColor({...color, isWhite: false});
      const tint = state.colorMixtures[0]!;
      tint.white = {
        brand: 1,
        id: 2,
        name: 'Titanium White',
        rgb: [255, 255, 255],
        rho: new Array<number>(RHO_SIZE).fill(1),
        isWhite: true,
      };
      tint.whiteFraction = [1, 2];

      const {json, hash} = await serializeAndHashCloudState(state);
      const parsed = parseCloudState(json);

      expect(parsed?.colorMixtures[0]?.white?.isWhite).toBe(true);
      expect(parsed?.colorMixtures[0]?.parts[0]?.color.isWhite).toBe(false);
      expect((await serializeAndHashCloudState(parsed!)).hash).toBe(hash);
    });

    it('rejects a non-finite layer reflectance', () => {
      const state = stateWithColor(color);
      state.colorMixtures[0]!.layerRho = [...color.rho.slice(1), Infinity];

      expect(validateCloudState(state)).toBeUndefined();
    });

    it.each([
      ['short reflectance', {rho: color.rho.slice(1)}],
      ['infinite reflectance', {rho: [...color.rho.slice(1), Infinity]}],
      ['invalid undertone', {undertones: ['oops']}],
      ['missing scattering', {k}],
      ['missing absorption', {s}],
      ['short absorption', {k: k.slice(1), s}],
      ['long scattering', {k, s: [...s, 1]}],
      ['negative absorption', {k: [...k.slice(1), -1], s}],
      ['zero scattering', {k, s: [...s.slice(1), 0]}],
      ['infinite absorption', {k: [...k.slice(1), Infinity], s}],
      ['infinite scattering', {k, s: [...s.slice(1), Infinity]}],
    ] satisfies [string, Partial<Color>][])('rejects %s', (_, fields) => {
      expect(validateCloudState(stateWithColor({...color, ...fields}))).toBeUndefined();
    });
  });

  it('reconstructs derived reflectance without adding it to the cloud source', () => {
    const source = {
      id: 1,
      type: ColorType.OilPaint,
      name: 'Custom',
      colors: [{id: 1, name: 'Red', hex: '#ff0000'}],
    };

    const stored = fromCustomColorBrandSource(source);

    expect(stored.colors?.[0]?.rho.length).toBeGreaterThan(0);
    expect(toCustomColorBrandSource(stored)).toEqual(source);
  });

  it("preserves the order of a custom color's undertones on import and export", () => {
    const undertones = ['FFC0C0', 'FF8080'];
    const source = {
      id: 1,
      type: ColorType.OilPaint,
      name: 'Custom',
      colors: [{id: 1, name: 'Red', hex: '#ff0000', undertones}],
    };

    const stored = fromCustomColorBrandSource(source);

    expect(stored.colors?.[0]?.undertones).toEqual(undertones);
    expect(toCustomColorBrandSource(stored).colors?.[0]?.undertones).toEqual(undertones);
  });
});

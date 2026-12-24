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
  ColorOpacity,
  ColorType,
  ColorWarmth,
  RHO_SIZE,
} from '@eugene-khyst/artistassistapp-color-mixer';
import * as v from 'valibot';

import type {CloudState, CustomColorBrandJson} from '@/services/cloud/types';

const RgbTupleSchema = v.tuple([v.number(), v.number(), v.number()]);

const FractionSchema = v.tuple([v.number(), v.number()]);

const HexSchema = v.pipe(v.string(), v.regex(/^#?[a-f\d]{3}(?:[a-f\d]{3})?$/i));
const UndertonesSchema = v.optional(v.array(HexSchema));

const CloudCustomColorSchema = v.object({
  id: v.number(),
  name: v.string(),
  hex: HexSchema,
  undertones: UndertonesSchema,
  // Any number passes: toColorSet falls back to the default, and legacy cloud hashes stay unchanged.
  opacity: v.optional(v.number()),
  warmth: v.optional(v.number()),
});

const CloudCustomColorBrandSchema = v.object({
  id: v.optional(v.number()),
  type: v.optional(v.enum(ColorType)),
  name: v.optional(v.string()),
  colors: v.optional(v.array(CloudCustomColorSchema)),
});

const ColorSetSchema = v.object({
  id: v.optional(v.number()),
  type: v.optional(v.enum(ColorType)),
  name: v.optional(v.string()),
  brands: v.optional(v.array(v.number())),
  standardColorSet: v.optional(
    v.union([v.tuple([v.number(), v.string()]), v.tuple([v.literal(0)])])
  ),
  colors: v.optional(v.record(v.string(), v.array(v.number()))),
});

const ImageMetadataSchema = v.object({
  type: v.pipe(v.string(), v.minLength(1)),
  name: v.optional(v.string()),
  digest: v.pipe(v.string(), v.regex(/^[\da-f]{64}$/)),
  maxColors: v.optional(v.number()),
  focalPoint: v.optional(
    v.object({
      x: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
      y: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
    })
  ),
});

const ReflectanceSchema = v.pipe(v.array(v.pipe(v.number(), v.finite())), v.length(RHO_SIZE));

const AbsorptionSchema = v.pipe(
  ReflectanceSchema,
  v.everyItem((value: number) => value >= 0)
);

const ScatteringSchema = v.pipe(
  ReflectanceSchema,
  v.everyItem((value: number) => value > 0)
);

const ColorSchema = v.pipe(
  v.object({
    brand: v.number(),
    id: v.number(),
    name: v.string(),
    rgb: RgbTupleSchema,
    rho: ReflectanceSchema,
    k: v.optional(AbsorptionSchema),
    s: v.optional(ScatteringSchema),
    undertones: UndertonesSchema,
    opacity: v.optional(v.enum(ColorOpacity)),
    warmth: v.optional(v.enum(ColorWarmth)),
    isWhite: v.optional(v.boolean()),
  }),
  v.check(({k, s}) => !!k === !!s)
);

const ColorMixtureSchema = v.object({
  id: v.optional(v.number()),
  key: v.string(),
  name: v.optional(v.nullable(v.string())),
  type: v.enum(ColorType),
  colorMixtureRgb: RgbTupleSchema,
  parts: v.array(
    v.object({
      color: ColorSchema,
      part: v.number(),
    })
  ),
  whiteFraction: FractionSchema,
  white: v.optional(v.nullable(ColorSchema)),
  tintRgb: RgbTupleSchema,
  consistency: FractionSchema,
  underlayerRgb: v.optional(v.nullable(RgbTupleSchema)),
  layerRgb: RgbTupleSchema,
  layerRho: ReflectanceSchema,
  imageFileDigest: v.optional(v.nullable(v.string())),
  samplingArea: v.optional(
    v.nullable(
      v.object({
        x: v.number(),
        y: v.number(),
        diameter: v.number(),
      })
    )
  ),
});

const CloudStateSchema = v.object({
  customBrands: v.array(CloudCustomColorBrandSchema),
  colorSets: v.array(ColorSetSchema),
  images: v.array(ImageMetadataSchema),
  colorMixtures: v.array(ColorMixtureSchema),
});

const CustomColorBrandJsonSchema = v.omit(CloudCustomColorBrandSchema, ['id']);

export function validateCloudState(value: unknown): CloudState | undefined {
  const result = v.safeParse(CloudStateSchema, value);
  return result.success ? result.output : undefined;
}

export function validateCustomColorBrandJson(value: unknown): CustomColorBrandJson | undefined {
  const result = v.safeParse(CustomColorBrandJsonSchema, value);
  return result.success ? result.output : undefined;
}

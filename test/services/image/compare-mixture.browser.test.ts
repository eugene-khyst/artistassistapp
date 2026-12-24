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
  linearizeRgbChannel,
  PAPER_WHITE,
  type RgbTuple,
  unlinearizeRgbChannel,
} from '@eugene-khyst/artistassistapp-color-mixer';
import {Rectangle, Vector} from '@eugene-khyst/artistassistapp-image-processing/math/geometry';
import {describe, expect, it} from 'vitest';

import {
  findMixtureRegions,
  MixturePhotoProblem,
  sampleMixturePhoto,
} from '@/services/image/compare-mixture';

function photo() {
  const canvas = new OffscreenCanvas(320, 160);
  const context = canvas.getContext('2d')!;
  const reference: RgbTuple = [230, 210, 190];
  const target: RgbTuple = [60, 110, 150];
  const photographed = target.map((v, i) =>
    unlinearizeRgbChannel(
      (linearizeRgbChannel(v) * linearizeRgbChannel(reference[i]!)) /
        linearizeRgbChannel(PAPER_WHITE[i]!)
    )
  );
  context.fillStyle = `rgb(${reference.join(',')})`;
  context.fillRect(0, 0, 160, 160);
  context.fillStyle = `rgb(${photographed.join(',')})`;
  context.fillRect(160, 0, 160, 160);
  return {canvas, target, reference};
}

describe('mixture photo comparison', () => {
  it('detects editable areas and corrects the average of the selected mixture', () => {
    const {canvas, target, reference} = photo();
    const regions = findMixtureRegions(canvas, target);
    const samples = sampleMixturePhoto(canvas, regions);
    expect(samples.problem).toBeNull();
    expect(samples.reference).toEqual(reference);
    samples.mixture!.forEach((value, i) => {
      expect(Math.abs(value - target[i]!)).toBeLessThanOrEqual(1);
    });
  });

  it('withholds a mixture on a photo of blank paper until a sample is placed', () => {
    const {canvas, target} = photo();
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#eee';
    context.fillRect(0, 0, canvas.width, canvas.height);
    const regions = findMixtureRegions(canvas, target);
    expect(regions[0]).not.toBeNull();
    expect(regions[1]).toBeNull();
    expect(sampleMixturePhoto(canvas, regions)).toMatchObject({
      mixture: null,
      problem: MixturePhotoProblem.MissingRegions,
    });
  });

  it('ignores transparent areas in both automatic and manual samples', () => {
    const {canvas, target, reference} = photo();
    const context = canvas.getContext('2d')!;
    context.clearRect(160, 0, 80, 160);
    const paper = Rectangle.fromTopLeft(Vector.ZERO, 32, 32);
    const empty = Rectangle.fromTopLeft(new Vector(160, 0), 32, 32);
    const mixed = Rectangle.fromTopLeft(new Vector(224, 0), 32, 32);
    const detected = findMixtureRegions(canvas, target);
    const automatic = sampleMixturePhoto(canvas, detected);
    expect(automatic.reference).toEqual(reference);
    expect(automatic.problem).toBeNull();
    expect(sampleMixturePhoto(canvas, [paper, mixed])).toEqual(automatic);
    for (const regions of [
      [paper, empty],
      [empty, paper],
    ] as const) {
      expect(sampleMixturePhoto(canvas, regions)).toEqual({
        reference: null,
        mixture: null,
        problem: MixturePhotoProblem.MissingRegions,
      });
    }
  });

  it('infers white and mixture regardless of rectangle order', () => {
    const {canvas} = photo();
    const white = Rectangle.fromTopLeft(Vector.ZERO, 100, 100);
    const mix = Rectangle.fromTopLeft(new Vector(180, 0), 100, 100);
    const forward = sampleMixturePhoto(canvas, [white, mix]);
    expect(sampleMixturePhoto(canvas, [mix, white])).toEqual(forward);
    expect(forward.problem).toBeNull();
  });

  it('averages the whole selected area, including its right-hand half', () => {
    const {canvas} = photo();
    const context = canvas.getContext('2d')!;
    context.fillStyle = 'rgb(200,50,50)';
    context.fillRect(240, 0, 80, 160);
    const regions = [
      Rectangle.fromTopLeft(Vector.ZERO, 100, 100),
      Rectangle.fromTopLeft(new Vector(160, 0), 160, 100),
    ] as const;
    const full = sampleMixturePhoto(canvas, regions).mixture!;
    const left = sampleMixturePhoto(canvas, [
      regions[0],
      Rectangle.fromTopLeft(new Vector(160, 0), 80, 100),
    ]).mixture!;
    expect(full[0]).toBeGreaterThan(left[0]);
    expect(full[2]).toBeLessThan(left[2]);
  });

  it('withholds recommendations for overlapping areas or a dark reference', () => {
    const {canvas} = photo();
    const reference = Rectangle.fromTopLeft(Vector.ZERO, 100, 100);
    expect(sampleMixturePhoto(canvas, [reference, reference]).problem).toBe(
      MixturePhotoProblem.OverlappingRegions
    );
    canvas.getContext('2d')!.fillStyle = '#111';
    canvas.getContext('2d')!.fillRect(0, 0, 320, 160);
    const result = sampleMixturePhoto(canvas, [
      reference,
      Rectangle.fromTopLeft(new Vector(180, 0), 100, 100),
    ]);
    expect(result.problem).toBe(MixturePhotoProblem.InvalidReference);
    expect(result.mixture).toBeNull();
  });

  it('samples the detected pure white paper and saturated red paint without swapping them', () => {
    const {canvas} = photo();
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, 160, 160);
    context.fillStyle = '#ff2010';
    context.fillRect(160, 0, 160, 160);
    const regions = findMixtureRegions(canvas, [255, 32, 16]);
    expect(regions[0]!.bottomRight.x).toBeLessThanOrEqual(160);
    expect(regions[1]!.topLeft.x).toBeGreaterThanOrEqual(160);
    expect(sampleMixturePhoto(canvas, regions)).toMatchObject({
      reference: [255, 255, 255],
      problem: null,
    });
  });
});

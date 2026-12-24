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

import {TONAL_IMAGE_VALUES} from '@eugene-khyst/artistassistapp-image-processing/tonal-values';
import {expect, it, vi} from 'vitest';
import {createStore} from 'zustand/vanilla';

import {createTonalValuesSlice} from '@/stores/tonal-values-slice';

vi.mock('@/stores/original-image-slice', () => ({
  registerOriginalImageDependency: vi.fn(),
}));

type TestStore = ReturnType<Parameters<typeof createTonalValuesSlice>[1]>;

const SIZE = 64;
const COLOR_MAP_INDEX = TONAL_IMAGE_VALUES.length;
const NOTAN_INDEX = TONAL_IMAGE_VALUES.length + 1;
const BLACK = [0, 0, 0, 255];
const WHITE = [255, 255, 255, 255];

function subjectOnTransparentBackground(): ImageBitmap {
  const canvas = new OffscreenCanvas(SIZE, SIZE);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgb(90, 120, 60)';
  ctx.fillRect(0, 0, SIZE / 2, SIZE);
  return canvas.transferToImageBitmap();
}

function pixelAt(image: ImageBitmap, x: number, y: number): number[] {
  const ctx = new OffscreenCanvas(1, 1).getContext('2d')!;
  ctx.drawImage(image, -x, -y);
  return [...ctx.getImageData(0, 0, 1, 1).data];
}

it('treats a transparent background as white in every tonal image', () => {
  const store = createStore<TestStore>()((...args) => ({
    originalImage: subjectOnTransparentBackground(),
    ...createTonalValuesSlice(...args),
  }));

  store.getState().loadTonalImages();

  const {tonalImages} = store.getState();
  expect(tonalImages).toHaveLength(NOTAN_INDEX + 1);
  tonalImages.slice(0, COLOR_MAP_INDEX).forEach(tonalImage => {
    expect(pixelAt(tonalImage, SIZE - 8, 8)).toEqual(WHITE);
  });
  const [red, green, blue, alpha] = pixelAt(tonalImages[COLOR_MAP_INDEX]!, 8, 8);
  expect(new Set([red, green, blue]).size).toBeGreaterThan(1);
  expect(alpha).toBe(255);
  expect(pixelAt(tonalImages[COLOR_MAP_INDEX]!, SIZE - 8, 8)[3]).toBe(255);
  expect(pixelAt(tonalImages[NOTAN_INDEX]!, 8, 8)).toEqual(BLACK);
  expect(pixelAt(tonalImages[NOTAN_INDEX]!, SIZE - 8, 8)).toEqual(WHITE);
});

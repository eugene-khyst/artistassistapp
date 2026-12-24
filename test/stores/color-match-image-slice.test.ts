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

import type {RgbTuple} from '@eugene-khyst/artistassistapp-color-mixer';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {createStore} from 'zustand/vanilla';

import {createColorMatchImageSlice} from '@/stores/color-match-image-slice';

const operations = vi.hoisted(() => ({
  matchColor: vi.fn(),
  registerOriginalImageDependency: vi.fn(),
}));

vi.mock('@eugene-khyst/artistassistapp-image-processing/match-color', () => ({
  matchColor: operations.matchColor,
}));
vi.mock('@/stores/original-image-slice', () => ({
  registerOriginalImageDependency: operations.registerOriginalImageDependency,
}));

type TestStore = ReturnType<Parameters<typeof createColorMatchImageSlice>[1]>;

const COLOR: RgbTuple = [200, 40, 90];

function image(): ImageBitmap {
  return {width: 80, height: 50, close: vi.fn()};
}

function createTestStore(originalImage: ImageBitmap | null = image()) {
  return createStore<TestStore>()((...args) => ({
    originalImage,
    ...createColorMatchImageSlice(...args),
  }));
}

afterEach(() => vi.resetAllMocks());

describe('setColorMatchImage', () => {
  it('matches the color with the given threshold', () => {
    const originalImage = image();
    const result = image();
    operations.matchColor.mockReturnValueOnce(result);
    const store = createTestStore(originalImage);

    store.getState().setColorMatchImage({color: COLOR, threshold: 0.02});

    expect(operations.matchColor).toHaveBeenCalledExactlyOnceWith(originalImage, COLOR, 0.02);
    expect(store.getState().colorMatchImage).toBe(result);
    expect(store.getState().isColorMatchImageLoading).toBe(false);
  });

  it('replaces and closes the previous image when the threshold changes', () => {
    const previous = image();
    const next = image();
    operations.matchColor.mockReturnValueOnce(previous).mockReturnValueOnce(next);
    const store = createTestStore();

    store.getState().setColorMatchImage({color: COLOR, threshold: 0.08});
    store.getState().setColorMatchImage({color: COLOR, threshold: 0.05});

    expect(store.getState().colorMatchImage).toBe(next);
    expect(previous.close).toHaveBeenCalledOnce();
    expect(next.close).not.toHaveBeenCalled();
  });

  it('clears and closes the image when the color is null', () => {
    const previous = image();
    operations.matchColor.mockReturnValueOnce(previous);
    const store = createTestStore();

    store.getState().setColorMatchImage({color: COLOR, threshold: 0.08});
    store.getState().setColorMatchImage(null);

    expect(operations.matchColor).toHaveBeenCalledOnce();
    expect(store.getState().colorMatchImage).toBeNull();
    expect(previous.close).toHaveBeenCalledOnce();
  });
});

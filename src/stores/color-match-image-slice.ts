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
import {matchColor} from '@eugene-khyst/artistassistapp-image-processing/match-color';
import type {StateCreator} from 'zustand';

import {
  type OriginalImageSlice,
  registerOriginalImageDependency,
} from '@/stores/original-image-slice';

interface ColorMatchOptions {
  color: RgbTuple;
  threshold: number;
}

export interface ColorMatchImageSlice {
  colorMatchImage: ImageBitmap | null;

  isColorMatchImageLoading: boolean;

  setColorMatchImage: (match: ColorMatchOptions | null) => void;
}

type ColorMatchImageSliceDependencies = Pick<OriginalImageSlice, 'originalImage'>;

export const createColorMatchImageSlice: StateCreator<
  ColorMatchImageSlice & ColorMatchImageSliceDependencies,
  [],
  [],
  ColorMatchImageSlice
> = (set, get) => {
  registerOriginalImageDependency({
    clear: () => {
      const {colorMatchImage} = get();
      set({
        colorMatchImage: null,
      });
      colorMatchImage?.close();
    },
  });

  return {
    colorMatchImage: null,

    isColorMatchImageLoading: false,

    setColorMatchImage: (match: ColorMatchOptions | null): void => {
      const {originalImage, colorMatchImage: prev} = get();
      set({
        isColorMatchImageLoading: true,
      });
      const colorMatchImage: ImageBitmap | null =
        originalImage && match ? matchColor(originalImage, match.color, match.threshold) : null;
      set({
        colorMatchImage,
        isColorMatchImageLoading: false,
      });
      prev?.close();
    },
  };
};

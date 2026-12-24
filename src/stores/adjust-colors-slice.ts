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

import {rgbToHex, WHITE_HEX} from '@eugene-khyst/artistassistapp-color-mixer';
import {Rectangle} from '@eugene-khyst/artistassistapp-image-processing/math/geometry';
import {
  IMAGE_SIZE,
  ResizeImage,
  resizeImageBitmap,
} from '@eugene-khyst/artistassistapp-image-processing/utils/graphics';
import {transfer} from 'comlink';
import type {StateCreator} from 'zustand';

import {ImageEditorKey} from '@/image-editor';
import {
  type AdjustColorsControls,
  AdjustColorsWhiteBalanceMethod,
  copyAdjustColorsControls,
  defaultAdjustColorsControls,
} from '@/services/image/adjust-colors-controls';
import {type EditImageCommand, EditImageCommandType} from '@/services/image/edit-image-command';
import {getRgbChannelsPercentileCalculator} from '@/services/image/worker/rgb-channels-percentile-worker-manager';
import type {EditImageCommandSupplier, EditImageSlice} from '@/stores/edit-image-slice';
import {imageEditorControls} from '@/stores/registry/image-editor-registry';

export interface AdjustColorsSlice {
  adjustColorsControls: AdjustColorsControls;

  setAdjustColorsControls: (controls: Partial<AdjustColorsControls>) => void;
  resetAdjustColors: () => void;
  previewAdjustColors: () => Promise<void>;
  editImageWithAutoWhiteBalance: (imageFileToEdit: File) => Promise<void>;
}

type AdjustColorsSliceDependencies = Pick<
  EditImageSlice,
  'editImageOperation' | 'editImageHistory' | 'setImageFileToEdit' | 'setActiveImageEditorKey'
>;

export const createAdjustColorsSlice: StateCreator<
  AdjustColorsSlice & AdjustColorsSliceDependencies,
  [],
  [],
  AdjustColorsSlice
> = (set, get) => {
  let percentileImage: ImageBitmap | null = null;
  const calculatedPercentiles = new Map<number, number[]>();
  let initialWhiteBalanceMethod: AdjustColorsWhiteBalanceMethod | null =
    defaultAdjustColorsControls().whiteBalanceMethod;

  const calculatePercentiles = async (percentile: number, signal: AbortSignal) => {
    let values = calculatedPercentiles.get(percentile);
    if (!values) {
      values = await getRgbChannelsPercentileCalculator().calculatePercentiles(percentile);
      signal.throwIfAborted();
      calculatedPercentiles.set(percentile, values);
    }
    return [...values];
  };

  const adjustColorsPreview = (
    controls: AdjustColorsControls
  ): EditImageCommand | EditImageCommandSupplier => {
    const {whiteBalanceMethod} = controls;
    const findWhitePoint =
      whiteBalanceMethod === AdjustColorsWhiteBalanceMethod.WhitePoint &&
      controls.whitePoint === null;
    if (
      !findWhitePoint &&
      whiteBalanceMethod !== AdjustColorsWhiteBalanceMethod.Percentile &&
      whiteBalanceMethod !== AdjustColorsWhiteBalanceMethod.Auto
    ) {
      return {type: EditImageCommandType.AdjustColors, controls};
    }
    return async ({image, signal}) => {
      if (findWhitePoint || percentileImage !== image) {
        const resizedImage = await resizeImageBitmap(
          image,
          ResizeImage.resizeToPixelCount(IMAGE_SIZE['2K'])
        );
        if (signal.aborted) {
          resizedImage.close();
          signal.throwIfAborted();
        }
        percentileImage = null;
        calculatedPercentiles.clear();
        const point = await getRgbChannelsPercentileCalculator().setImage(
          transfer(resizedImage, [resizedImage]),
          {findWhitePoint}
        );
        signal.throwIfAborted();
        percentileImage = image;
        if (findWhitePoint) {
          const detected = {
            ...controls,
            whitePoint: point ? rgbToHex(...point.rgb) : WHITE_HEX,
            whitePointPosition: point
              ? Rectangle.UNIT.mapPointTo(point, Rectangle.centered(image))
              : null,
          };
          if (get().adjustColorsControls === controls) set({adjustColorsControls: detected});
          return {type: EditImageCommandType.AdjustColors, controls: detected};
        }
      }
      if (whiteBalanceMethod === AdjustColorsWhiteBalanceMethod.Auto) {
        const levels = await getRgbChannelsPercentileCalculator().calculateAutoWhiteBalanceLevels();
        signal.throwIfAborted();
        return {type: EditImageCommandType.AdjustColors, controls, ...levels};
      }
      return {
        type: EditImageCommandType.AdjustColors,
        controls,
        maxValues: await calculatePercentiles(controls.percentile / 100, signal),
      };
    };
  };

  const hasAdjustColorsEdit = (): boolean =>
    get().editImageHistory.some(({command}) => command.type === EditImageCommandType.AdjustColors);

  const resetAdjustColors = (): void => {
    const adjustColorsControls = defaultAdjustColorsControls();
    adjustColorsControls.whiteBalanceMethod = hasAdjustColorsEdit()
      ? AdjustColorsWhiteBalanceMethod.None
      : (initialWhiteBalanceMethod ?? AdjustColorsWhiteBalanceMethod.None);
    set({
      adjustColorsControls,
    });
  };

  const clearAdjustColors = (): void => {
    const adjustColorsControls = defaultAdjustColorsControls();
    initialWhiteBalanceMethod = adjustColorsControls.whiteBalanceMethod;
    set({
      adjustColorsControls,
    });
  };

  const openAdjustColors = async (): Promise<void> => {
    if (initialWhiteBalanceMethod === null || hasAdjustColorsEdit()) {
      return;
    }
    await get().previewAdjustColors();
  };

  imageEditorControls.register(ImageEditorKey.AdjustColors, {
    open: openAdjustColors,
    reset: resetAdjustColors,
    clear: clearAdjustColors,
    restore: command => {
      if (command.type === EditImageCommandType.AdjustColors) {
        initialWhiteBalanceMethod = null;
        set({
          adjustColorsControls: copyAdjustColorsControls(command.controls),
        });
      }
    },
  });

  return {
    adjustColorsControls: defaultAdjustColorsControls(),

    setAdjustColorsControls: (controls: Partial<AdjustColorsControls>): void => {
      set({
        adjustColorsControls: {
          ...get().adjustColorsControls,
          ...controls,
        },
      });
    },

    resetAdjustColors,

    previewAdjustColors: async (): Promise<void> => {
      initialWhiteBalanceMethod = null;
      await get().editImageOperation.preview(adjustColorsPreview(get().adjustColorsControls));
    },

    editImageWithAutoWhiteBalance: async (imageFileToEdit: File): Promise<void> => {
      if (!(await get().setImageFileToEdit(imageFileToEdit))) {
        return;
      }
      initialWhiteBalanceMethod = AdjustColorsWhiteBalanceMethod.Auto;
      await get().setActiveImageEditorKey(ImageEditorKey.AdjustColors);
    },
  };
};

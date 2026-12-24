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
  COLOR_MIXING,
  type ColorId,
  type ColorMatch,
  type ColorSet,
  hexToRgb,
  includesAllColors,
  includesColorId,
  isColorSetEqual,
  Layering,
  type RgbTuple,
  type SamplingArea,
  toColorIds,
} from '@eugene-khyst/artistassistapp-color-mixer';
import {Vector} from '@eugene-khyst/artistassistapp-image-processing/math/geometry';
import {
  sampleOriginalImagePixels,
  SAMPLING_DIAMETER,
  type SamplingPoint,
  selectSamplingPoints,
} from '@eugene-khyst/artistassistapp-image-processing/sampling-point';
import {
  IMAGE_SIZE,
  ResizeImage,
  resizeImageBitmap,
} from '@eugene-khyst/artistassistapp-image-processing/utils/graphics';
import {transfer} from 'comlink';
import type {StateCreator} from 'zustand';

import {ZoomableImageCanvas} from '@/services/canvas/image/zoomable-image-canvas';
import {colorMixer} from '@/services/color/worker/color-mixer-worker-manager';
import {colorQuantizationWorker} from '@/services/image/worker/color-quantization-worker-manager';
import type {AppSlice} from '@/stores/app-slice';
import type {ColorMixingChartSlice} from '@/stores/color-mixing-chart-slice';
import type {LimitedPaletteImageSlice} from '@/stores/limited-palette-image-slice';
import type {PaletteSlice, SaveToPaletteEntry} from '@/stores/palette-slice';
import {TabKey} from '@/tabs';
import {createAbortableOperation} from '@/utils/abortable-operation';
import {abortablePromise} from '@/utils/promise';

import {type OriginalImageSlice, registerOriginalImageDependency} from './original-image-slice';
import type {TabSlice} from './tab-slice';

interface ColorMixerUpdateOptions {
  persist?: boolean;
}

export interface SetColorSetOptions {
  setActiveTabKey?: boolean;
  keepPickerSettings?: boolean;
}

interface SamplingPointWithColorMatch extends SamplingPoint {
  colorMatch: ColorMatch;
}

export interface ColorMixerSlice {
  colorSet: ColorSet | null;
  underlayerHex: string | null;
  isColorMixerLoading: boolean;
  motherColorId: ColorId | null;
  targetColorHex: string | null;
  samplingArea: SamplingArea | null;
  colorPickerPipette: SamplingArea | null;
  colorMatches: ColorMatch[];
  isColorMatchesLoading: boolean;
  isBuildPaletteLoading: boolean;

  setColorSet: (colorSet: ColorSet | null, options?: SetColorSetOptions) => Promise<void>;
  setUnderlayer: (underlayerHex: string | null) => Promise<void>;
  setSurface: (surfaceHex: string, options?: ColorMixerUpdateOptions) => Promise<void>;
  setLayeringEnabled: (
    layeringEnabled: boolean,
    options?: ColorMixerUpdateOptions
  ) => Promise<void>;
  setMotherColor: (motherColorId: ColorId | null) => Promise<void>;
  setTargetColor: (
    targetColorHex: string | null,
    samplingArea: SamplingArea | null
  ) => Promise<void>;
  setColorPickerPipette: (colorPickerPipette: SamplingArea | null) => void;
  buildPalette: (maxColors: number) => Promise<number | undefined>;
  abortBuildPalette: () => void;
}

type ColorMixerSliceDependencies = Pick<AppSlice, 'appSettings' | 'saveAppSettings'> &
  Pick<TabSlice, 'setActiveTabKey'> &
  Pick<OriginalImageSlice, 'selectedImageFile' | 'originalImage'> &
  Pick<PaletteSlice, 'selectedPaletteColorMixtures' | 'saveToPaletteBulk'> &
  Pick<ColorMixingChartSlice, 'colorMixingChartSet' | 'clearColorMixingChart'> &
  Pick<LimitedPaletteImageSlice, 'limitedColorSet' | 'clearLimitedPalette'>;

export const createColorMixerSlice: StateCreator<
  ColorMixerSlice & ColorMixerSliceDependencies,
  [],
  [],
  ColorMixerSlice
> = (set, get) => {
  const buildPaletteOperation = createAbortableOperation({
    onStart: () => {
      set({
        isBuildPaletteLoading: true,
      });
    },
    onFinish: () => {
      set({
        isBuildPaletteLoading: false,
      });
    },
  });

  registerOriginalImageDependency({
    abort: () => {
      buildPaletteOperation.abort();
    },
    clear: () => {
      set({
        colorMatches: [],
      });
    },
  });

  return {
    colorSet: null,
    isColorMixerLoading: false,
    underlayerHex: null,
    motherColorId: null,
    targetColorHex: null,
    samplingArea: null,
    colorPickerPipette: null,
    colorMatches: [],
    isColorMatchesLoading: false,
    isBuildPaletteLoading: false,

    setColorSet: async (
      colorSet: ColorSet | null,
      {setActiveTabKey = true, keepPickerSettings = false} = {}
    ): Promise<void> => {
      const {
        selectedImageFile,
        appSettings: {colorPickerSurfaceHex},
      } = get();
      if (colorSet && setActiveTabKey) {
        const activeTabKey = selectedImageFile ? TabKey.ColorPicker : TabKey.Photo;
        await get().setActiveTabKey(activeTabKey, {skipUnsavedChangesCheck: true});
      }
      get().abortBuildPalette();
      const {
        colorSet: prevColorSet,
        colorMixingChartSet,
        limitedColorSet,
        targetColorHex,
        samplingArea,
      } = get();
      if (!isColorSetEqual(prevColorSet, colorSet)) {
        // Derived colors stay valid while the new color set still contains them.
        if (!includesAllColors(colorSet, colorMixingChartSet)) {
          get().clearColorMixingChart();
        }
        if (!includesAllColors(colorSet, limitedColorSet)) {
          get().clearLimitedPalette();
        }
      }
      const supportsLayering = !!colorSet && COLOR_MIXING[colorSet.type].layering !== Layering.None;
      const supportsMixing = !!colorSet && COLOR_MIXING[colorSet.type].mixing;
      const underlayerHex = keepPickerSettings && supportsLayering ? get().underlayerHex : null;
      const candidateMotherColorId =
        keepPickerSettings && supportsMixing ? get().motherColorId : null;
      const motherColorId = includesColorId(
        toColorIds(colorSet?.colors),
        candidateMotherColorId ?? undefined
      )
        ? candidateMotherColorId
        : null;
      set({
        isColorMixerLoading: true,
        colorSet,
        underlayerHex,
        motherColorId,
        colorMatches: [],
      });
      try {
        await colorMixer.setColorSet({
          colorSet,
          surfaceRgb: hexToRgb(colorPickerSurfaceHex),
          underlayerRgb: underlayerHex ? hexToRgb(underlayerHex) : undefined,
        });
      } finally {
        set({
          isColorMixerLoading: false,
        });
      }
      const isSameTarget =
        get().targetColorHex === targetColorHex && get().samplingArea === samplingArea;
      if (isSameTarget) {
        await get().setTargetColor(targetColorHex, samplingArea);
      }
    },

    setUnderlayer: async (underlayerHex: string | null): Promise<void> => {
      get().abortBuildPalette();
      const {
        targetColorHex,
        motherColorId,
        appSettings: {colorPickerLayeringEnabled},
      } = get();
      set({
        isColorMixerLoading: true,
        underlayerHex,
        colorMatches: [],
        isColorMatchesLoading: true,
      });
      try {
        await colorMixer.setUnderlayer(underlayerHex ? hexToRgb(underlayerHex) : null);
        const colorMatches = await findColorMatches(
          targetColorHex,
          colorPickerLayeringEnabled,
          motherColorId
        );
        set({
          colorMatches,
        });
      } finally {
        set({
          isColorMixerLoading: false,
          isColorMatchesLoading: false,
        });
      }
    },

    setSurface: async (
      surfaceHex: string,
      {persist = true}: ColorMixerUpdateOptions = {}
    ): Promise<void> => {
      if (persist) {
        await get().saveAppSettings({colorPickerSurfaceHex: surfaceHex});
      }
      get().abortBuildPalette();
      const {
        targetColorHex,
        motherColorId,
        appSettings: {colorPickerLayeringEnabled},
      } = get();
      set({
        isColorMixerLoading: true,
        colorMatches: [],
        isColorMatchesLoading: true,
      });
      try {
        await colorMixer.setSurface(hexToRgb(surfaceHex));
        const colorMatches = await findColorMatches(
          targetColorHex,
          colorPickerLayeringEnabled,
          motherColorId
        );
        set({
          colorMatches,
        });
      } finally {
        set({
          isColorMixerLoading: false,
          isColorMatchesLoading: false,
        });
      }
    },

    setLayeringEnabled: async (
      layeringEnabled: boolean,
      {persist = true}: ColorMixerUpdateOptions = {}
    ): Promise<void> => {
      if (persist) {
        await get().saveAppSettings({colorPickerLayeringEnabled: layeringEnabled});
      }
      get().abortBuildPalette();
      const {targetColorHex, motherColorId} = get();
      set({
        colorMatches: [],
        isColorMatchesLoading: true,
      });
      try {
        const colorMatches = await findColorMatches(targetColorHex, layeringEnabled, motherColorId);
        set({
          colorMatches,
        });
      } finally {
        set({
          isColorMatchesLoading: false,
        });
      }
    },

    setMotherColor: async (motherColorId: ColorId | null): Promise<void> => {
      get().abortBuildPalette();
      const {
        targetColorHex,
        appSettings: {colorPickerLayeringEnabled},
      } = get();
      set({
        motherColorId,
        colorMatches: [],
        isColorMatchesLoading: true,
      });
      try {
        const colorMatches = await findColorMatches(
          targetColorHex,
          colorPickerLayeringEnabled,
          motherColorId
        );
        set({
          colorMatches,
        });
      } finally {
        set({
          isColorMatchesLoading: false,
        });
      }
    },

    setTargetColor: async (
      targetColorHex: string | null,
      samplingArea: SamplingArea | null
    ): Promise<void> => {
      const {
        motherColorId,
        appSettings: {colorPickerLayeringEnabled},
      } = get();
      set({
        targetColorHex,
        samplingArea,
        colorPickerPipette: null,
        colorMatches: [],
        selectedPaletteColorMixtures: new Map(),
        isColorMatchesLoading: true,
      });
      try {
        const colorMatches = await findColorMatches(
          targetColorHex,
          colorPickerLayeringEnabled,
          motherColorId
        );
        set({
          colorMatches,
        });
      } finally {
        set({
          isColorMatchesLoading: false,
        });
      }
    },

    setColorPickerPipette: (colorPickerPipette: SamplingArea | null): void => {
      set({
        colorPickerPipette,
      });
    },

    buildPalette: async (maxColors: number): Promise<number | undefined> => {
      get().abortBuildPalette();
      const {
        originalImage,
        motherColorId,
        appSettings: {colorPickerLayeringEnabled},
      } = get();
      if (!originalImage) {
        return;
      }
      return buildPaletteOperation.run(async signal => {
        const resizedImage = await resizeImageBitmap(
          originalImage,
          ResizeImage.resizeToPixelCount(IMAGE_SIZE.SD)
        );
        if (signal.aborted) {
          resizedImage.close();
          signal.throwIfAborted();
        }
        const {width: resizeWidth, height: resizeHeight} = resizedImage;
        const samplingPoints = await colorQuantizationWorker.run(
          worker => worker.getSamplingPoints(transfer(resizedImage, [resizedImage]), maxColors * 2),
          signal
        );
        signal.throwIfAborted();
        const originalImageSamplingPoints = sampleOriginalImagePixels(
          originalImage,
          samplingPoints,
          resizeWidth,
          resizeHeight
        );

        const targetColors: RgbTuple[] = originalImageSamplingPoints.map(({rgb}) => rgb);
        const colorMatches: (ColorMatch | undefined)[] = await abortablePromise(
          colorMixer.findBestColorMatches(targetColors, colorPickerLayeringEnabled, motherColorId),
          signal
        );

        const paintPoints: SamplingPointWithColorMatch[] = [];
        for (const [index, samplingPoint] of originalImageSamplingPoints.entries()) {
          const colorMatch = colorMatches[index];
          if (!colorMatch) {
            continue;
          }
          const paintPoint: SamplingPointWithColorMatch = {
            ...samplingPoint,
            colorMatch,
          };
          paintPoints.push(paintPoint);
        }

        const selectedPoints: SamplingPointWithColorMatch[] = selectSamplingPoints(
          paintPoints,
          maxColors,
          point => point.colorMatch.colorMixture.layerRgb
        );

        const imageDimension = ZoomableImageCanvas.imageDimension(originalImage);
        const paletteEntries: SaveToPaletteEntry[] = [];
        for (const {
          x,
          y,
          colorMatch: {colorMixture},
        } of selectedPoints) {
          signal.throwIfAborted();
          const imagePoint = new Vector(x, y);
          const imageCenteredPoint = imagePoint.subtract(imageDimension.center);
          paletteEntries.push({
            colorMixture,
            samplingArea: {
              x: imageCenteredPoint.x,
              y: imageCenteredPoint.y,
              diameter: SAMPLING_DIAMETER,
            },
          });
        }
        if (paletteEntries.length) {
          await get().saveToPaletteBulk(paletteEntries, signal);
        }
        return paletteEntries.length;
      });
    },

    abortBuildPalette: (): void => {
      buildPaletteOperation.abort();
    },
  };
};

async function findColorMatches(
  targetColorHex: string | null,
  considerTransparentLayers: boolean,
  motherColorId?: ColorId | null
): Promise<ColorMatch[]> {
  if (!targetColorHex) {
    return [];
  }
  return colorMixer.findColorMatches(
    hexToRgb(targetColorHex),
    considerTransparentLayers,
    motherColorId
  );
}

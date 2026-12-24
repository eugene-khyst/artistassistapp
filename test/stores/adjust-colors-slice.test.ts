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

import {WHITE_HEX} from '@eugene-khyst/artistassistapp-color-mixer';
import {Vector} from '@eugene-khyst/artistassistapp-image-processing/math/geometry';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {createStore} from 'zustand/vanilla';

import {ImageEditorKey} from '@/image-editor';
import {
  type AdjustColorsControls,
  AdjustColorsWhiteBalanceMethod,
} from '@/services/image/adjust-colors-controls';
import {type EditImageCommand, EditImageCommandType} from '@/services/image/edit-image-command';
import {type AdjustColorsSlice, createAdjustColorsSlice} from '@/stores/adjust-colors-slice';
import type {
  EditImageCommandSupplier,
  EditImageContext,
  EditImageOperation,
  EditImageSlice,
} from '@/stores/edit-image-slice';
import {imageEditorControls} from '@/stores/registry/image-editor-registry';

const imageOperations = vi.hoisted(() => ({
  calculatePercentiles: vi.fn(),
  calculateAutoWhiteBalanceLevels: vi.fn(),
  resizeImageBitmap: vi.fn(),
  setImage: vi.fn(),
}));

vi.mock('comlink', () => ({
  transfer: vi.fn((value: unknown) => value),
}));

vi.mock('@/services/image/worker/rgb-channels-percentile-worker-manager', () => ({
  getRgbChannelsPercentileCalculator: () => ({
    calculatePercentiles: imageOperations.calculatePercentiles,
    calculateAutoWhiteBalanceLevels: imageOperations.calculateAutoWhiteBalanceLevels,
    setImage: imageOperations.setImage,
  }),
}));

vi.mock('@eugene-khyst/artistassistapp-image-processing/utils/graphics', () => ({
  IMAGE_SIZE: {'2K': 2_000_000},
  ResizeImage: {resizeToPixelCount: vi.fn((pixelCount: number) => pixelCount)},
  resizeImageBitmap: imageOperations.resizeImageBitmap,
}));

type TestStore = AdjustColorsSlice &
  Pick<
    EditImageSlice,
    'editImageHistory' | 'editImageOperation' | 'setImageFileToEdit' | 'setActiveImageEditorKey'
  >;

function createImage(): ImageBitmap {
  return {close: vi.fn()} as unknown as ImageBitmap;
}

function adjustColorsControls(overrides: Partial<AdjustColorsControls> = {}): AdjustColorsControls {
  return {
    whiteBalanceMethod: AdjustColorsWhiteBalanceMethod.Percentile,
    percentile: 98,
    whitePoint: null,
    whitePointPosition: null,
    saturation: 100,
    inputLevels: [0, 255],
    gammaPercent: 50,
    outputLevels: [0, 255],
    originalTemperature: 6500,
    targetTemperature: 6500,
    ...overrides,
  };
}

function createTestStore(initialImage: ImageBitmap) {
  let image = initialImage;
  let previewCommand: EditImageCommand | null = null;
  let previewController = new AbortController();
  const applyPreview = async (
    commandOrSupplier: EditImageCommand | EditImageCommandSupplier
  ): Promise<boolean> => {
    previewController = new AbortController();
    previewCommand =
      typeof commandOrSupplier === 'function'
        ? await commandOrSupplier({
            image,
            signal: previewController.signal,
            setDownloadTip: vi.fn(),
            setProcessTip: vi.fn(),
          } satisfies EditImageContext<ImageBitmap>)
        : commandOrSupplier;
    return previewCommand !== null;
  };
  const preview = vi.fn(applyPreview);
  const editImageOperation: EditImageOperation = {
    withEditedImage: vi.fn(),
    preview,
    execute: vi.fn(),
    abort: vi.fn(),
  };
  const setImageFileToEdit = vi.fn(() => {
    imageEditorControls.resetAll();
    return Promise.resolve(true);
  });
  const setActiveImageEditorKey = vi.fn(async (key: ImageEditorKey | undefined) => {
    imageEditorControls.reset(key);
    await imageEditorControls.open(key);
  });
  const store = createStore<TestStore>()((...args) => ({
    editImageHistory: [],
    editImageOperation,
    setImageFileToEdit,
    setActiveImageEditorKey,
    ...createAdjustColorsSlice(...args),
  }));
  return {
    store,
    preview,
    setImageFileToEdit,
    setActiveImageEditorKey,
    getPreviewCommand: () => previewCommand,
    abortPreview: () => {
      previewController.abort();
    },
    setImage: (updatedImage: ImageBitmap) => {
      image = updatedImage;
    },
  };
}

afterEach(() => {
  vi.resetAllMocks();
  vi.useRealTimers();
});

describe('AdjustColorsSlice', () => {
  it('resets control values to their defaults', () => {
    const {store} = createTestStore(createImage());
    store.getState().setAdjustColorsControls({
      whiteBalanceMethod: AdjustColorsWhiteBalanceMethod.WhitePoint,
      whitePoint: '#fffffe',
      percentile: 90,
      saturation: 120,
      inputLevels: [10, 240],
    });

    store.getState().resetAdjustColors();

    expect(store.getState().adjustColorsControls).toEqual({
      whiteBalanceMethod: AdjustColorsWhiteBalanceMethod.Percentile,
      percentile: 98,
      whitePoint: null,
      whitePointPosition: null,
      saturation: 100,
      inputLevels: [0, 255],
      gammaPercent: 50,
      outputLevels: [0, 255],
      originalTemperature: 6500,
      targetTemperature: 6500,
    });
  });

  it('changes controls without previewing them', () => {
    const {store, preview} = createTestStore(createImage());

    store.getState().setAdjustColorsControls({
      whiteBalanceMethod: AdjustColorsWhiteBalanceMethod.None,
      saturation: 110,
    });
    store.getState().setAdjustColorsControls({
      saturation: 120,
      inputLevels: [10, 240],
    });

    expect(preview).not.toHaveBeenCalled();
    expect(store.getState().adjustColorsControls).toMatchObject({
      saturation: 120,
      inputLevels: [10, 240],
    });
  });

  it('previews the current control snapshot', async () => {
    const {store, preview, getPreviewCommand} = createTestStore(createImage());
    store.setState({
      adjustColorsControls: adjustColorsControls({
        whiteBalanceMethod: AdjustColorsWhiteBalanceMethod.None,
        saturation: 120,
      }),
    });

    await store.getState().previewAdjustColors();

    expect(preview).toHaveBeenCalledOnce();
    expect(getPreviewCommand()).toEqual({
      type: EditImageCommandType.AdjustColors,
      controls: store.getState().adjustColorsControls,
    });
  });

  it('does not preview controls it just restored', async () => {
    const {store, preview} = createTestStore(createImage());
    const controls = adjustColorsControls({
      whiteBalanceMethod: AdjustColorsWhiteBalanceMethod.None,
      saturation: 120,
    });
    const command: EditImageCommand = {type: EditImageCommandType.AdjustColors, controls};
    store.setState({editImageHistory: [{command, replaceable: true}]});
    imageEditorControls.restore(ImageEditorKey.AdjustColors, command);

    await imageEditorControls.open(ImageEditorKey.AdjustColors);

    expect(preview).not.toHaveBeenCalled();
    expect(store.getState().adjustColorsControls).toEqual(controls);

    store.getState().setAdjustColorsControls({saturation: 130});
    await store.getState().previewAdjustColors();

    expect(preview).toHaveBeenCalledOnce();
  });

  it('opens with the 98th percentile without searching for white paper', async () => {
    const resized = createImage();
    imageOperations.resizeImageBitmap.mockResolvedValueOnce(resized);
    imageOperations.calculatePercentiles.mockResolvedValueOnce([0.9, 0.8, 0.7]);
    const {getPreviewCommand} = createTestStore(createImage());

    await imageEditorControls.open(ImageEditorKey.AdjustColors);

    expect(imageOperations.setImage).toHaveBeenCalledExactlyOnceWith(resized, {
      findWhitePoint: false,
    });
    expect(imageOperations.calculatePercentiles).toHaveBeenCalledExactlyOnceWith(0.98);
    expect(getPreviewCommand()).toEqual({
      type: EditImageCommandType.AdjustColors,
      controls: adjustColorsControls(),
      maxValues: [0.9, 0.8, 0.7],
    });
  });

  it('detects the white point when Reference is selected and keeps manual changes', async () => {
    const source = {close: vi.fn(), width: 4800, height: 3200} as ImageBitmap;
    const resized = createImage();
    imageOperations.resizeImageBitmap.mockResolvedValue(resized);
    imageOperations.setImage
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({rgb: [230, 210, 190], x: 0.75, y: 0.125});
    imageOperations.calculatePercentiles.mockResolvedValueOnce([0.9, 0.8, 0.7]);
    const {store, preview, getPreviewCommand} = createTestStore(source);

    await imageEditorControls.open(ImageEditorKey.AdjustColors);
    store
      .getState()
      .setAdjustColorsControls({whiteBalanceMethod: AdjustColorsWhiteBalanceMethod.WhitePoint});
    await store.getState().previewAdjustColors();

    const controls = adjustColorsControls({
      whiteBalanceMethod: AdjustColorsWhiteBalanceMethod.WhitePoint,
      whitePoint: '#e6d2be',
      whitePointPosition: new Vector(1200, -1200),
    });
    expect(imageOperations.setImage.mock.calls).toEqual([
      [resized, {findWhitePoint: false}],
      [resized, {findWhitePoint: true}],
    ]);
    expect(store.getState().adjustColorsControls).toEqual(controls);
    expect(getPreviewCommand()).toEqual({type: EditImageCommandType.AdjustColors, controls});

    const manual = {whitePoint: '#efecea', whitePointPosition: new Vector(-50, 90)};
    store.getState().setAdjustColorsControls(manual);
    await store.getState().previewAdjustColors();
    await imageEditorControls.open(ImageEditorKey.AdjustColors);
    expect(getPreviewCommand()).toMatchObject({controls: manual});
    expect(store.getState().adjustColorsControls).toMatchObject(manual);
    expect(imageOperations.setImage).toHaveBeenCalledTimes(2);
    expect(preview).toHaveBeenCalledTimes(3);
  });

  it('keeps WhitePoint as #FFFFFF when no reference is found and leaves balance off after reset', async () => {
    imageOperations.setImage.mockResolvedValue(null);
    const resizedImage = createImage();
    imageOperations.resizeImageBitmap.mockResolvedValue(resizedImage);
    const {store, preview, getPreviewCommand} = createTestStore(createImage());

    store
      .getState()
      .setAdjustColorsControls({whiteBalanceMethod: AdjustColorsWhiteBalanceMethod.WhitePoint});
    await store.getState().previewAdjustColors();

    const expected = adjustColorsControls({
      whiteBalanceMethod: AdjustColorsWhiteBalanceMethod.WhitePoint,
      whitePoint: WHITE_HEX,
      whitePointPosition: null,
    });
    expect(preview).toHaveBeenCalledOnce();
    expect(imageOperations.calculatePercentiles).not.toHaveBeenCalled();
    expect(store.getState().adjustColorsControls).toEqual(expected);
    expect(getPreviewCommand()).toEqual({
      type: EditImageCommandType.AdjustColors,
      controls: expected,
    });

    imageEditorControls.reset(ImageEditorKey.AdjustColors);
    await imageEditorControls.open(ImageEditorKey.AdjustColors);

    expect(store.getState().adjustColorsControls.whiteBalanceMethod).toBe(
      AdjustColorsWhiteBalanceMethod.None
    );
    expect(preview).toHaveBeenCalledOnce();

    store.getState().setAdjustColorsControls({
      whiteBalanceMethod: AdjustColorsWhiteBalanceMethod.WhitePoint,
    });
    await store.getState().previewAdjustColors();

    expect(preview).toHaveBeenCalledTimes(2);

    imageEditorControls.resetAll();

    expect(store.getState().adjustColorsControls.whiteBalanceMethod).toBe(
      AdjustColorsWhiteBalanceMethod.Percentile
    );
  });

  it('opens a new image with Auto white balance as the initial adjustment', async () => {
    imageOperations.resizeImageBitmap.mockResolvedValue(createImage());
    imageOperations.calculateAutoWhiteBalanceLevels.mockResolvedValueOnce({
      minValues: [0.1, 0.2, 0.3],
      maxValues: [0.9, 0.8, 0.7],
    });
    const {store, setImageFileToEdit, setActiveImageEditorKey, getPreviewCommand} =
      createTestStore(createImage());
    const file = new Blob() as File;

    await store.getState().editImageWithAutoWhiteBalance(file);

    expect(setImageFileToEdit).toHaveBeenCalledWith(file);
    expect(setActiveImageEditorKey).toHaveBeenCalledWith(ImageEditorKey.AdjustColors);
    expect(getPreviewCommand()).toEqual({
      type: EditImageCommandType.AdjustColors,
      controls: adjustColorsControls({whiteBalanceMethod: AdjustColorsWhiteBalanceMethod.Auto}),
      minValues: [0.1, 0.2, 0.3],
      maxValues: [0.9, 0.8, 0.7],
    });

    imageEditorControls.resetAll();

    expect(store.getState().adjustColorsControls.whiteBalanceMethod).toBe(
      AdjustColorsWhiteBalanceMethod.Percentile
    );
  });

  it('does not open Adjust Colors when the new image is not loaded', async () => {
    const {store, preview, setImageFileToEdit, setActiveImageEditorKey} =
      createTestStore(createImage());
    setImageFileToEdit.mockResolvedValueOnce(false);

    await store.getState().editImageWithAutoWhiteBalance(new Blob() as File);

    expect(setActiveImageEditorKey).not.toHaveBeenCalled();
    expect(preview).not.toHaveBeenCalled();
  });

  it('waits for non-percentile previews', async () => {
    const {store, preview} = createTestStore(createImage());
    preview.mockRejectedValueOnce(new Error('Preview failed'));
    store.setState({
      adjustColorsControls: adjustColorsControls({
        whiteBalanceMethod: AdjustColorsWhiteBalanceMethod.None,
      }),
    });

    await expect(store.getState().previewAdjustColors()).rejects.toThrow('Preview failed');
  });

  it('caches percentile values for the current committed image', async () => {
    const image = createImage();
    const resizedImage = createImage();
    imageOperations.resizeImageBitmap.mockResolvedValueOnce(resizedImage);
    imageOperations.calculatePercentiles.mockResolvedValueOnce([0.9, 0.8, 0.7]);
    const {store, getPreviewCommand} = createTestStore(image);

    store.setState({
      adjustColorsControls: adjustColorsControls({
        whiteBalanceMethod: AdjustColorsWhiteBalanceMethod.Percentile,
        saturation: 100,
      }),
    });
    await store.getState().previewAdjustColors();
    store.setState({
      adjustColorsControls: adjustColorsControls({
        whiteBalanceMethod: AdjustColorsWhiteBalanceMethod.Percentile,
        saturation: 110,
      }),
    });
    await store.getState().previewAdjustColors();

    expect(imageOperations.resizeImageBitmap).toHaveBeenCalledExactlyOnceWith(image, 2_000_000);
    expect(imageOperations.setImage).toHaveBeenCalledExactlyOnceWith(resizedImage, {
      findWhitePoint: false,
    });
    expect(imageOperations.calculatePercentiles).toHaveBeenCalledExactlyOnceWith(0.98);
    expect(getPreviewCommand()).toMatchObject({
      type: EditImageCommandType.AdjustColors,
      controls: {saturation: 110},
      maxValues: [0.9, 0.8, 0.7],
    });
  });

  it('takes Auto white balance levels from the image prepared once', async () => {
    const resizedImage = createImage();
    imageOperations.resizeImageBitmap.mockResolvedValueOnce(resizedImage);
    imageOperations.calculateAutoWhiteBalanceLevels.mockResolvedValue({
      minValues: [0.1, 0.09, 0.08],
      maxValues: [0.95, 0.97, 0.99],
    });
    const {store, getPreviewCommand} = createTestStore(createImage());

    store.setState({
      adjustColorsControls: adjustColorsControls({
        whiteBalanceMethod: AdjustColorsWhiteBalanceMethod.Auto,
      }),
    });
    await store.getState().previewAdjustColors();
    store.setState({
      adjustColorsControls: adjustColorsControls({
        whiteBalanceMethod: AdjustColorsWhiteBalanceMethod.Auto,
        saturation: 110,
      }),
    });
    await store.getState().previewAdjustColors();

    expect(imageOperations.setImage).toHaveBeenCalledExactlyOnceWith(resizedImage, {
      findWhitePoint: false,
    });
    expect(imageOperations.calculateAutoWhiteBalanceLevels.mock.calls).toEqual([[], []]);
    expect(getPreviewCommand()).toEqual({
      type: EditImageCommandType.AdjustColors,
      controls: store.getState().adjustColorsControls,
      minValues: [0.1, 0.09, 0.08],
      maxValues: [0.95, 0.97, 0.99],
    });
  });

  it('calculates the percentile again when its value changes', async () => {
    imageOperations.resizeImageBitmap.mockResolvedValueOnce(createImage());
    imageOperations.calculatePercentiles
      .mockResolvedValueOnce([0.9, 0.8, 0.7])
      .mockResolvedValueOnce([0.6, 0.5, 0.4]);
    const {store, getPreviewCommand} = createTestStore(createImage());

    store.getState().setAdjustColorsControls({
      whiteBalanceMethod: AdjustColorsWhiteBalanceMethod.Percentile,
    });
    await store.getState().previewAdjustColors();
    store.getState().setAdjustColorsControls({percentile: 90});
    await store.getState().previewAdjustColors();

    expect(imageOperations.calculatePercentiles.mock.calls).toEqual([[0.98], [0.9]]);
    expect(getPreviewCommand()).toMatchObject({maxValues: [0.6, 0.5, 0.4]});
  });

  it('keeps percentile values cached when switching between Percentile and Auto', async () => {
    const resizedImage = createImage();
    imageOperations.resizeImageBitmap.mockResolvedValueOnce(resizedImage);
    imageOperations.calculatePercentiles.mockResolvedValueOnce([0.9, 0.8, 0.7]);
    imageOperations.calculateAutoWhiteBalanceLevels.mockResolvedValueOnce({
      minValues: [0.1, 0.09, 0.08],
      maxValues: [0.95, 0.97, 0.99],
    });
    const {store, getPreviewCommand} = createTestStore(createImage());

    store.getState().setAdjustColorsControls({
      whiteBalanceMethod: AdjustColorsWhiteBalanceMethod.Percentile,
    });
    await store.getState().previewAdjustColors();
    store.getState().setAdjustColorsControls({
      whiteBalanceMethod: AdjustColorsWhiteBalanceMethod.Auto,
    });
    await store.getState().previewAdjustColors();
    store.getState().setAdjustColorsControls({
      whiteBalanceMethod: AdjustColorsWhiteBalanceMethod.Percentile,
    });
    await store.getState().previewAdjustColors();

    expect(imageOperations.setImage).toHaveBeenCalledExactlyOnceWith(resizedImage, {
      findWhitePoint: false,
    });
    expect(imageOperations.calculatePercentiles).toHaveBeenCalledExactlyOnceWith(0.98);
    expect(imageOperations.calculateAutoWhiteBalanceLevels).toHaveBeenCalledExactlyOnceWith();
    expect(getPreviewCommand()).toEqual({
      type: EditImageCommandType.AdjustColors,
      controls: store.getState().adjustColorsControls,
      maxValues: [0.9, 0.8, 0.7],
    });
  });

  it('prepares the percentile calculator again after a preview aborted while replacing its image', async () => {
    const firstImage = createImage();
    const firstResizedImage = createImage();
    const abortedResizedImage = createImage();
    const reloadedResizedImage = createImage();
    imageOperations.resizeImageBitmap
      .mockResolvedValueOnce(firstResizedImage)
      .mockResolvedValueOnce(abortedResizedImage)
      .mockResolvedValueOnce(reloadedResizedImage);
    imageOperations.calculatePercentiles
      .mockResolvedValueOnce([0.9, 0.8, 0.7])
      .mockResolvedValueOnce([0.6, 0.5, 0.4]);
    const {store, getPreviewCommand, abortPreview, setImage} = createTestStore(firstImage);

    store.getState().setAdjustColorsControls({
      whiteBalanceMethod: AdjustColorsWhiteBalanceMethod.Percentile,
    });
    await store.getState().previewAdjustColors();
    setImage(createImage());
    imageOperations.setImage.mockImplementationOnce(abortPreview);
    await expect(store.getState().previewAdjustColors()).rejects.toThrow();
    setImage(firstImage);
    await store.getState().previewAdjustColors();

    expect(imageOperations.setImage.mock.calls).toEqual([
      [firstResizedImage, {findWhitePoint: false}],
      [abortedResizedImage, {findWhitePoint: false}],
      [reloadedResizedImage, {findWhitePoint: false}],
    ]);
    expect(getPreviewCommand()).toMatchObject({maxValues: [0.6, 0.5, 0.4]});
  });

  it('prepares the percentile calculator again when the committed image changes', async () => {
    const firstImage = createImage();
    const secondImage = createImage();
    const firstResizedImage = createImage();
    const secondResizedImage = createImage();
    imageOperations.resizeImageBitmap
      .mockResolvedValueOnce(firstResizedImage)
      .mockResolvedValueOnce(secondResizedImage);
    imageOperations.calculatePercentiles
      .mockResolvedValueOnce([0.9, 0.8, 0.7])
      .mockResolvedValueOnce([0.6, 0.5, 0.4]);
    const {store, getPreviewCommand, setImage} = createTestStore(firstImage);

    store.getState().setAdjustColorsControls({
      whiteBalanceMethod: AdjustColorsWhiteBalanceMethod.Percentile,
    });
    await store.getState().previewAdjustColors();
    setImage(secondImage);
    await store.getState().previewAdjustColors();

    expect(imageOperations.resizeImageBitmap.mock.calls).toEqual([
      [firstImage, 2_000_000],
      [secondImage, 2_000_000],
    ]);
    expect(imageOperations.setImage.mock.calls).toEqual([
      [firstResizedImage, {findWhitePoint: false}],
      [secondResizedImage, {findWhitePoint: false}],
    ]);
    expect(imageOperations.calculatePercentiles.mock.calls).toEqual([[0.98], [0.98]]);
    expect(getPreviewCommand()).toMatchObject({maxValues: [0.6, 0.5, 0.4]});
  });
});

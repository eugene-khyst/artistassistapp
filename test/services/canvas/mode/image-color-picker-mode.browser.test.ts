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

import {Rectangle, Vector} from '@eugene-khyst/artistassistapp-image-processing/math/geometry';
import {expect, it, vi} from 'vitest';

import {
  ImageColorPickerEventType,
  ImageColorPickerMode,
  type PipettePointSetEvent,
} from '@/services/canvas/mode/image-color-picker-mode';

it('keeps the pipette on visible paint when the next pick is empty', () => {
  const canvas = new OffscreenCanvas(20, 10);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#285078';
  ctx.fillRect(5, 5, 1, 1);
  const dimension = new Rectangle(new Vector(canvas.width, canvas.height));
  const mode = new ImageColorPickerMode();
  mode.activate({
    getCanvas: () => document.createElement('canvas'),
    getImages: () => [canvas],
    getImageIndex: () => 0,
    getImageDimension: () => dimension,
    getSourceImageDimension: () => dimension,
    getZoom: () => 1,
    isExporting: () => false,
    zoomToFit: vi.fn(),
    requestRedraw: vi.fn(),
    refreshCursor: vi.fn(),
  });
  mode.onImagesLoaded();
  mode.setPipetteDiameter(5);
  const listener = vi.fn<(event: PipettePointSetEvent) => void>();
  mode.events.subscribe(ImageColorPickerEventType.PipettePointSet, listener);
  for (const x of [5, 15]) {
    const imagePoint = new Vector(x, 5);
    const imageCenteredPoint = imagePoint.subtract(dimension.center);
    mode.setPipettePoint({
      imagePoint,
      imageCenteredPoint,
      worldPoint: imageCenteredPoint,
      canvasPoint: imagePoint,
    });
  }
  expect(listener).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      rgb: [40, 80, 120],
      imagePoint: new Vector(5, 5),
    })
  );
});

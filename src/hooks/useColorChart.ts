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

import {isRgbEqual, type RgbTuple, WHITE} from '@eugene-khyst/artistassistapp-color-mixer';
import {findWhitePoint} from '@eugene-khyst/artistassistapp-image-processing/color/swatch-regions';
import {Rectangle, type Vector} from '@eugene-khyst/artistassistapp-image-processing/math/geometry';
import {
  drawImageToOffscreenCanvas,
  IMAGE_SIZE,
  offscreenCanvasToImageData,
  ResizeImage,
} from '@eugene-khyst/artistassistapp-image-processing/utils/graphics';
import {useEffect, useState} from 'react';

interface WhitePoint {
  rgb: RgbTuple;
  imageCenteredPoint?: Vector;
}

interface ColorChart {
  blob: Blob;
  imageBitmap?: ImageBitmap;
}

async function findChartWhitePoint(image: ImageBitmap): Promise<WhitePoint | null> {
  const preview = await createImageBitmap(
    image,
    ResizeImage.resizeToPixelCount(IMAGE_SIZE['2K'])(image)
  );
  try {
    const data = offscreenCanvasToImageData(
      ...drawImageToOffscreenCanvas(preview, {willReadFrequently: true})
    );
    const point = findWhitePoint(data);
    if (!point) return null;
    return {
      rgb: point.rgb,
      imageCenteredPoint: Rectangle.UNIT.mapPointTo(point, Rectangle.centered(image)),
    };
  } finally {
    preview.close();
  }
}

export function useColorChart(blob?: Blob | null) {
  const [chart, setChart] = useState<ColorChart>();
  const [whitePoint, setWhitePoint] = useState<WhitePoint | null>(null);

  useEffect(() => {
    if (!blob) return;
    const controller = new AbortController();
    let imageBitmap: ImageBitmap | undefined;
    void (async () => {
      let detected: WhitePoint | null = null;
      try {
        imageBitmap = await createImageBitmap(blob);
        if (controller.signal.aborted) {
          imageBitmap.close();
          return;
        }
        detected = await findChartWhitePoint(imageBitmap);
      } catch (error) {
        if (!controller.signal.aborted) console.error(error);
      }
      if (!controller.signal.aborted) {
        setWhitePoint(detected);
        setChart({blob, imageBitmap});
      }
    })();
    return () => {
      controller.abort();
      imageBitmap?.close();
      setChart(current => (current?.blob === blob ? undefined : current));
    };
  }, [blob]);

  const imageBitmap = chart?.blob === blob ? chart?.imageBitmap : undefined;
  return {
    isLoading: !!blob && chart?.blob !== blob,
    imageBitmap,
    whitePoint:
      imageBitmap && whitePoint && !isRgbEqual(...whitePoint.rgb, ...WHITE) ? whitePoint : null,
    setWhitePoint,
  };
}

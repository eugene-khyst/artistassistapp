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

import {Vector} from '@eugene-khyst/artistassistapp-image-processing/math/geometry';
import {createElement, useLayoutEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {expect, it} from 'vitest';

import {useColorChart} from '@/hooks/useColorChart';

it('detects white once per chart and keeps manual changes until the photo changes', async () => {
  let chart: ReturnType<typeof useColorChart>;
  function Chart({blob}: {blob: Blob}) {
    const state = useColorChart(blob);
    useLayoutEffect(() => {
      chart = state;
    });
    return null;
  }
  const root = createRoot(document.createElement('div'));
  const show = async (blob: Blob) => {
    const previous = chart;
    root.render(createElement(Chart, {blob}));
    await expect.poll(() => chart !== previous && !chart.isLoading).toBe(true);
  };
  const canvas = new OffscreenCanvas(96, 64);
  const context = canvas.getContext('2d')!;
  context.fillStyle = 'rgb(230, 210, 190)';
  context.fillRect(64, 0, 32, 32);
  const first = await canvas.convertToBlob();
  try {
    await show(first);
    expect(chart!.whitePoint).toEqual({
      rgb: [230, 210, 190],
      imageCenteredPoint: new Vector(32, -16),
    });
    chart!.setWhitePoint({rgb: [240, 235, 230]});
    await show(first);
    expect(chart!.whitePoint).toEqual({rgb: [240, 235, 230]});
    chart!.setWhitePoint(null);
    await show(first);
    expect(chart!.whitePoint).toBeNull();

    context.fillStyle = 'rgb(245, 245, 245)';
    context.fillRect(0, 32, 32, 32);
    await show(await canvas.convertToBlob());
    expect(chart!.whitePoint).toEqual({
      rgb: [245, 245, 245],
      imageCenteredPoint: new Vector(-32, 16),
    });
    chart!.setWhitePoint({rgb: [255, 255, 255]});
    await expect.poll(() => chart!.whitePoint).toBeNull();
    context.fillStyle = '#fff';
    context.fillRect(0, 0, 96, 64);
    await show(await canvas.convertToBlob());
    expect(chart!.whitePoint).toBeNull();

    context.clearRect(0, 0, 96, 64);
    await show(await canvas.convertToBlob());
    expect(chart!.imageBitmap).toBeDefined();
    expect(chart!.whitePoint).toBeNull();
  } finally {
    root.unmount();
  }
});

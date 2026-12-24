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
  type Color,
  Colorant,
  type ColorMixture,
  type ColorMixturePart,
  hexToRgb,
  type RgbTuple,
} from '@eugene-khyst/artistassistapp-color-mixer';
import {Trans, useLingui} from '@lingui/react/macro';
import {
  type CheckboxOptionType,
  Drawer,
  Form,
  Radio,
  type RadioChangeEvent,
  Typography,
} from 'antd';
import {useEffect, useState} from 'react';

import {ColorMixtureDescription} from '@/components/color/ColorMixtureDescription';
import {COLOR_TYPE_LABELS} from '@/components/messages';
import {useReflectanceChart} from '@/hooks/useReflectanceChart';

type ChartMode = 'similarity' | 'mixture';

interface Props {
  defaultChartMode?: ChartMode;
  colorMixture?: ColorMixture;
  targetColorHex?: string | null;
  open?: boolean;
  onClose?: () => void;
}

export function ReflectanceChartDrawer({
  defaultChartMode = 'mixture',
  colorMixture,
  targetColorHex,
  open = false,
  onClose,
}: Readonly<Props>) {
  const {t} = useLingui();

  const {ref: canvasRef, reflectanceChart} = useReflectanceChart();

  const [chartMode, setChartMode] = useState<ChartMode>(defaultChartMode);

  useEffect(() => {
    if (!reflectanceChart) {
      return;
    }
    reflectanceChart.removeAllSeries();
    if (colorMixture) {
      const {layerRgb, layerRho, parts, white, underlayerRgb} = colorMixture;
      reflectanceChart.addReflectance(layerRho, layerRgb, 3);
      if (chartMode === 'mixture') {
        // The curve that mixes, in its own color: for a color with undertones, the masstone.
        const addColor = (color: Color) => {
          const colorant = Colorant.fromColor(color);
          reflectanceChart.addReflectance(colorant.toRho(), colorant.toRgbTuple());
        };
        parts.forEach(({color}: ColorMixturePart) => {
          addColor(color);
        });
        if (white) {
          addColor(white);
        }
        if (underlayerRgb) {
          reflectanceChart.addReflectance(
            Colorant.fromRgb(...underlayerRgb).toRho(),
            underlayerRgb
          );
        }
      }
    }
    if (targetColorHex && chartMode === 'similarity') {
      const rgb: RgbTuple = hexToRgb(targetColorHex);
      reflectanceChart.addReflectance(Colorant.fromRgb(...rgb).toRho(), rgb);
    }
  }, [reflectanceChart, targetColorHex, colorMixture, chartMode]);

  const handleChartModeChange = (e: RadioChangeEvent) => {
    setChartMode(e.target.value as ChartMode);
  };

  const chartOptions: CheckboxOptionType<ChartMode>[] = [
    {value: 'similarity', label: <Trans>Similarity</Trans>},
    {value: 'mixture', label: <Trans>Mixture</Trans>},
  ];

  return (
    <Drawer
      title={<Trans>Spectral reflectance curve</Trans>}
      placement="right"
      size="large"
      open={open}
      onClose={onClose}
    >
      <canvas ref={canvasRef} width="688" height="388" className="u-mb" />
      {targetColorHex && (
        <Form.Item
          label={<Trans>Mode</Trans>}
          tooltip={
            <Trans>
              Similarity mode compares the target and suggested colors. In Mixture mode, the parts
              of the color that make up the mixture are displayed.
            </Trans>
          }
          className="u-mb-0"
        >
          <Radio.Group
            options={chartOptions}
            value={chartMode}
            onChange={handleChartModeChange}
            optionType="button"
            buttonStyle="solid"
          />
        </Form.Item>
      )}
      {colorMixture && (
        <>
          <Typography.Title level={4}>{t(COLOR_TYPE_LABELS[colorMixture.type])}</Typography.Title>
          <ColorMixtureDescription colorMixture={colorMixture} />
        </>
      )}
    </Drawer>
  );
}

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

/* eslint-disable @eslint-react/no-array-index-key -- This display-only list has stateless children. */

import {
  type ColorMixture,
  type ColorMixturePart,
  isFullStrength,
  rgbToHex,
  toRatio,
} from '@eugene-khyst/artistassistapp-color-mixer';
import {Trans} from '@lingui/react/macro';
import {Space, Typography} from 'antd';
import {memo} from 'react';

import {ColorSquare} from '@/components/color/chip/ColorSquare';
import {useAppStore} from '@/stores/app-store';
import {formatFraction, formatRatio} from '@/utils/format';

import {ColorDescription} from './ColorDescription';
import {ConsistencyDescription} from './ConsistencyDescription';
import {MixingRatioHelp} from './MixingRatioHelp';

interface Props {
  colorMixture: ColorMixture;
  showColors?: boolean;
  showConsistency?: boolean;
  showTooltips?: boolean;
}

export const ColorMixtureDescription = memo(function ColorMixtureDescription({
  colorMixture: {
    key,
    type,
    parts,
    colorMixtureRgb,
    whiteFraction,
    white,
    tintRgb,
    consistency,
    underlayerRgb,
    layerRgb,
  },
  showColors = true,
  showConsistency = true,
  showTooltips = true,
}: Readonly<Props>) {
  const inPalette = useAppStore(state => !!state.paletteColorMixtures.get(type)?.has(key));
  const [whitePart, colorMixturePart] = toRatio(whiteFraction);
  const partsRatioText: string = parts.map(({part}: ColorMixturePart) => part).join(':');
  const whiteRatioText: string = formatRatio(whiteFraction, true);
  return (
    <Space orientation="vertical">
      {showColors && (
        <>
          {parts.length > 1 && (
            <Space size={4}>
              <Typography.Text>
                <Trans>
                  Mix colors in a <Typography.Text strong>{partsRatioText} ratio</Typography.Text>
                </Trans>
              </Typography.Text>
              {showTooltips && (
                <MixingRatioHelp
                  showComparisonHelp={!inPalette}
                  example={{colors: parts.map(({color}) => color)}}
                />
              )}
            </Space>
          )}
          <Space>
            {parts.length > 1 ? (
              <>
                <Space orientation="vertical">
                  {parts.map(({color, part}: ColorMixturePart, i: number) => {
                    return <ColorDescription colorType={type} key={i} color={color} text={part} />;
                  })}
                </Space>
                <Typography.Text>=</Typography.Text>
                <ColorSquare hex={rgbToHex(...colorMixtureRgb)} size="large" />
              </>
            ) : (
              <ColorDescription colorType={type} color={parts[0]!.color} />
            )}
          </Space>
        </>
      )}
      {white && (
        <>
          <Space size={4}>
            <Typography.Text>
              <Trans>
                Add white in a <Typography.Text strong>{whiteRatioText} ratio</Typography.Text>
              </Trans>
            </Typography.Text>
            {showTooltips && (
              <MixingRatioHelp showComparisonHelp={!inPalette} example={{parts, white}} />
            )}
          </Space>
          <Space>
            <Space orientation="vertical">
              <Space>
                <ColorSquare
                  hex={rgbToHex(...colorMixtureRgb)}
                  text={colorMixturePart}
                  size="large"
                />
                <Typography.Text>
                  <Trans>Color mixture</Trans>
                </Typography.Text>
              </Space>
              <ColorDescription colorType={type} color={white} text={whitePart} />
            </Space>
            <Typography.Text>=</Typography.Text>
            <ColorSquare hex={rgbToHex(...tintRgb)} size="large" />
          </Space>
        </>
      )}
      {showConsistency && (
        <>
          <ConsistencyDescription
            colorType={type}
            consistency={consistency}
            showTooltip={showTooltips}
          />
          {underlayerRgb && (
            <Space>
              <ColorSquare
                hex={rgbToHex(...tintRgb)}
                text={isFullStrength({consistency}) ? undefined : formatFraction(consistency)}
                size="large"
              />
              <Typography.Text>
                <Trans>over</Trans>
              </Typography.Text>
              <ColorSquare hex={rgbToHex(...underlayerRgb)} size="large" />
              <Typography.Text>=</Typography.Text>
              <ColorSquare hex={rgbToHex(...layerRgb)} size="large" />
            </Space>
          )}
        </>
      )}
    </Space>
  );
});

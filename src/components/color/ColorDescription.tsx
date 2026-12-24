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
  type ColorBrandDefinition,
  type ColorType,
  rgbToHex,
  WHITE_HEX,
} from '@eugene-khyst/artistassistapp-color-mixer';
import {Space, Tooltip, Typography} from 'antd';

import {ColorSquare} from '@/components/color/chip/ColorSquare';
import {OpacityIcon} from '@/components/color/OpacityIcon';
import {WarmthIcon} from '@/components/color/WarmthIcon';
import {useColorBrands} from '@/hooks/useColorBrands';
import {formatColorLabel} from '@/services/color/colors';

interface Props {
  colorType: ColorType;
  color: Color;
  text?: string | number;
}

export function ColorDescription({colorType, color, text}: Readonly<Props>) {
  const {brands} = useColorBrands(colorType);

  const {brand: brandId, rgb, undertones, opacity, warmth} = color;
  const brand: ColorBrandDefinition | undefined = brands?.get(brandId);

  if (!brand) {
    return <ColorSquare hex={WHITE_HEX} size="large" />;
  }

  const {shortName, fullName} = brand;
  return (
    <Space>
      <ColorSquare hex={rgbToHex(...rgb)} size="large" text={text} undertones={undertones} />
      <span>
        <Tooltip title={fullName}>
          <Typography.Text>{shortName || fullName}</Typography.Text>
        </Tooltip>
        <br />
        <Space align="center">
          <Typography.Text strong>{formatColorLabel(color, brand)}</Typography.Text>
          <OpacityIcon opacity={opacity} />
          <WarmthIcon warmth={warmth} />
        </Space>
      </span>
    </Space>
  );
}

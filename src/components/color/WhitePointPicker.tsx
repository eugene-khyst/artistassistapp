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

import {AimOutlined, CheckOutlined} from '@ant-design/icons';
import {WHITE_HEX} from '@eugene-khyst/artistassistapp-color-mixer';
import {Trans, useLingui} from '@lingui/react/macro';
import {Button, Space} from 'antd';
import type {AggregationColor} from 'antd/es/color-picker/color';

import {ColorPicker} from './ColorPicker';
import styles from './WhitePointPicker.module.css';

interface WhitePointPickerProps {
  value: string;
  picking: boolean;
  onPickingChange: (picking: boolean) => void;
  onChange: (hex: string) => void;
}

export function WhitePointPicker({
  value,
  picking,
  onPickingChange,
  onChange,
}: Readonly<WhitePointPickerProps>) {
  const {t} = useLingui();
  return (
    <Space.Compact>
      <ColorPicker
        title={t`White point`}
        value={value}
        onChangeComplete={(color: AggregationColor) => {
          onChange(color.toHexString());
        }}
        showText
        disabledAlpha
        presets={[{label: <Trans>White</Trans>, colors: [WHITE_HEX]}]}
      />
      <Button
        icon={picking ? <CheckOutlined /> : <AimOutlined />}
        type={picking ? 'primary' : 'default'}
        onClick={() => {
          onPickingChange(!picking);
        }}
        className={styles['pickButton']}
      >
        {picking ? <Trans>Done</Trans> : <Trans>Pick</Trans>}
      </Button>
    </Space.Compact>
  );
}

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

import {CheckOutlined, DeleteOutlined, PlusOutlined} from '@ant-design/icons';
import {
  ColorType,
  isMixable,
  normalizeHex,
  sortHexIndicesByLightness,
  toHexString,
  WHITE_HEX,
} from '@eugene-khyst/artistassistapp-color-mixer';
import {Trans, useLingui} from '@lingui/react/macro';
import {Button, Flex, Form} from 'antd';
import {useState} from 'react';

import {ColorSquare} from '@/components/color/chip/ColorSquare';
import {isValidCustomUndertone} from '@/services/color/custom-color';

import {ColorPicker} from './ColorPicker';
import styles from './UndertoneEditor.module.css';

interface Props {
  index: number;
  paintType?: ColorType;
  hasChart: boolean;
  sampling: boolean;
  onToggleSampling: () => void;
}

export function UndertoneEditor({index, paintType, ...props}: Readonly<Props>) {
  const {t} = useLingui();
  const form = Form.useFormInstance();
  const washes = paintType === ColorType.WatercolorPaint;
  const validate = async (_: unknown, swatches?: string[]) => {
    const type = form.getFieldValue('type') as ColorType | undefined;
    const hex = form.getFieldValue(['colors', index, 'hex']) as string;
    if (
      type &&
      isMixable(type) &&
      hex &&
      swatches?.some(swatch => !isValidCustomUndertone(hex, swatch, type))
    ) {
      return Promise.reject(
        new Error(
          type === ColorType.WatercolorPaint
            ? t`Choose a wash lighter than the main color. Avoid bare paper.`
            : t`Choose a tint lighter than the main color. Avoid pure white.`
        )
      );
    }
  };
  return (
    <Form.Item
      className={styles['swatches']}
      name={[index, 'undertones']}
      dependencies={['type']}
      hidden={!paintType}
      rules={[{validator: validate}]}
    >
      <Swatches {...props} title={paintType && (washes ? t`Wash` : t`Tint`)} />
    </Form.Item>
  );
}

interface SwatchProps extends Omit<Props, 'index' | 'paintType'> {
  title?: string;
  id?: string;
  value?: string[];
  onChange?: (swatches: string[]) => void;
}

function Swatches({
  id,
  value = [],
  onChange,
  title,
  hasChart,
  sampling,
  onToggleSampling,
}: Readonly<SwatchProps>) {
  if (!title) {
    return null;
  }
  return (
    <Flex align="center" gap={4} wrap id={id}>
      {sortHexIndicesByLightness(value).map(sourceIndex => (
        <SwatchPicker
          key={sourceIndex}
          title={title}
          hex={toHexString(value[sourceIndex]!)}
          onApply={hex => {
            const next = [...value];
            next[sourceIndex] = hex;
            onChange?.(next);
          }}
          onRemove={() => onChange?.(value.filter((_, index) => index !== sourceIndex))}
        />
      ))}
      {hasChart ? (
        <Button
          size="small"
          type={sampling ? 'primary' : 'default'}
          icon={sampling ? <CheckOutlined /> : <PlusOutlined />}
          onClick={onToggleSampling}
        >
          {sampling ? <Trans>Done</Trans> : title}
        </Button>
      ) : (
        <SwatchPicker title={title} onApply={hex => onChange?.([...value, hex])} />
      )}
    </Flex>
  );
}

interface SwatchPickerProps {
  title: string;
  hex?: string;
  onApply: (hex: string) => void;
  onRemove?: () => void;
}

function SwatchPicker({title, hex, onApply, onRemove}: Readonly<SwatchPickerProps>) {
  const {t} = useLingui();
  const [draft, setDraft] = useState<string | null>(null);
  const initialHex = normalizeHex(hex ?? WHITE_HEX);
  const trigger = (
    <Button
      type={hex ? 'text' : 'default'}
      size="small"
      title={hex && `${title} ${hex}`}
      icon={hex ? <ColorSquare hex={hex} /> : <PlusOutlined />}
      onClick={
        draft === null
          ? () => {
              setDraft(initialHex);
            }
          : undefined
      }
    >
      {!hex && title}
    </Button>
  );
  if (draft === null) {
    return trigger;
  }
  return (
    <ColorPicker
      open
      disabledAlpha
      title={title}
      defaultValue={initialHex}
      onOpenChange={open => {
        if (!open) setDraft(null);
      }}
      onChange={color => {
        setDraft(normalizeHex(color.toHexString()));
      }}
      footer={
        <Flex justify="end" gap="small" className={styles['actions']}>
          {onRemove && (
            <Button
              danger
              icon={<DeleteOutlined />}
              onClick={() => {
                setDraft(null);
                onRemove();
              }}
            >
              <Trans>Remove</Trans>
            </Button>
          )}
          <Button
            type="primary"
            disabled={draft === initialHex}
            onClick={() => {
              onApply(draft);
              setDraft(null);
            }}
          >
            {hex ? t`Apply` : t`Add`}
          </Button>
        </Flex>
      }
    >
      {trigger}
    </ColorPicker>
  );
}

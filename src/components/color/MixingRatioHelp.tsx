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

import {InfoCircleOutlined} from '@ant-design/icons';
import {
  type Color,
  Colorant,
  type ColorMixturePart,
  rgbToHex,
} from '@eugene-khyst/artistassistapp-color-mixer';
import {Trans, useLingui} from '@lingui/react/macro';
import {Button, Flex, Popover, Typography} from 'antd';
import type {ReactNode} from 'react';

import {ColorSquare} from '@/components/color/chip/ColorSquare';

import styles from './MixingRatioHelp.module.css';

type Example = {colors: readonly Color[]} | {parts: readonly ColorMixturePart[]; white: Color};

interface Props {
  intro?: ReactNode;
  example?: Example;
  showComparisonHelp?: boolean;
}

export function MixingRatioHelp({intro, example, showComparisonHelp = true}: Readonly<Props>) {
  const {t} = useLingui();

  return (
    <Popover
      trigger="click"
      destroyOnHidden
      classNames={{root: styles['popover'], container: styles['container']}}
      content={
        <Flex vertical gap="small">
          {intro && <Typography.Text>{intro}</Typography.Text>}
          <Typography.Text>
            {example && 'colors' in example && example.colors.length > 2 ? (
              <Trans>
                The numbers follow the colors in order. See how the mix changes when you double one
                color.
              </Trans>
            ) : (
              <Trans>
                A 1:1 mix looks about halfway between the two colors. A 2:1 mix leans toward the
                first color.
              </Trans>
            )}
          </Typography.Text>
          {example && <RatioExamples example={example} />}
          <Typography.Text>
            <Trans>
              Ratios are a starting point. Add stronger paints a little at a time and adjust by eye.
            </Trans>
          </Typography.Text>
          {showComparisonHelp && (
            <Typography.Text>
              <Trans>
                Add your mix to the palette. Then open the <strong>Palette</strong> tab and use{' '}
                <strong>Compare your mix</strong> to check your swatch.
              </Trans>
            </Typography.Text>
          )}
        </Flex>
      }
    >
      <Button type="text" icon={<InfoCircleOutlined />} aria-label={t`What mixing ratios mean`} />
    </Popover>
  );
}

function examplePaint(color: Color, index: number) {
  return {
    key: `${color.brand}-${color.id}-${index}`,
    name: color.name,
    paint: Colorant.fromColor(color),
  };
}

function useExamplePaints(example: Example) {
  const {t} = useLingui();
  if ('white' in example) {
    const {parts, white} = example;
    const [premix] = Colorant.mixKM(
      parts.map(({color}) => Colorant.fromColor(color)),
      [parts.map(({part}) => part)]
    );
    return [
      {
        key: 'mixture',
        name: parts.length === 1 ? parts[0]!.color.name : t`Color mixture`,
        paint: premix!,
      },
      examplePaint(white, 1),
    ];
  }
  if (example.colors.length < 2) {
    return [
      {key: 'yellow', name: t`Yellow`, paint: Colorant.fromRgb(255, 208, 25)},
      {key: 'red', name: t`Red`, paint: Colorant.fromRgb(215, 38, 25)},
    ];
  }
  return example.colors.map(examplePaint);
}

const PAIR_RATIOS = [
  [1, 0],
  [2, 1],
  [1, 1],
  [1, 2],
  [0, 1],
] as const;

function RatioExamples({example}: {example: Example}) {
  const paints = useExamplePaints(example);
  const ratios =
    paints.length === 2
      ? PAIR_RATIOS
      : [
          paints.map(() => 1),
          ...paints.map((_, doubled) => paints.map((_, i) => (i === doubled ? 2 : 1))),
        ];
  const mixes = Colorant.mixKM(
    paints.map(({paint}) => paint),
    ratios
  );
  return (
    <Flex vertical gap="small">
      <Flex gap="small" wrap>
        {paints.map(({paint, name, key}) => (
          <Flex align="center" gap={4} key={key} className="u-min-w-0">
            <ColorSquare hex={rgbToHex(...paint.toRgbTuple())} />
            <Typography.Text className={styles['paintName']}>{name}</Typography.Text>
          </Flex>
        ))}
      </Flex>
      <div className={styles['examples']}>
        {ratios.map((ratio, index) => (
          <Flex vertical align="center" gap={4} key={ratio.join(':')}>
            <ColorSquare hex={rgbToHex(...mixes[index]!.toRgbTuple())} size="large" />
            <span className={styles['ratio']} dir="ltr">
              {ratio.map((part, i) => (
                <span key={paints[i]!.key}>
                  {i > 0 && ':'}
                  {part === 2 ? <strong>{part}</strong> : part}
                </span>
              ))}
            </span>
          </Flex>
        ))}
      </div>
    </Flex>
  );
}

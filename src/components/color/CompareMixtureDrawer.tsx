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
  COLOR_MIXING,
  type ColorMixture,
  ColorType,
  gcd,
  getMixtureMatchScore,
  isFullStrength,
  isRgbEqual,
  type MixtureAdjustment,
  MixtureAdjustmentKind,
  PAPER_WHITE,
  recommendMixtureAdjustment,
  rgbToHex,
} from '@eugene-khyst/artistassistapp-color-mixer';
import {
  createImageBitmapAndResize,
  IMAGE_SIZE,
  ResizeImage,
} from '@eugene-khyst/artistassistapp-image-processing/utils/graphics';
import {Trans, useLingui} from '@lingui/react/macro';
import {Col, Drawer, Flex, Grid, Row, Space, Typography} from 'antd';
import {type ReactNode, useCallback, useEffect, useMemo, useRef, useState} from 'react';

import {ColorSquare} from '@/components/color/chip/ColorSquare';
import {PhotoPicker} from '@/components/file/PhotoPicker';
import {useZoomableImageCanvas} from '@/hooks/useZoomableImageCanvas';
import {
  type ComparisonRegions,
  ImageComparisonMode,
} from '@/services/canvas/mode/image-comparison-mode';
import {
  findMixtureRegions,
  MixturePhotoProblem,
  type MixturePhotoSamples,
  sampleMixturePhoto,
} from '@/services/image/compare-mixture';
import {formatFraction, formatRatio} from '@/utils/format';

import {ColorDescription} from './ColorDescription';
import styles from './CompareMixtureDrawer.module.css';

const SAMPLE_MESSAGES: Record<MixturePhotoProblem, ReactNode> = {
  [MixturePhotoProblem.MissingRegions]: (
    <Trans>
      Drag one square onto the white paper or canvas and the other onto your mix to compare them
    </Trans>
  ),
  [MixturePhotoProblem.InvalidReference]: (
    <Trans>Move the white point to the white paper or canvas, away from shadows and glare</Trans>
  ),
  [MixturePhotoProblem.OverlappingRegions]: <Trans>Move the squares so they do not overlap</Trans>,
};

interface Props {
  colorMixture: ColorMixture;
  onClose: () => void;
}

function tintWhitePart({type, parts}: ColorMixture): number {
  if (!COLOR_MIXING[type].tint) {
    return 0;
  }
  return parts.reduce((sum, {color, part}) => sum + (color.isWhite ? part : 0), 0);
}

function getTintRatio(mixture: ColorMixture): string | null {
  if (mixture.white) {
    return formatRatio(mixture.whiteFraction, true);
  }
  const whitePart = tintWhitePart(mixture);
  if (!whitePart) {
    return null;
  }
  const totalPart = mixture.parts.reduce((sum, {part}) => sum + part, 0);
  const colorPart = totalPart - whitePart;
  if (colorPart <= 0) {
    return null;
  }
  const divisor = gcd(colorPart, whitePart);
  return formatRatio([whitePart / divisor, totalPart / divisor], true);
}

function SwatchInstructions({mixture}: {mixture: ColorMixture}) {
  const thickness = formatFraction(mixture.consistency);
  const tintRatio = getTintRatio(mixture);
  if (tintRatio) {
    if (isFullStrength(mixture)) {
      return <Trans>Mix your color with white in a {tintRatio} ratio and paint a swatch</Trans>;
    }
    return (
      <Trans>
        Mix your color with white in a {tintRatio} ratio. Paint a swatch at {thickness} of full
        thickness.
      </Trans>
    );
  }
  if (isFullStrength(mixture)) {
    return <Trans>Paint a swatch of your mix</Trans>;
  }
  if (mixture.type === ColorType.WatercolorPaint) {
    const ratio = formatRatio(mixture.consistency);
    return <Trans>Paint a wash using a {ratio} ratio of paint to water</Trans>;
  }
  return <Trans>Paint a swatch at {thickness} of full thickness</Trans>;
}

export function CompareMixtureDrawer({colorMixture, onClose}: Readonly<Props>) {
  const {t} = useLingui();
  const screens = Grid.useBreakpoint();
  const [photo, setPhoto] = useState<ImageBitmap | null>(null);
  const [loading, setLoading] = useState(false);
  const [photoError, setPhotoError] = useState(false);
  const [regions, setRegions] = useState<ComparisonRegions>([null, null]);
  const photoRequestRef = useRef(0);
  useEffect(
    () => () => {
      photoRequestRef.current++;
    },
    []
  );
  useEffect(
    () => () => {
      photo?.close();
    },
    [photo]
  );

  const {underlayerRgb} = colorMixture;
  const [targetR, targetG, targetB] = colorMixture.layerRgb;
  const modeSupplier = useCallback(
    () =>
      new ImageComparisonMode({
        onChange: setRegions,
        getInitialRegions: image => findMixtureRegions(image, [targetR, targetG, targetB]),
      }),
    [targetR, targetG, targetB]
  );
  const {ref: canvasRef} = useZoomableImageCanvas(modeSupplier, photo, photo);

  const selectPhoto = async (files: File[]): Promise<void> => {
    const file = files[0];
    if (!file) {
      return;
    }
    const request = ++photoRequestRef.current;
    setLoading(true);
    setPhotoError(false);
    try {
      const image = await createImageBitmapAndResize(
        file,
        ResizeImage.resizeToPixelCount(IMAGE_SIZE['2K'])
      );
      if (request !== photoRequestRef.current) {
        image.close();
        return;
      }
      setRegions([null, null]);
      setPhoto(image);
    } catch {
      if (request === photoRequestRef.current) {
        setPhotoError(true);
      }
    } finally {
      if (request === photoRequestRef.current) {
        setLoading(false);
      }
    }
  };

  const samples = useMemo<MixturePhotoSamples>(
    () =>
      photo
        ? sampleMixturePhoto(photo, regions)
        : {reference: null, mixture: null, problem: MixturePhotoProblem.MissingRegions},
    [photo, regions]
  );
  const adjustment = useMemo(
    () => (samples.mixture ? recommendMixtureAdjustment(colorMixture, samples.mixture) : null),
    [colorMixture, samples.mixture]
  );

  const matchScoreText = samples.mixture
    ? getMixtureMatchScore(colorMixture, samples.mixture).toFixed(1)
    : null;

  const targetColor = (
    <Space>
      <ColorSquare hex={rgbToHex(...colorMixture.layerRgb)} size="large" />
      <Typography.Text>
        <Trans>Target color</Trans>
      </Typography.Text>
    </Space>
  );

  return (
    <Drawer
      title={<Trans>Compare your mix</Trans>}
      open
      placement="right"
      size={screens.sm ? 'large' : '100%'}
      onClose={onClose}
    >
      <Flex vertical gap="middle">
        <Typography.Text strong>
          <SwatchInstructions mixture={colorMixture} />
        </Typography.Text>
        {underlayerRgb && !isRgbEqual(...underlayerRgb, ...PAPER_WHITE) && (
          <Space>
            <ColorSquare hex={rgbToHex(...underlayerRgb)} />
            <Typography.Text>
              <Trans>Paint over the same background color as in the recipe</Trans>
            </Typography.Text>
          </Space>
        )}
        {!photo && (
          <Typography.Text>
            <Trans>
              If the color changes as it dries, let the swatch dry first. Take a photo in even
              light. Include some white paper or canvas in the photo so you can set the white point.
            </Trans>
          </Typography.Text>
        )}
        <PhotoPicker loading={loading} error={photoError} onChange={selectPhoto} />
        {photo ? (
          <Row gutter={[24, 16]}>
            <Col xs={24} md={12}>
              <Flex vertical gap="small">
                <div className={styles['canvasContainer']}>
                  <canvas
                    ref={canvasRef}
                    className={styles['canvas']}
                    aria-label={t`Photo with squares on the white point and your mix`}
                  />
                </div>
                {samples.problem !== null ? (
                  <Typography.Text type="warning">
                    {SAMPLE_MESSAGES[samples.problem]}
                  </Typography.Text>
                ) : (
                  <Typography.Text>
                    <Trans>
                      Check that one square, the white point, is on the white paper or canvas and
                      the other is on your mix. Drag a square to move it.
                    </Trans>
                  </Typography.Text>
                )}
              </Flex>
            </Col>
            <Col xs={24} md={12}>
              <Flex vertical gap="middle">
                <Flex vertical gap="small">
                  {targetColor}
                  <Space>
                    <ColorSquare
                      hex={samples.mixture ? rgbToHex(...samples.mixture) : null}
                      size="large"
                    />
                    <Flex vertical>
                      <Typography.Text>
                        <Trans>Your mix</Trans>
                      </Typography.Text>
                      {matchScoreText !== null && (
                        <Typography.Text>
                          <Trans>
                            <Typography.Text strong>{matchScoreText}%</Typography.Text> match
                          </Trans>
                        </Typography.Text>
                      )}
                    </Flex>
                  </Space>
                  <Space>
                    <ColorSquare
                      hex={samples.reference ? rgbToHex(...samples.reference) : null}
                      size="large"
                    />
                    <Typography.Text>
                      <Trans>White point</Trans>
                    </Typography.Text>
                  </Space>
                </Flex>
                {!loading && adjustment && (
                  <Flex
                    vertical
                    gap="small"
                    role="status"
                    aria-live="polite"
                    className={styles['advice']}
                  >
                    <AdjustmentAdvice adjustment={adjustment} mixture={colorMixture} />
                  </Flex>
                )}
              </Flex>
            </Col>
          </Row>
        ) : (
          targetColor
        )}
      </Flex>
    </Drawer>
  );
}

function PaintInstruction({
  mixture,
  colors,
}: {
  mixture: ColorMixture;
  colors: readonly [Color, ...Color[]];
}) {
  if (colors.length > 1) return <Trans>Add a little more of each paint</Trans>;
  const [paint] = colors;
  if (paint.isWhite || paint === mixture.white) {
    return <Trans>Add a little more white to your mix</Trans>;
  }
  if (mixture.white || tintWhitePart(mixture) > 0) {
    return <Trans>Add a little more of this color to your tint</Trans>;
  }
  return <Trans>Add a little more of this paint</Trans>;
}

function AdjustmentAdvice({
  adjustment,
  mixture,
}: {
  adjustment: MixtureAdjustment;
  mixture: ColorMixture;
}) {
  if (!('isClose' in adjustment)) {
    return (
      <Typography.Text strong>
        {adjustment.kind === MixtureAdjustmentKind.WithinTargetTolerance ? (
          <Trans>Your mix is a good match. You can use it as is.</Trans>
        ) : (
          <Trans>No better match found. Check the swatch and lighting.</Trans>
        )}
      </Typography.Text>
    );
  }

  // Strength advice may name paint to add as well.
  const {colors, kind, isClose} = adjustment;
  const paint = colors && (
    <Flex vertical gap="small">
      <Typography.Text>
        <PaintInstruction mixture={mixture} colors={colors} />
      </Typography.Text>
      {colors.map(color => (
        <ColorDescription
          key={`${color.brand}-${color.id}`}
          colorType={mixture.type}
          color={color}
        />
      ))}
    </Flex>
  );
  const watercolor = mixture.type === ColorType.WatercolorPaint;
  const strength =
    kind === MixtureAdjustmentKind.AddPaint ? null : (
      <Typography.Text>
        {kind === MixtureAdjustmentKind.DecreaseStrength ? (
          watercolor ? (
            <Trans>Add a little more water</Trans>
          ) : (
            <Trans>Apply a slightly thinner layer</Trans>
          )
        ) : watercolor ? (
          <Trans>Use a little less water</Trans>
        ) : (
          <Trans>Apply a slightly thicker layer</Trans>
        )}
      </Typography.Text>
    );
  return (
    <>
      <Typography.Text strong>
        {isClose ? <Trans>Your mix is close</Trans> : <Trans>For a closer match</Trans>}
      </Typography.Text>
      {paint && strength ? (
        <ol className={styles['steps']}>
          <li>{paint}</li>
          <li>{strength}</li>
        </ol>
      ) : (
        (paint ?? strength)
      )}
      <Typography.Text type="secondary">
        <Trans>Paint a fresh swatch and take another photo</Trans>
      </Typography.Text>
    </>
  );
}

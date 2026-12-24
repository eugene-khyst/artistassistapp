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
  CheckOutlined,
  CloseCircleOutlined,
  DownOutlined,
  SortAscendingOutlined,
  UpOutlined,
} from '@ant-design/icons';
import {
  COLOR_MIXING,
  type ColorMixture,
  colorSetToBrandColorCounts,
  deltaEOKr2ToMatchScore,
  hexToRgb,
  isPastel,
  Layering,
  rgbToHex,
} from '@eugene-khyst/artistassistapp-color-mixer';
import {matchesTonalValue} from '@eugene-khyst/artistassistapp-image-processing/color/tonal-value';
import {Vector} from '@eugene-khyst/artistassistapp-image-processing/math/geometry';
import {Plural, Trans, useLingui} from '@lingui/react/macro';
import {
  App,
  Button,
  Checkbox,
  type CheckboxChangeEvent,
  Col,
  Dropdown,
  Flex,
  Form,
  Grid,
  Row,
  Slider,
  Space,
  Typography,
} from 'antd';
import type {AggregationColor} from 'antd/es/color-picker/color';
import type {SliderMarks} from 'antd/es/slider';
import type {MenuProps} from 'antd/lib';
import {clsx} from 'clsx';
import {type ReactNode, useCallback, useEffect, useState} from 'react';

import {AdCard} from '@/components/ad/AdCard';
import {ColorMatchesList} from '@/components/color/ColorMatchesList';
import {ColorPicker} from '@/components/color/ColorPicker';
import {ReflectanceChartDrawer} from '@/components/color/ReflectanceChartDrawer';
import {UnderlayerColorPicker} from '@/components/color/UnderlayerColorPicker';
import {ColorCascader} from '@/components/color-set/ColorCascader';
import {ColorSetName} from '@/components/color-set/ColorSetName';
import {LoadingIndicator} from '@/components/loading/LoadingIndicator';
import {TonalValueFilter} from '@/components/tonal-value/TonalValueFilter';
import {useDebounce} from '@/hooks/useDebounce';
import {useZoomableImageCanvas} from '@/hooks/useZoomableImageCanvas';
import {
  type ColorPickerSample,
  ImageColorPickerEventType,
  ImageColorPickerMode,
  MIN_COLOR_PICKER_DIAMETER,
  type PipettePointSetEvent,
} from '@/services/canvas/mode/image-color-picker-mode';
import {ColorPickerSort} from '@/services/settings/types';
import {useAppStore} from '@/stores/app-store';

import {EmptyColorSet} from './empty/EmptyColorSet';
import styles from './ImageColorPicker.module.css';

interface SortOption {
  sort: ColorPickerSort;
  label: ReactNode;
  title: string;
}

const SAMPLE_DIAMETER_SLIDER_MARKS: SliderMarks = Object.fromEntries(
  [1, 10, 20, 30, 40, 50].map((i: number) => [i, i])
);

const DEFAULT_COLOR_MATCH_THRESHOLD = 0.08;
const MIN_COLOR_MATCH_THRESHOLD = 0.02;
const MAX_COLOR_MATCH_THRESHOLD = 0.1;

function formatSimilarity(threshold: number): string {
  return `${deltaEOKr2ToMatchScore(threshold).toFixed(0)}%`;
}

const COLOR_MATCH_THRESHOLD_SLIDER_MARKS: SliderMarks = Object.fromEntries(
  [MIN_COLOR_MATCH_THRESHOLD, 0.04, 0.06, 0.08, MAX_COLOR_MATCH_THRESHOLD].map(
    (threshold: number) => [threshold, formatSimilarity(threshold)]
  )
);

export function ImageColorPicker() {
  const colorPickerSort = useAppStore(state => state.appSettings.colorPickerSort);
  const colorPickerLayeringEnabled = useAppStore(
    state => state.appSettings.colorPickerLayeringEnabled
  );
  const colorPickerSurfaceHex = useAppStore(state => state.appSettings.colorPickerSurfaceHex);
  const colorSet = useAppStore(state => state.colorSet);
  const selectedImageFile = useAppStore(state => state.selectedImageFile);
  const originalImage = useAppStore(state => state.originalImage);
  const colorMatchImage = useAppStore(state => state.colorMatchImage);
  const underlayerHex = useAppStore(state => state.underlayerHex);
  const motherColorId = useAppStore(state => state.motherColorId);
  const targetColorHex = useAppStore(state => state.targetColorHex);
  const colorPickerPipette = useAppStore(state => state.colorPickerPipette);
  const paletteColorMixtures = useAppStore(state => state.paletteColorMixtures);
  const selectedTonalValue = useAppStore(state => state.selectedTonalValue);

  const isColorMixerLoading = useAppStore(state => state.isColorMixerLoading);
  const isOriginalImageLoading = useAppStore(state => state.isOriginalImageLoading);
  const isSampleImageLoading = useAppStore(state => state.isSampleImageLoading);
  const isPosterizedImageLoading = useAppStore(state => state.isPosterizedImageLoading);
  const isBuildPaletteLoading = useAppStore(state => state.isBuildPaletteLoading);
  const isColorMatchImageLoading = useAppStore(state => state.isColorMatchImageLoading);
  const isColorMatchesLoading = useAppStore(state => state.isColorMatchesLoading);

  const setTargetColor = useAppStore(state => state.setTargetColor);
  const setUnderlayer = useAppStore(state => state.setUnderlayer);
  const setSurface = useAppStore(state => state.setSurface);
  const setLayeringEnabled = useAppStore(state => state.setLayeringEnabled);
  const setMotherColor = useAppStore(state => state.setMotherColor);
  const setColorMatchImage = useAppStore(state => state.setColorMatchImage);
  const posterizeImage = useAppStore(state => state.posterizeImage);
  const buildPalette = useAppStore(state => state.buildPalette);
  const selectPaletteColorMixtures = useAppStore(state => state.selectPaletteColorMixtures);
  const saveAppSettings = useAppStore(state => state.saveAppSettings);
  const abortPosterizeImage = useAppStore(state => state.abortPosterizeImage);
  const abortBuildPalette = useAppStore(state => state.abortBuildPalette);

  const screens = Grid.useBreakpoint();
  const {message, modal} = App.useApp();

  const {t} = useLingui();

  const imageColorPickerModeSupplier = useCallback((): ImageColorPickerMode => {
    const colorPickerMode = new ImageColorPickerMode();
    const listener = ({rgb, imageCenteredPoint, diameter}: PipettePointSetEvent) => {
      const {x, y} = imageCenteredPoint;
      void setTargetColor(rgbToHex(...rgb), {x, y, diameter});
      selectPaletteColorMixtures(
        colorPickerMode.getSamplesNearby(imageCenteredPoint).map(({key}) => key)
      );
      setColorMatchImage(null);
    };
    colorPickerMode.events.subscribe(ImageColorPickerEventType.PipettePointSet, listener);
    return colorPickerMode;
  }, [setTargetColor, selectPaletteColorMixtures, setColorMatchImage]);

  const {
    ref: canvasRef,
    zoomableImageCanvas,
    canvasMode: colorPickerMode,
  } = useZoomableImageCanvas(
    imageColorPickerModeSupplier,
    originalImage,
    selectedImageFile?.digest,
    undefined,
    {imageSmoothingEnabled: false}
  );

  const [sampleDiameter, setSampleDiameter] = useState<number>(
    () => useAppStore.getState().appSettings.colorPickerDiameter ?? 10
  );
  const [colorMatchThreshold, setColorMatchThreshold] = useState<number>(
    DEFAULT_COLOR_MATCH_THRESHOLD
  );
  const [isExpandedControls, setIsExpandedControls] = useState(false);
  const [reflectanceChartColorMixture, setReflectanceChartColorMixture] = useState<ColorMixture>();
  const [isOpenReflectanceChart, setIsOpenReflectanceChart] = useState<boolean>(false);

  const isLoading: boolean =
    isColorMixerLoading ||
    isOriginalImageLoading ||
    isSampleImageLoading ||
    isPosterizedImageLoading ||
    isBuildPaletteLoading ||
    isColorMatchImageLoading ||
    isColorMatchesLoading;

  const isHighlighting = !!colorMatchImage;

  const isCancelable: boolean = isPosterizedImageLoading || isBuildPaletteLoading;

  const sampleDiameterDebounced = useDebounce(sampleDiameter, 300);

  useEffect(() => {
    colorPickerMode?.setPipetteDiameter(sampleDiameterDebounced);
    if (sampleDiameterDebounced !== useAppStore.getState().appSettings.colorPickerDiameter) {
      void saveAppSettings({colorPickerDiameter: sampleDiameterDebounced});
    }
  }, [colorPickerMode, sampleDiameterDebounced, saveAppSettings]);

  const [prevPipette, setPrevPipette] = useState(colorPickerPipette);
  if (colorPickerPipette !== prevPipette) {
    setPrevPipette(colorPickerPipette);
    if (colorPickerPipette) {
      setSampleDiameter(colorPickerPipette.diameter);
    }
  }

  useEffect(() => {
    if (!colorPickerMode || !colorPickerPipette || !zoomableImageCanvas) {
      return;
    }
    const {x, y, diameter} = colorPickerPipette;
    colorPickerMode.setPipetteDiameter(diameter);
    colorPickerMode.setPipettePoint(
      zoomableImageCanvas.canvasPointerFromImageCenteredPoint(new Vector(x, y))
    );
    zoomableImageCanvas.zoomToFit();
  }, [colorPickerMode, colorPickerPipette, zoomableImageCanvas]);

  useEffect(() => {
    if (!colorSet) {
      return;
    }
    colorPickerMode?.setSamples(
      [...(paletteColorMixtures.get(colorSet.type)?.values() ?? [])].flatMap(
        ({key, samplingArea, layerRgb}): ColorPickerSample | ColorPickerSample[] =>
          samplingArea
            ? {
                key,
                imageCenteredPoint: new Vector(samplingArea.x, samplingArea.y),
                rgb: layerRgb,
                opacity: matchesTonalValue(layerRgb, selectedTonalValue) ? 1 : 0.3,
              }
            : []
      )
    );
  }, [colorPickerMode, paletteColorMixtures, colorSet, selectedTonalValue]);

  useEffect(() => {
    colorPickerMode?.setOverlayImage(colorMatchImage);
  }, [colorPickerMode, colorMatchImage]);

  const handleReflectanceChartClick = useCallback((colorMixture?: ColorMixture) => {
    setReflectanceChartColorMixture(colorMixture);
    setIsOpenReflectanceChart(true);
  }, []);

  const handleSampleDiameterChange = (colorPickerDiameter: number) => {
    setSampleDiameter(colorPickerDiameter);
  };

  const handleSortChange = (value: ColorPickerSort) => {
    void saveAppSettings({colorPickerSort: value});
  };

  const handleTargetColorChange = (color: AggregationColor) => {
    colorPickerMode?.setPipettePoint(null);
    void setTargetColor(color.toHexString(), null);
    setColorMatchImage(null);
  };

  const highlightMatchingAreas = (threshold: number) => {
    if (targetColorHex) {
      setColorMatchImage({color: hexToRgb(targetColorHex), threshold});
    }
  };

  const handleHighlightClick = () => {
    if (isHighlighting) {
      setColorMatchImage(null);
    } else {
      highlightMatchingAreas(colorMatchThreshold);
    }
  };

  const handleCancelLoading = () => {
    abortPosterizeImage();
    abortBuildPalette();
  };

  const handleAutoPaletteClick = async (maxColors: number) => {
    if (underlayerHex || motherColorId) {
      const confirmed: boolean = await modal.confirm({
        title: <Trans>Continue with Auto palette?</Trans>,
        content: (
          <Trans>
            An underlayer or unifying color is set. Auto palette will apply these settings to the
            whole photo, not just the area they were chosen for.
          </Trans>
        ),
        okText: <Trans>Continue</Trans>,
        cancelText: <Trans>Cancel</Trans>,
        focusable: {focusTriggerAfterClose: false},
      });
      if (!confirmed) {
        return;
      }
    }
    const paletteEntryCount = await buildPalette(maxColors);
    if (paletteEntryCount === 0) {
      void message.info(
        <Trans>No palette colors matched the current color set and settings</Trans>
      );
    }
  };

  if (!colorSet) {
    return <EmptyColorSet imageSupported />;
  }

  const pastel: boolean = isPastel(colorSet.type);
  const {mixing, layering} = COLOR_MIXING[colorSet.type];
  const hasSavedMixtures = !!paletteColorMixtures.get(colorSet.type)?.size;
  const sort =
    colorPickerSort === ColorPickerSort.ByNumberOfColors
      ? ColorPickerSort.ByNumberOfColors
      : ColorPickerSort.ByDeltaEOKr2;

  const diameterSlider = (
    <Form.Item
      label={<Trans>Sample size</Trans>}
      labelCol={{className: 'u-pb-0'}}
      tooltip={
        <Trans>Controls how large an area is averaged when you pick a color from the photo.</Trans>
      }
      className="u-mb-0"
    >
      <Slider
        value={sampleDiameter}
        onChange={handleSampleDiameterChange}
        min={MIN_COLOR_PICKER_DIAMETER}
        max={50}
        marks={SAMPLE_DIAMETER_SLIDER_MARKS}
        className="u-slider-compact"
      />
    </Form.Item>
  );

  const targetColorPicker = (
    <Form.Item
      label={<Trans>Target color</Trans>}
      labelCol={{className: 'u-pb-0'}}
      tooltip={
        <Trans>
          The color to be mixed from your color set. Select a color by clicking a point on the
          image, or use the color picker popup.
        </Trans>
      }
      className="u-mb-0"
    >
      <Space.Compact>
        <ColorPicker
          title={t`Target color`}
          value={targetColorHex}
          onChangeComplete={handleTargetColorChange}
          showText={false}
          disabledAlpha
        />
        <Button
          icon={isHighlighting && <CheckOutlined />}
          type={isHighlighting ? 'primary' : 'default'}
          title={t`Show areas on the photo that match this color.`}
          disabled={!originalImage || !targetColorHex}
          onClick={handleHighlightClick}
        >
          {isHighlighting ? <Trans>Done</Trans> : <Trans>Highlight</Trans>}
        </Button>
      </Space.Compact>
    </Form.Item>
  );

  const similaritySlider = (
    <Form.Item
      label={<Trans>Similarity</Trans>}
      labelCol={{className: 'u-pb-0'}}
      tooltip={
        <Trans>
          How closely an area must match the target color to be highlighted. Lower values highlight
          more areas.
        </Trans>
      }
      className="u-mb-0 u-w-100"
    >
      <Slider
        reverse
        included={false}
        value={colorMatchThreshold}
        onChange={setColorMatchThreshold}
        onChangeComplete={highlightMatchingAreas}
        min={MIN_COLOR_MATCH_THRESHOLD}
        max={MAX_COLOR_MATCH_THRESHOLD}
        step={0.01}
        marks={COLOR_MATCH_THRESHOLD_SLIDER_MARKS}
        tooltip={{formatter: threshold => formatSimilarity(threshold!)}}
        className="u-slider-compact"
      />
    </Form.Item>
  );

  const underlayerColorPicker = (
    <UnderlayerColorPicker
      underlayerHex={underlayerHex}
      setUnderlayerHex={setUnderlayer}
      surfaceHex={colorPickerSurfaceHex}
      setSurfaceHex={setSurface}
    />
  );

  const glazingCheckbox = (
    <Form.Item
      label={pastel ? <Trans>Blending</Trans> : <Trans>Glazing</Trans>}
      labelCol={{className: 'u-pb-0'}}
      tooltip={
        pastel ? (
          <Trans>
            Consider colors blended over the underlayer when they match the target better than
            unblended colors
          </Trans>
        ) : (
          <Trans>
            Consider transparent layers over the surface or underlayer when they match the target
            better than opaque mixtures
          </Trans>
        )
      }
      className="u-mb-0"
    >
      <Checkbox
        checked={colorPickerLayeringEnabled}
        onChange={(e: CheckboxChangeEvent) => {
          void setLayeringEnabled(e.target.checked);
        }}
      />
    </Form.Item>
  );

  const motherColorCascader = (
    <Form.Item
      label={<Trans>Unifying color</Trans>}
      labelCol={{className: 'u-pb-0'}}
      tooltip={
        <Trans>
          A color mixed into every suggested mixture to help the palette feel more harmonious. Also
          known as a mother color.
        </Trans>
      }
      className="u-mb-0"
    >
      <Space.Compact block>
        <ColorCascader
          value={motherColorId ?? undefined}
          onChange={color => {
            void setMotherColor(color);
          }}
          className={styles['cascaderGrow']}
        />
        <Button
          icon={<CloseCircleOutlined />}
          title={t`Clear unifying color`}
          disabled={motherColorId === null}
          onClick={() => {
            void setMotherColor(null);
          }}
        />
      </Space.Compact>
    </Form.Item>
  );

  const availableMaxColors = [24, 36, 48].filter(
    mc => !selectedImageFile?.maxColors || mc < selectedImageFile.maxColors
  );

  const posterizeItems: MenuProps['items'] =
    availableMaxColors.length > 0
      ? [
          {
            type: 'group',
            label: <Trans>Reduce color palette to</Trans>,
            children: availableMaxColors.map(colorCount => ({
              key: String(colorCount),
              label: <Plural value={colorCount} one="# color" other="# colors" />,
              onClick: () => {
                void posterizeImage(colorCount);
              },
            })),
          },
        ]
      : [];

  const reduceColorsDropdown = (
    <Dropdown menu={{items: posterizeItems}} trigger={['click']}>
      <Button
        icon={<DownOutlined />}
        iconPlacement="end"
        title={t`Reduce the number of colors in the photo.`}
      >
        <Trans>Reduce colors</Trans>
      </Button>
    </Dropdown>
  );

  const autoPaletteButton = (
    <Dropdown
      trigger={['click']}
      menu={{
        items: [
          {
            type: 'group',
            label: <Trans>Create a palette with up to</Trans>,
            children: [12, 24, 36, 48].map(colorCount => ({
              key: String(colorCount),
              label: <Plural value={colorCount} one="# color" other="# colors" />,
              onClick: () => {
                void handleAutoPaletteClick(colorCount);
              },
            })),
          },
        ],
      }}
    >
      <Button
        icon={<DownOutlined />}
        iconPlacement="end"
        title={t`Automatically find the best color mixtures for this photo.`}
      >
        <Trans>Auto palette</Trans>
      </Button>
    </Dropdown>
  );

  const sortItems: MenuProps['items'] = (
    [
      {
        sort: ColorPickerSort.ByDeltaEOKr2,
        label: <Trans>By match</Trans>,
        title: t`Sort by match, from highest to lowest.`,
      },
      {
        sort: ColorPickerSort.ByNumberOfColors,
        label: <Trans>By color count</Trans>,
        title: t`Sort by the number of colors in the mixture, from fewest to most.`,
      },
    ] satisfies SortOption[]
  ).map(({sort, label, title}) => ({
    key: String(sort),
    label,
    title,
    onClick: () => {
      handleSortChange(sort);
    },
  }));

  return (
    <>
      <LoadingIndicator loading={isLoading} onCancel={isCancelable && handleCancelLoading}>
        <Row>
          <Col xs={24} sm={12} lg={16}>
            <canvas ref={canvasRef} className={styles['previewCanvas']} />
          </Col>
          <Col xs={24} sm={12} lg={8} className={styles['sidePanel']}>
            <Space orientation="vertical" className={styles['controls']}>
              <Space orientation="vertical" className="u-w-100">
                {screens.md ? (
                  <>
                    {diameterSlider}
                    {targetColorPicker}
                    {isHighlighting && similaritySlider}
                    <Space size="middle">
                      {underlayerColorPicker}
                      {layering !== Layering.None && glazingCheckbox}
                    </Space>
                    {mixing && motherColorCascader}
                    <Space>
                      {originalImage && availableMaxColors.length > 0 && reduceColorsDropdown}
                      {originalImage && autoPaletteButton}
                    </Space>
                  </>
                ) : (
                  <div>
                    <Flex wrap gap="small" align="center" justify="space-between">
                      {targetColorPicker}
                      <Button
                        icon={isExpandedControls ? <UpOutlined /> : <DownOutlined />}
                        iconPlacement="end"
                        onClick={() => {
                          setIsExpandedControls(v => !v);
                        }}
                      >
                        {isExpandedControls ? <Trans>Less</Trans> : <Trans>More</Trans>}
                      </Button>
                      {isHighlighting && similaritySlider}
                    </Flex>
                    <div
                      className={clsx(
                        styles['expandable'],
                        isExpandedControls && styles['expanded']
                      )}
                      inert={!isExpandedControls}
                    >
                      <div>
                        <Space
                          orientation="vertical"
                          className={clsx('u-w-100', styles['expandableContent'])}
                        >
                          {diameterSlider}
                          <Space size="middle">
                            {underlayerColorPicker}
                            {layering !== Layering.None && glazingCheckbox}
                          </Space>
                          {mixing && motherColorCascader}
                          <Space>
                            {originalImage && availableMaxColors.length > 0 && reduceColorsDropdown}
                            {originalImage && autoPaletteButton}
                          </Space>
                        </Space>
                      </div>
                    </div>
                  </div>
                )}
              </Space>

              {(mixing || hasSavedMixtures) && (
                <Space>
                  {mixing && (
                    <Form.Item className="u-mb-0">
                      <Dropdown
                        trigger={['click']}
                        menu={{
                          items: sortItems,
                          selectedKeys: [String(sort)],
                        }}
                      >
                        <Button icon={<SortAscendingOutlined />}>
                          <Trans>Sort</Trans>
                        </Button>
                      </Dropdown>
                    </Form.Item>
                  )}

                  {hasSavedMixtures && (
                    <Form.Item className="u-mb-0">
                      <TonalValueFilter />
                    </Form.Item>
                  )}
                </Space>
              )}

              <Form.Item
                layout="horizontal"
                label={<Trans>Color set</Trans>}
                labelCol={{
                  className: clsx('u-pb-0', styles['colorSetLabel']),
                }}
                className="u-mb-0"
              >
                <Typography.Text ellipsis={{tooltip: true}} className="u-w-100">
                  {colorSet.name || (
                    <ColorSetName brandColorCounts={colorSetToBrandColorCounts(colorSet)} />
                  )}
                </Typography.Text>
              </Form.Item>

              <ColorMatchesList sort={sort} onReflectanceChartClick={handleReflectanceChartClick} />

              <AdCard vertical />
            </Space>
          </Col>
        </Row>
      </LoadingIndicator>
      <ReflectanceChartDrawer
        defaultChartMode="similarity"
        colorMixture={reflectanceChartColorMixture}
        targetColorHex={targetColorHex}
        open={isOpenReflectanceChart}
        onClose={() => {
          setIsOpenReflectanceChart(false);
        }}
      />
    </>
  );
}

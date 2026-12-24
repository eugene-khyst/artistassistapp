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
  DeleteOutlined,
  DownloadOutlined,
  DownOutlined,
  MinusOutlined,
  SaveOutlined,
} from '@ant-design/icons';
import {
  byDate,
  byNumber,
  type ColorDefinition,
  ColorType,
  compare,
  type CustomColorBrandDefinition,
  type CustomColorBrandSource,
  hexToRgb,
  isMixable,
  NEW_CUSTOM_COLOR_BRAND,
  normalizeHex,
  rgbToHex,
  WHITE_HEX,
} from '@eugene-khyst/artistassistapp-color-mixer';
import {
  getAverageColorInBox,
  getAverageColorInCircle,
} from '@eugene-khyst/artistassistapp-image-processing/color/average-color';
import {isUsableWhiteReference} from '@eugene-khyst/artistassistapp-image-processing/color/swatch-regions';
import {noop} from '@eugene-khyst/artistassistapp-image-processing/utils/function';
import {Trans, useLingui} from '@lingui/react/macro';
import {useQueryClient} from '@tanstack/react-query';
import {
  App,
  Button,
  Col,
  Divider,
  Dropdown,
  Form,
  type FormInstance,
  type FormProps,
  Input,
  InputNumber,
  Popconfirm,
  Row,
  Slider,
  Space,
  Typography,
} from 'antd';
import type {AggregationColor} from 'antd/es/color-picker/color';
import type {SliderMarks} from 'antd/es/slider';
import {memo, useCallback, useEffect, useMemo, useRef, useState} from 'react';

import {ColorSquare} from '@/components/color/chip/ColorSquare';
import {ColorPicker} from '@/components/color/ColorPicker';
import {OpacitySelect} from '@/components/color/OpacitySelect';
import {UndertoneEditor} from '@/components/color/UndertoneEditor';
import {WhitePointPicker} from '@/components/color/WhitePointPicker';
import {ColorTypeSelect} from '@/components/color-set/ColorTypeSelect';
import {CustomColorBrandSelect} from '@/components/color-set/CustomColorBrandSelect';
import {FileSelect} from '@/components/file/FileSelect';
import {LoadingIndicator} from '@/components/loading/LoadingIndicator';
import {pickerRow} from '@/components/utils';
import {useColorChart} from '@/hooks/useColorChart';
import {useZoomableImageCanvas} from '@/hooks/useZoomableImageCanvas';
import {
  ImageColorPickerEventType,
  ImageColorPickerMode,
  MIN_COLOR_PICKER_DIAMETER,
  type PipettePointSetEvent,
} from '@/services/canvas/mode/image-color-picker-mode';
import {toCustomColorBrandSource} from '@/services/cloud/cloud-state';
import {FileExtension} from '@/services/cloud/types';
import {sortBrandUndertonesByLightness} from '@/services/color/custom-color';
import {useAppStore} from '@/stores/app-store';
import {maxOf} from '@/utils/array';

import styles from './CustomColorBrandCreator.module.css';

const DEFAULT_SAMPLE_DIAMETER = 10;
const MAX_SAMPLE_DIAMETER = 50;
const SAMPLE_DIAMETER_SLIDER_MARKS: SliderMarks = Object.fromEntries(
  [1, 10, 20, 30, 40, 50].map((i: number) => [i, i])
);

const formInitialValues: CustomColorBrandSource = {
  id: NEW_CUSTOM_COLOR_BRAND,
  type: undefined,
  name: undefined,
  colors: [],
};

function applyColor(
  form: FormInstance<CustomColorBrandSource>,
  target: EditTarget | null,
  setTarget: (value: EditTarget | null) => void,
  scrollToColor: (index: number) => void,
  pickedHex: string
): void {
  const hex = normalizeHex(pickedHex);
  const colors = form.getFieldValue('colors') as Partial<ColorDefinition>[];
  if (target && target.index < colors.length) {
    const {index, mode} = target;
    const undertonesPath: ['colors', number, 'undertones'] = ['colors', index, 'undertones'];
    if (mode === 'undertones') {
      form.setFieldValue(undertonesPath, [...(colors[index]?.undertones ?? []), hex]);
      void form.validateFields([undertonesPath]);
      scrollToColor(index);
      return;
    }
    form.setFieldValue(['colors', index, 'hex'], hex);
    void form.validateFields([undertonesPath]);
    const next = index + 1;
    setTarget(next < colors.length ? {index: next, mode} : null);
    scrollToColor(Math.min(next, colors.length - 1));
  } else {
    form.setFieldValue('colors', [
      ...colors,
      {
        id: colors.map(({id}) => id ?? 0).reduce((prev, curr) => Math.max(prev, curr), 0) + 1,
        hex,
      },
    ]);
    scrollToColor(colors.length);
  }
  void form.validateFields(['colors']);
}

interface ColorDropdownProps {
  id?: string;
  value?: string;
  isEditTarget: boolean;
  onEditFromHere: () => void;
}

function ColorDropdown({id, value, isEditTarget, onEditFromHere}: Readonly<ColorDropdownProps>) {
  return (
    <Dropdown
      trigger={['click']}
      menu={{
        items: [
          {
            key: 'edit-from-here',
            label: <Trans>Edit from here on</Trans>,
            onClick: onEditFromHere,
          },
        ],
      }}
    >
      <Button
        id={id}
        icon={<DownOutlined />}
        iconPlacement="end"
        className={isEditTarget ? styles['editTarget'] : undefined}
      >
        <ColorSquare hex={value ?? WHITE_HEX} size="small" />
      </Button>
    </Dropdown>
  );
}

function SwatchHint({washes}: {washes: boolean}) {
  return (
    <Typography.Paragraph className={styles['hint']}>
      {washes ? (
        <Trans>
          Use the full-strength color as your main swatch. Even one wash can help the app predict
          mixes more accurately. For better results, add washes made with different amounts of water
          on white paper.
        </Trans>
      ) : (
        <Trans>
          Use the full-strength color as your main swatch. Even one tint can help the app predict
          mixes more accurately. For better results, add tints made with different amounts of white
          paint.
        </Trans>
      )}
    </Typography.Paragraph>
  );
}

interface ColorListItemProps {
  paintType?: ColorType;
  hasChart: boolean;
  name: number;
  editMode?: EditTarget['mode'];
  onEdit: (target: EditTarget | null) => void;
  onRemove: (index: number) => void;
}

interface EditTarget {
  index: number;
  mode: 'colors' | 'undertones';
}

interface EditState {
  reloadRevision: number;
  target: EditTarget | null;
}

const ColorListItem = memo(function ColorListItem({
  name,
  paintType,
  hasChart,
  editMode,
  onEdit,
  onRemove,
}: ColorListItemProps) {
  const {t} = useLingui();
  const editingColor = editMode === 'colors';
  const status = editingColor ? 'warning' : undefined;

  return (
    <div className={styles['colorRow']}>
      <Form.Item name={[name, 'hex']} rules={[{required: true, message: t`Choose a color`}]}>
        <ColorDropdown
          isEditTarget={editingColor}
          onEditFromHere={() => {
            onEdit({index: name, mode: 'colors'});
          }}
        />
      </Form.Item>
      <Form.Item name={[name, 'id']} rules={[{required: true, message: t`Enter an ID`}]}>
        <InputNumber placeholder="ID" status={status} className="u-w-100" />
      </Form.Item>
      <Form.Item name={[name, 'name']} rules={[{required: true, message: t`Enter a name`}]}>
        <Input placeholder={t`Name`} status={status} />
      </Form.Item>
      <Form.Item name={[name, 'opacity']}>
        <OpacitySelect popupMatchSelectWidth={false} status={status} />
      </Form.Item>
      <Button
        shape="circle"
        icon={<MinusOutlined />}
        onClick={() => {
          onRemove(name);
        }}
      />
      <UndertoneEditor
        index={name}
        paintType={paintType}
        hasChart={hasChart}
        sampling={editMode === 'undertones'}
        onToggleSampling={() => {
          onEdit(editMode === 'undertones' ? null : {index: name, mode: 'undertones'});
        }}
      />
      {editingColor && (
        <Button
          type="primary"
          size="small"
          onClick={() => {
            onEdit(null);
          }}
          className={styles['finishEditing']}
        >
          <Trans>Finish editing</Trans>
        </Button>
      )}
    </div>
  );
});

export function CustomColorBrandCreator() {
  const customColorBrands = useAppStore(state => state.customColorBrands);
  const customColorBrandsReloadRevision = useAppStore(
    state => state.customColorBrandsReloadRevision
  );
  const isCustomColorBrandsLoading = useAppStore(state => state.isCustomColorBrandsLoading);

  const saveCustomColorBrand = useAppStore(state => state.saveCustomColorBrand);
  const importCustomColorBrandFromJson = useAppStore(state => state.importCustomColorBrandFromJson);
  const exportCustomColorBrandToJson = useAppStore(state => state.exportCustomColorBrandToJson);
  const deleteCustomColorBrand = useAppStore(state => state.deleteCustomColorBrand);

  const {message} = App.useApp();

  const {t} = useLingui();

  const queryClient = useQueryClient();

  const [form] = Form.useForm<CustomColorBrandSource>();

  const type = Form.useWatch<ColorType | undefined>('type', form);
  const paintType = type && isMixable(type) ? type : undefined;
  const selectedCustomColorBrandId = Form.useWatch<number | undefined>('id', form);

  const [imageFile, setImageFile] = useState<File | null>();
  const [sampleDiameter, setSampleDiameter] = useState<number>(DEFAULT_SAMPLE_DIAMETER);
  const [pickingWhite, setPickingWhite] = useState(false);
  const [currentColor, setCurrentColor] = useState<string>(WHITE_HEX);
  const [pickedColor, setPickedColor] = useState<string | null>(null);
  const [editState, setEditState] = useState<EditState>(() => ({
    reloadRevision: customColorBrandsReloadRevision,
    target: null,
  }));
  const {
    imageBitmap,
    whitePoint,
    setWhitePoint,
    isLoading: isImageLoading,
  } = useColorChart(imageFile);
  const editTarget =
    editState.reloadRevision === customColorBrandsReloadRevision &&
    (!!imageBitmap || editState.target?.mode !== 'undertones')
      ? editState.target
      : null;
  const setEditTarget = useCallback(
    (target: EditTarget | null) => {
      setPickingWhite(false);
      setEditState({reloadRevision: customColorBrandsReloadRevision, target});
    },
    [customColorBrandsReloadRevision]
  );

  const removeColorRef = useRef<(index: number) => void>(noop);

  const scrollToColor = useCallback(
    (index: number) => {
      requestAnimationFrame(() => {
        form.scrollToField(['colors', index, 'hex'], {behavior: 'smooth', block: 'nearest'});
      });
    },
    [form]
  );

  const imageColorPickerModeSupplier = useCallback((): ImageColorPickerMode => {
    const colorPickerMode = new ImageColorPickerMode();
    colorPickerMode.setPipetteDiameter(DEFAULT_SAMPLE_DIAMETER);
    return colorPickerMode;
  }, []);

  const {ref: canvasRef, canvasMode: colorPickerMode} = useZoomableImageCanvas(
    imageColorPickerModeSupplier,
    imageBitmap,
    imageFile,
    undefined,
    {imageSmoothingEnabled: false}
  );

  useEffect(() => {
    colorPickerMode?.setSamples(
      whitePoint?.imageCenteredPoint
        ? [{key: 'white', imageCenteredPoint: whitePoint.imageCenteredPoint, rgb: whitePoint.rgb}]
        : []
    );
  }, [colorPickerMode, whitePoint]);

  useEffect(() => {
    if (!colorPickerMode) {
      return;
    }
    const listener = ({rgb, sample, imageCenteredPoint}: PipettePointSetEvent) => {
      if (!sample) {
        return;
      }
      if (pickingWhite) {
        colorPickerMode.setPipettePoint(null);
        const reference = getAverageColorInBox(sample);
        if (!reference || !isUsableWhiteReference(reference)) {
          void message.warning(t`Choose a different white area, away from shadows and glare`);
          return;
        }
        setWhitePoint({imageCenteredPoint, rgb: reference});
        setPickingWhite(false);
        return;
      }
      const color = whitePoint
        ? getAverageColorInCircle(sample, {whiteReference: whitePoint.rgb})!
        : rgb;
      const hex = rgbToHex(...color);
      setCurrentColor(hex);
      applyColor(form, editTarget, setEditTarget, scrollToColor, hex);
    };
    colorPickerMode.events.subscribe(ImageColorPickerEventType.PipettePointSet, listener);
    return () => {
      colorPickerMode.events.unsubscribe(ImageColorPickerEventType.PipettePointSet, listener);
    };
  }, [
    form,
    colorPickerMode,
    editTarget,
    setEditTarget,
    scrollToColor,
    pickingWhite,
    whitePoint,
    setWhitePoint,
    message,
    t,
  ]);

  const latestCustomColorBrand: CustomColorBrandDefinition | undefined = useMemo(
    () =>
      maxOf(
        customColorBrands,
        compare(
          byDate(({date}) => date),
          byNumber(({id}) => id)
        )
      ),
    [customColorBrands]
  );

  const formRevisionRef = useRef(0);
  const replaceForm = useCallback(
    (brand?: CustomColorBrandDefinition) => {
      formRevisionRef.current++;
      form.resetFields();
      if (brand) {
        form.setFieldsValue(toCustomColorBrandSource(brand));
      }
    },
    [form]
  );

  // External reloads may replace the form, while in-form saves must preserve current edits.
  const prefilledReloadRevisionRef = useRef(0);
  useEffect(() => {
    if (prefilledReloadRevisionRef.current === customColorBrandsReloadRevision) {
      return;
    }
    prefilledReloadRevisionRef.current = customColorBrandsReloadRevision;
    replaceForm(latestCustomColorBrand);
  }, [replaceForm, latestCustomColorBrand, customColorBrandsReloadRevision]);

  const switchBrand = (brand?: CustomColorBrandDefinition) => {
    replaceForm(brand);
    setEditTarget(null);
  };

  const isLoading: boolean = isImageLoading || isCustomColorBrandsLoading;

  const invalidateQueries = () => {
    ['brands', 'colors', 'standardColorSets'].forEach(
      key => void queryClient.invalidateQueries({queryKey: [key]})
    );
  };

  const handleImageFileChange = ([file]: File[]) => {
    setPickingWhite(false);
    setEditState(current =>
      current.target?.mode === 'undertones' ? {...current, target: null} : current
    );
    setImageFile(file ?? null);
  };

  const handleJsonFileChange = async ([file]: File[]) => {
    if (!file) {
      return;
    }
    const brand: CustomColorBrandDefinition | undefined =
      await importCustomColorBrandFromJson(file);
    if (!brand) {
      void message.error(t`Invalid custom color brand file`);
      return;
    }
    invalidateQueries();
    switchBrand(brand);
  };

  const handleSampleDiameterChange = (pipetDiameter: number) => {
    colorPickerMode?.setPipetteDiameter(pipetDiameter);
    setSampleDiameter(pipetDiameter);
  };

  const handleWhitePointChange = (hex: string) => {
    const rgb = hexToRgb(hex);
    if (!isUsableWhiteReference(rgb)) {
      void message.warning(t`Choose a lighter color for the white point`);
      return;
    }
    setPickingWhite(false);
    setWhitePoint({rgb});
  };

  const handleCurrentColorChange = (hex: string) => {
    colorPickerMode?.setPipettePoint(null);
    setPickingWhite(false);
    setCurrentColor(hex);
    applyColor(form, editTarget, setEditTarget, scrollToColor, hex);
  };

  const handleColorPickerOpenChange = (open: boolean) => {
    if (!open && pickedColor) {
      setPickedColor(null);
      handleCurrentColorChange(pickedColor);
    }
  };

  const handleFormValuesChange = (changedValues: Partial<CustomColorBrandSource>) => {
    if (changedValues.type !== undefined) {
      setEditTarget(null);
    }
    if (changedValues.id !== undefined) {
      switchBrand(
        customColorBrands.find(({id}: CustomColorBrandDefinition) => id === changedValues.id)
      );
    }
  };

  const handleCreateNewClick = () => {
    switchBrand();
  };

  const handleSubmit = async (brand: CustomColorBrandSource) => {
    const submittedFormRevision = formRevisionRef.current;
    const saved = await saveCustomColorBrand(sortBrandUndertonesByLightness(brand));
    invalidateQueries();
    if (formRevisionRef.current === submittedFormRevision) {
      form.setFieldValue('id', saved.id);
      setEditTarget(null);
    }
  };

  const handleSubmitFailed: NonNullable<FormProps<CustomColorBrandSource>['onFinishFailed']> = ({
    errorFields,
  }) => {
    const first = errorFields[0];
    if (first) {
      form.scrollToField(first.name, {behavior: 'smooth', block: 'nearest'});
      void message.error(first.errors[0]);
    }
  };

  const handleDeleteButtonClick = async () => {
    const id = form.getFieldValue('id') as number | undefined;
    if (id) {
      await deleteCustomColorBrand(id);
      invalidateQueries();
      switchBrand();
    }
  };

  const handleExportClick = async () => {
    let brand: CustomColorBrandSource;
    try {
      brand = await form.validateFields();
    } catch (error) {
      handleSubmitFailed(error as Parameters<typeof handleSubmitFailed>[0]);
      return;
    }
    exportCustomColorBrandToJson(sortBrandUndertonesByLightness(brand));
  };

  const handleRemoveColor = useCallback(
    (index: number) => {
      removeColorRef.current(index);
      setEditTarget(null);
    },
    [setEditTarget]
  );

  return (
    <LoadingIndicator loading={isLoading}>
      <Row>
        <Col xs={24} sm={10} md={12} lg={8}>
          <canvas ref={canvasRef} className={styles['previewCanvas']} />
        </Col>
        <Col xs={24} sm={14} md={12} lg={16} className={styles['sidePanel']}>
          <Form
            name="customColorBrand"
            form={form}
            initialValues={formInitialValues}
            onValuesChange={handleFormValuesChange}
            onFinish={values => void handleSubmit(values)}
            onFinishFailed={handleSubmitFailed}
            layout="vertical"
            requiredMark={false}
            autoComplete="off"
          >
            <Row gutter={[32, 32]} className={styles['formGrid']}>
              <Col xs={24} lg={12}>
                <Space orientation="vertical" className="u-flex">
                  <Typography.Text strong>
                    <Trans>Select an image that contains a color chart</Trans>
                  </Typography.Text>

                  <Space wrap>
                    <FileSelect onChange={handleImageFileChange} showUseCopiedImage>
                      <Trans>Select image</Trans>
                    </FileSelect>
                    <FileSelect
                      type="default"
                      accept={{'application/json': [FileExtension.CustomColorBrand, '.json']}}
                      onChange={handleJsonFileChange}
                    >
                      <Trans>Import from file</Trans>
                    </FileSelect>
                  </Space>

                  {imageBitmap && (
                    <>
                      <Form.Item
                        {...pickerRow}
                        label={<Trans>White point</Trans>}
                        tooltip={
                          <Trans>White balance applies to new samples from this photo</Trans>
                        }
                      >
                        <WhitePointPicker
                          value={whitePoint ? rgbToHex(...whitePoint.rgb) : WHITE_HEX}
                          picking={pickingWhite}
                          onPickingChange={setPickingWhite}
                          onChange={handleWhitePointChange}
                        />
                      </Form.Item>
                      {pickingWhite && (
                        <div role="status">
                          <Trans>
                            Choose a blank area of white paper in the photo, away from shadows and
                            glare
                          </Trans>
                        </div>
                      )}
                    </>
                  )}

                  <Form.Item
                    {...pickerRow}
                    label={<Trans>Diameter</Trans>}
                    tooltip={
                      <Trans>
                        The diameter of the circular area around the cursor, used to calculate the
                        average color of the pixels within the area.
                      </Trans>
                    }
                  >
                    <Slider
                      value={sampleDiameter}
                      onChange={handleSampleDiameterChange}
                      min={MIN_COLOR_PICKER_DIAMETER}
                      max={MAX_SAMPLE_DIAMETER}
                      marks={SAMPLE_DIAMETER_SLIDER_MARKS}
                      className="u-slider-compact"
                    />
                  </Form.Item>

                  <Form.Item
                    {...pickerRow}
                    label={
                      editTarget?.mode === 'undertones' ? (
                        paintType === ColorType.WatercolorPaint ? (
                          <Trans>Wash</Trans>
                        ) : (
                          <Trans>Tint</Trans>
                        )
                      ) : (
                        <Trans>Color</Trans>
                      )
                    }
                  >
                    <ColorPicker
                      value={pickedColor ?? currentColor}
                      onChangeComplete={(color: AggregationColor) => {
                        setPickedColor(color.toHexString());
                      }}
                      onOpenChange={handleColorPickerOpenChange}
                      showText
                      disabledAlpha
                    />
                  </Form.Item>

                  <Divider className="u-divider-compact" />

                  <Form.Item
                    name="id"
                    className="u-mb-0"
                    label={<Trans>Color brand</Trans>}
                    rules={[{required: true, message: t`Select a color brand`}]}
                  >
                    <CustomColorBrandSelect
                      customColorBrands={customColorBrands}
                      onCreateNewClick={handleCreateNewClick}
                    />
                  </Form.Item>

                  <Form.Item
                    name="type"
                    className="u-mb-0"
                    label={<Trans>Art medium</Trans>}
                    rules={[{required: true, message: t`Select an art medium`}]}
                  >
                    <ColorTypeSelect />
                  </Form.Item>

                  <Form.Item
                    name="name"
                    className="u-mb-0"
                    label={<Trans>Name</Trans>}
                    rules={[{required: true, message: t`Enter a name`}]}
                  >
                    <Input placeholder={t`Name a brand`} />
                  </Form.Item>

                  <Space wrap>
                    <Button icon={<SaveOutlined />} type="primary" htmlType="submit">
                      <Trans>Save</Trans>
                    </Button>

                    {!!selectedCustomColorBrandId && (
                      <>
                        <Popconfirm
                          title={<Trans>Delete the custom brand</Trans>}
                          description={
                            <Trans>Are you sure you want to delete this custom brand?</Trans>
                          }
                          onConfirm={() => {
                            void handleDeleteButtonClick();
                          }}
                          okText={<Trans>Delete</Trans>}
                          cancelText={<Trans>Keep</Trans>}
                        >
                          <Button
                            icon={<DeleteOutlined />}
                            title={t`Delete the custom brand`}
                            onClick={e => {
                              e.stopPropagation();
                            }}
                          >
                            <Trans>Delete</Trans>
                          </Button>
                        </Popconfirm>
                        <Button
                          icon={<DownloadOutlined />}
                          onClick={() => void handleExportClick()}
                        >
                          <Trans>Export to file</Trans>
                        </Button>
                      </>
                    )}
                  </Space>
                </Space>
              </Col>
              <Col xs={24} lg={12} className={styles['colorList']}>
                <Form.List
                  name="colors"
                  rules={[
                    {
                      validator: async (_, colors?: ColorDefinition[]) => {
                        if (!colors || colors.length < 1) {
                          return Promise.reject(new Error(t`At least one color is required`));
                        }
                      },
                    },
                  ]}
                >
                  {(fields, {remove}, {errors}) => {
                    // Assigned during render because `remove` is only available in this render prop,
                    // but consumed in `handleRemoveColor` (a stable useCallback for memo).
                    // Safe: the ref is only read in click handlers, which fire after commit.
                    removeColorRef.current = remove;
                    return (
                      <>
                        {!!paintType && (
                          <SwatchHint washes={paintType === ColorType.WatercolorPaint} />
                        )}
                        {fields.map(field => (
                          <ColorListItem
                            key={field.key}
                            name={field.name}
                            paintType={paintType}
                            hasChart={!!imageBitmap}
                            editMode={
                              field.name === editTarget?.index ? editTarget.mode : undefined
                            }
                            onEdit={setEditTarget}
                            onRemove={handleRemoveColor}
                          />
                        ))}
                        {errors.length > 0 && (
                          <Form.Item>
                            <Form.ErrorList errors={errors} />
                          </Form.Item>
                        )}
                      </>
                    );
                  }}
                </Form.List>
              </Col>
            </Row>
          </Form>
        </Col>
      </Row>
    </LoadingIndicator>
  );
}

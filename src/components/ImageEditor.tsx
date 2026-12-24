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

import {CloseOutlined, RedoOutlined, UndoOutlined} from '@ant-design/icons';
import {Trans, useLingui} from '@lingui/react/macro';
import {
  Button,
  Col,
  Collapse,
  type CollapseProps,
  Flex,
  Popconfirm,
  Row,
  Space,
  Typography,
} from 'antd';
import {saveAs} from 'file-saver';
import {type ReactNode, useCallback, useEffect, useMemo, useState} from 'react';

import {FileSelect} from '@/components/file/FileSelect';
import {ImageSaveButton} from '@/components/image/ImageSaveButton';
import {ImageViewSelector} from '@/components/image/ImageViewSelector';
import {AdjustColorsEditorControls} from '@/components/image-editor/AdjustColorsEditorControls';
import {ColorizeEditorControls} from '@/components/image-editor/ColorizeEditorControls';
import {CorrectPerspectiveEditorControls} from '@/components/image-editor/CorrectPerspectiveEditorControls';
import {CropEditorControls} from '@/components/image-editor/CropEditorControls';
import {ExpandEditorControls} from '@/components/image-editor/ExpandEditorControls';
import {RemoveBackgroundEditorControls} from '@/components/image-editor/RemoveBackgroundEditorControls';
import {RemoveObjectsEditorControls} from '@/components/image-editor/RemoveObjectsEditorControls';
import {RestoreEditorControls} from '@/components/image-editor/RestoreEditorControls';
import {RotateEditorControls} from '@/components/image-editor/RotateEditorControls';
import {SharpenEditorControls} from '@/components/image-editor/SharpenEditorControls';
import {UpscaleEditorControls} from '@/components/image-editor/UpscaleEditorControls';
import {LoadingIndicator} from '@/components/loading/LoadingIndicator';
import {EDIT_IMAGE_LABELS} from '@/components/messages';
import {useConfirmDiscardImageEdits} from '@/hooks/useConfirmDiscardImageEdits';
import {useZoomableImageCanvas} from '@/hooks/useZoomableImageCanvas';
import {ImageEditorKey, isImageEditorKey} from '@/image-editor';
import {CanvasPolygonDrawingMode} from '@/services/canvas/mode/canvas-polygon-drawing-mode';
import {ImageColorPickerMode} from '@/services/canvas/mode/image-color-picker-mode';
import {ImageCroppingMode} from '@/services/canvas/mode/image-cropping-mode';
import {ImageEditorMode, ImageEditorModeType} from '@/services/canvas/mode/image-editor-mode';
import {ImageExpandingMode} from '@/services/canvas/mode/image-expanding-mode';
import {blobToImageFile} from '@/services/image/image-file';
import {useAppStore} from '@/stores/app-store';

import styles from './ImageEditor.module.css';

const IMAGE_EDITOR_MODE_TYPES: Record<ImageEditorKey, ImageEditorModeType> = {
  [ImageEditorKey.Rotate]: ImageEditorModeType.Noop,
  [ImageEditorKey.CorrectPerspective]: ImageEditorModeType.Quadrilateral,
  [ImageEditorKey.Crop]: ImageEditorModeType.Crop,
  [ImageEditorKey.Expand]: ImageEditorModeType.Expand,
  [ImageEditorKey.AdjustColors]: ImageEditorModeType.ColorPicker,
  [ImageEditorKey.RemoveBackground]: ImageEditorModeType.RemoveBackground,
  [ImageEditorKey.RemoveObjects]: ImageEditorModeType.Polygon,
  [ImageEditorKey.Upscale]: ImageEditorModeType.Noop,
  [ImageEditorKey.Restore]: ImageEditorModeType.Noop,
  [ImageEditorKey.Sharpen]: ImageEditorModeType.Noop,
  [ImageEditorKey.Colorize]: ImageEditorModeType.Noop,
};

function imageEditorModeSupplier() {
  return new ImageEditorMode({
    [ImageEditorModeType.Quadrilateral]: new CanvasPolygonDrawingMode({
      lineWidth: 3,
      maxVertexCount: 4,
      shouldSortVertices: true,
      shouldConnectVertices: vertices => vertices.length === 4,
    }),
    [ImageEditorModeType.Crop]: new ImageCroppingMode(),
    [ImageEditorModeType.Expand]: new ImageExpandingMode(),
    [ImageEditorModeType.ColorPicker]: new ImageColorPickerMode({
      indicatorVisible: false,
      sampleRadius: 10,
      colorPickerImageIndex: 1,
    }),
    [ImageEditorModeType.RemoveBackground]: null,
    [ImageEditorModeType.Polygon]: new CanvasPolygonDrawingMode({
      lineWidth: 3,
      canRemoveVertices: true,
    }),
    [ImageEditorModeType.Noop]: null,
  });
}

type ImageEditorModeInstance = ReturnType<typeof imageEditorModeSupplier>;

interface ImageEditorControlsContext {
  imageEditorMode?: ImageEditorModeInstance;
  isColorPickerEnabled: boolean;
  onColorPickerEnabledChange: (enabled: boolean) => void;
}

const IMAGE_EDITOR_CONTROLS: Record<
  ImageEditorKey,
  (context: ImageEditorControlsContext) => ReactNode
> = {
  [ImageEditorKey.Rotate]: () => <RotateEditorControls />,
  [ImageEditorKey.CorrectPerspective]: ({imageEditorMode}) => (
    <CorrectPerspectiveEditorControls
      polygonDrawingMode={imageEditorMode?.delegates[ImageEditorModeType.Quadrilateral] ?? null}
    />
  ),
  [ImageEditorKey.Crop]: ({imageEditorMode}) => (
    <CropEditorControls
      croppingMode={imageEditorMode?.delegates[ImageEditorModeType.Crop] ?? null}
    />
  ),
  [ImageEditorKey.Expand]: ({imageEditorMode}) => (
    <ExpandEditorControls
      expandingMode={imageEditorMode?.delegates[ImageEditorModeType.Expand] ?? null}
    />
  ),
  [ImageEditorKey.AdjustColors]: ({
    imageEditorMode,
    isColorPickerEnabled,
    onColorPickerEnabledChange,
  }) => (
    <AdjustColorsEditorControls
      colorPickerMode={imageEditorMode?.delegates[ImageEditorModeType.ColorPicker] ?? null}
      isColorPickerEnabled={isColorPickerEnabled}
      onColorPickerEnabledChange={onColorPickerEnabledChange}
    />
  ),
  [ImageEditorKey.RemoveBackground]: () => <RemoveBackgroundEditorControls />,
  [ImageEditorKey.RemoveObjects]: ({imageEditorMode}) => (
    <RemoveObjectsEditorControls
      polygonDrawingMode={imageEditorMode?.delegates[ImageEditorModeType.Polygon] ?? null}
    />
  ),
  [ImageEditorKey.Upscale]: () => <UpscaleEditorControls />,
  [ImageEditorKey.Restore]: () => <RestoreEditorControls />,
  [ImageEditorKey.Sharpen]: () => <SharpenEditorControls />,
  [ImageEditorKey.Colorize]: () => <ColorizeEditorControls />,
};

export function ImageEditor() {
  const imageFileToEdit = useAppStore(state => state.imageFileToEdit);
  const imageToEdit = useAppStore(state => state.imageToEdit);
  const imageBeforeLastEdit = useAppStore(state => state.imageBeforeLastEdit);
  const editedImage = useAppStore(state => state.editedImage);
  const editImageHistory = useAppStore(state => state.editImageHistory);
  const undoneEditImageHistory = useAppStore(state => state.undoneEditImageHistory);
  const isEditedImageLoading = useAppStore(state => state.isEditedImageLoading);
  const editImageDownloadTip = useAppStore(state => state.editImageDownloadTip);
  const editImageProcessTip = useAppStore(state => state.editImageProcessTip);
  const activeImageEditorKey = useAppStore(state => state.activeImageEditorKey);
  const correctPerspectiveVertices = useAppStore(state => state.correctPerspectiveVertices);
  const removeObjectsVertices = useAppStore(state => state.removeObjectsVertices);
  const cropRectangle = useAppStore(state => state.cropRectangle);
  const editImageOperation = useAppStore(state => state.editImageOperation);
  const setImageFileToEdit = useAppStore(state => state.setImageFileToEdit);
  const setActiveImageEditorKey = useAppStore(state => state.setActiveImageEditorKey);
  const undoEditImage = useAppStore(state => state.undoEditImage);
  const redoEditImage = useAppStore(state => state.redoEditImage);
  const resetEditImage = useAppStore(state => state.resetEditImage);
  const exportEditedImage = useAppStore(state => state.exportEditedImage);
  const saveRecentImageFile = useAppStore(state => state.saveRecentImageFile);

  const {t} = useLingui();

  const confirmDiscardImageEdits = useConfirmDiscardImageEdits();

  const [isShowingOriginal, setIsShowingOriginal] = useState(false);
  const [isColorPickerEnabled, setIsColorPickerEnabled] = useState(false);
  const hasEditImageChanges = editImageHistory.length > 0;
  const images = useMemo(
    () => [editedImage, imageBeforeLastEdit ?? editedImage, imageToEdit],
    [editedImage, imageBeforeLastEdit, imageToEdit]
  );

  const {
    ref: canvasRef,
    zoomableImageCanvas,
    canvasMode: imageEditorMode,
  } = useZoomableImageCanvas(imageEditorModeSupplier, images, imageFileToEdit);

  useEffect(() => {
    const mode = activeImageEditorKey ? IMAGE_EDITOR_MODE_TYPES[activeImageEditorKey] : null;
    imageEditorMode?.setMode(
      isShowingOriginal || (mode === ImageEditorModeType.ColorPicker && !isColorPickerEnabled)
        ? null
        : mode
    );
  }, [activeImageEditorKey, imageEditorMode, isColorPickerEnabled, isShowingOriginal]);

  useEffect(() => {
    zoomableImageCanvas?.setImageIndex(isShowingOriginal ? 2 : 0);
  }, [isShowingOriginal, zoomableImageCanvas]);

  // Loading images and activating a mode both clear the selection, so restore it last.
  useEffect(() => {
    if (correctPerspectiveVertices) {
      imageEditorMode?.delegates[ImageEditorModeType.Quadrilateral]?.setVertices(
        correctPerspectiveVertices
      );
    }
  }, [imageEditorMode, correctPerspectiveVertices]);

  useEffect(() => {
    if (removeObjectsVertices) {
      imageEditorMode?.delegates[ImageEditorModeType.Polygon]?.setVertices(removeObjectsVertices);
    }
  }, [imageEditorMode, removeObjectsVertices]);

  useEffect(() => {
    if (cropRectangle !== undefined) {
      imageEditorMode?.delegates[ImageEditorModeType.Crop]?.setCropRectangle(cropRectangle);
    }
  }, [cropRectangle, imageEditorMode]);

  const handleFileChange = async ([file]: File[]) => {
    if (!(await confirmDiscardImageEdits())) {
      return;
    }
    await setImageFileToEdit(file ?? null);
  };

  const handleSaveClick = async () => {
    const result = await exportEditedImage();
    if (!result) {
      return;
    }
    saveAs(result.blob, result.filename);
  };

  const handleSetAsReferenceClick = async () => {
    const result = await exportEditedImage();
    if (!result) {
      return;
    }
    void saveRecentImageFile(await blobToImageFile(result.blob, result.filename));
  };

  const handleUndoClick = () => {
    setIsShowingOriginal(false);
    void undoEditImage();
  };

  const handleRedoClick = () => {
    setIsShowingOriginal(false);
    void redoEditImage();
  };

  const handleResetClick = () => {
    setIsShowingOriginal(false);
    void resetEditImage();
  };

  const handleColorPickerEnabledChange = useCallback((enabled: boolean) => {
    if (enabled) {
      setIsShowingOriginal(false);
    }
    setIsColorPickerEnabled(enabled);
  }, []);

  const collapseItems: CollapseProps['items'] = Object.values(ImageEditorKey).map(key => ({
    key,
    label: t(EDIT_IMAGE_LABELS[key]),
    children: IMAGE_EDITOR_CONTROLS[key]({
      imageEditorMode,
      isColorPickerEnabled,
      onColorPickerEnabledChange: handleColorPickerEnabledChange,
    }),
  }));

  const handleCollapseChange = (key: string | string[]) => {
    const activeKey = Array.isArray(key) ? key[0] : key;
    if (activeKey) {
      setIsShowingOriginal(false);
    }
    void setActiveImageEditorKey(isImageEditorKey(activeKey) ? activeKey : undefined);
  };

  return (
    <LoadingIndicator
      loading={isEditedImageLoading}
      tip={editImageProcessTip ?? editImageDownloadTip}
      onCancel={editImageOperation.abort}
    >
      <Row>
        {imageToEdit && (
          <Col xs={24} sm={12} lg={16}>
            <canvas ref={canvasRef} className={styles['previewCanvas']} />
          </Col>
        )}
        <Col
          xs={24}
          sm={imageToEdit ? 12 : 24}
          lg={imageToEdit ? 8 : 24}
          className={styles['sidePanel']}
        >
          <Flex vertical gap="small" className={styles['controls']}>
            <Typography.Text strong>
              <Trans>Select an image to edit</Trans>
            </Typography.Text>
            <Space>
              <FileSelect onChange={handleFileChange} showUseReferencePhoto showUseCopiedImage>
                <Trans>Select image</Trans>
              </FileSelect>
              {editedImage && (
                <ImageSaveButton
                  onSave={handleSaveClick}
                  onSetAsReference={handleSetAsReferenceClick}
                  disabled={isShowingOriginal}
                />
              )}
            </Space>
            <Typography.Text type="secondary">
              <Trans>
                Your images are processed on your device and leave it only for cloud storage you
                connect
              </Trans>
            </Typography.Text>
            {editedImage && (
              <>
                <Space wrap>
                  <Button
                    icon={<UndoOutlined />}
                    onClick={handleUndoClick}
                    disabled={!hasEditImageChanges}
                  >
                    <Trans>Undo</Trans>
                  </Button>
                  <Button
                    icon={<RedoOutlined />}
                    onClick={handleRedoClick}
                    disabled={undoneEditImageHistory.length === 0}
                  >
                    <Trans>Redo</Trans>
                  </Button>
                  <Popconfirm
                    title={<Trans>All edits will be lost</Trans>}
                    okText={<Trans>Reset</Trans>}
                    cancelText={<Trans>Cancel</Trans>}
                    onConfirm={handleResetClick}
                  >
                    <Button icon={<CloseOutlined />} disabled={!hasEditImageChanges}>
                      <Trans>Reset</Trans>
                    </Button>
                  </Popconfirm>
                </Space>
                <ImageViewSelector
                  isShowingOriginal={isShowingOriginal}
                  resultLabel={<Trans>Edited</Trans>}
                  onChange={original => {
                    setIsColorPickerEnabled(false);
                    setIsShowingOriginal(original);
                  }}
                />
                <Collapse
                  accordion
                  size="small"
                  activeKey={activeImageEditorKey}
                  items={collapseItems}
                  onChange={handleCollapseChange}
                />
              </>
            )}
          </Flex>
        </Col>
      </Row>
    </LoadingIndicator>
  );
}

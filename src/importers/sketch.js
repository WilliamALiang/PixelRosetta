import { readFile } from 'node:fs/promises';

import { readNormalizedDesign, toFilePath } from './normalized.js';
import { openZipArchive } from './zip.js';
import { evaluateSketchCompatibility, readSketchFormat } from '../production/facts/compatibility.js';

// v1 EN: Sketch importing normalizes supported layer facts while preserving source ids.
// v1 中文：Sketch 导入器把已支持的图层事实规范化，同时保留 source id。
const SKETCH_BINARY_UNSUPPORTED = 'Binary .sketch archive parsing requires a zip parser and is outside this dependency-light v1 boundary.';

export const SKETCH_IMPORTER = {
  name: 'sketch',
  version: '1.0.0'
};

export const SKETCH_JSON_IMPORTER = {
  name: 'sketch-json',
  version: '1.0.0'
};

function toHexChannel(value) {
  return Math.round(Math.max(0, Math.min(1, value ?? 0)) * 255)
    .toString(16)
    .padStart(2, '0');
}

function sketchColorToHex(color) {
  if (!color) {
    return undefined;
  }

  const rgb = `${toHexChannel(color.red)}${toHexChannel(color.green)}${toHexChannel(color.blue)}`;
  if (typeof color.alpha === 'number' && color.alpha < 1) {
    return `#${rgb}${toHexChannel(color.alpha)}`;
  }

  return `#${rgb}`;
}

function frameGeometry(frame, parentOffset) {
  return {
    x: (parentOffset?.x ?? 0) + (frame?.x ?? 0),
    y: (parentOffset?.y ?? 0) + (frame?.y ?? 0),
    width: frame?.width ?? 0,
    height: frame?.height ?? 0
  };
}

function fontWeightFromName(name = '') {
  const lower = name.toLowerCase();
  if (lower.includes('semibold') || lower.includes('semi-bold')) {
    return 600;
  }
  if (lower.includes('bold')) {
    return 700;
  }
  if (lower.includes('medium')) {
    return 500;
  }
  return 400;
}

function fontStyleFromName(name = '') {
  return name.toLowerCase().includes('italic') ? 'italic' : undefined;
}

function fontFamilyFromName(name = 'System') {
  return name.split('-')[0] || name;
}

function paragraphAlignment(value) {
  if (value === 0 || value === 'left') {
    return 'left';
  }
  if (value === 1 || value === 'right') {
    return 'right';
  }
  if (value === 2 || value === 'center') {
    return 'center';
  }
  if (value === 3 || value === 'justify' || value === 'justified') {
    return 'justify';
  }
  return undefined;
}

function textVerticalAlignment(value) {
  if (value === 0 || value === 'top') {
    return 'top';
  }
  if (value === 1 || value === 'middle' || value === 'center') {
    return 'middle';
  }
  if (value === 2 || value === 'bottom') {
    return 'bottom';
  }
  return undefined;
}

function textDecorations(run) {
  const decorations = [];
  if (typeof run.underlineStyle === 'number' && run.underlineStyle > 0) {
    decorations.push('underline');
  }
  if (typeof run.strikethroughStyle === 'number' && run.strikethroughStyle > 0) {
    decorations.push('line-through');
  }
  return decorations;
}

function attachExactFontFacts(style, font) {
  if (typeof font.name === 'string' && font.name) {
    style.postScriptName = font.name;
  }
  if (font.variationAxes && typeof font.variationAxes === 'object' && !Array.isArray(font.variationAxes)) {
    style.variableAxes = Object.fromEntries(
      Object.entries(font.variationAxes)
        .filter(([, value]) => typeof value === 'number' && Number.isFinite(value))
        .sort(([left], [right]) => left.localeCompare(right))
    );
  }
  return style;
}

function textRunStyle(sourceText, range) {
  const run = range.attributes ?? {};
  const font = run.MSAttributedStringFontAttribute?.attributes ?? {};
  const paragraph = run.paragraphStyle ?? {};
  const style = {
    content: sourceText.slice(range.location ?? 0, (range.location ?? 0) + (range.length ?? 0)),
    fontFamily: fontFamilyFromName(font.name),
    fontSize: font.size ?? 16,
    fontWeight: fontWeightFromName(font.name),
    lineHeight: paragraph.maximumLineHeight ?? paragraph.minimumLineHeight ?? font.size ?? 16
  };
  const fontStyle = fontStyleFromName(font.name);
  if (fontStyle) {
    style.fontStyle = fontStyle;
  }
  if (typeof run.kerning === 'number') {
    style.letterSpacing = run.kerning;
  }
  const decorations = textDecorations(run);
  if (decorations.length > 0) {
    style.textDecorations = decorations;
  }
  const color = sketchColorToHex(run.MSAttributedStringColorAttribute);
  if (color) {
    style.color = color;
  }
  return attachExactFontFacts(style, font);
}

function textStyle(layer) {
  const run = layer.attributedString?.attributes?.[0]?.attributes ?? {};
  const font = run.MSAttributedStringFontAttribute?.attributes ?? {};
  const paragraph = run.paragraphStyle ?? {};
  const style = {
    content: layer.attributedString?.string ?? '',
    fontFamily: fontFamilyFromName(font.name),
    fontSize: font.size ?? 16,
    fontWeight: fontWeightFromName(font.name),
    lineHeight: paragraph.maximumLineHeight ?? paragraph.minimumLineHeight ?? font.size ?? 16
  };
  const fontStyle = fontStyleFromName(font.name);
  if (fontStyle) {
    style.fontStyle = fontStyle;
  }
  const textAlign = paragraphAlignment(paragraph.alignment);
  if (textAlign) {
    style.textAlign = textAlign;
  }
  const verticalAlign = textVerticalAlignment(layer.verticalAlignment);
  if (verticalAlign) {
    style.verticalAlign = verticalAlign;
  }
  if (typeof run.kerning === 'number') {
    style.letterSpacing = run.kerning;
  }
  const decorations = textDecorations(run);
  if (decorations.length > 0) {
    style.textDecorations = decorations;
  }
  const ranges = layer.attributedString?.attributes ?? [];
  if (ranges.length > 1) {
    style.runs = ranges.map((range) => textRunStyle(style.content, range));
  }

  return attachExactFontFacts(style, font);
}

function textStyles(layer) {
  const color = sketchColorToHex(
    layer.attributedString?.attributes?.[0]?.attributes?.MSAttributedStringColorAttribute
  );
  return color ? { fills: [color] } : {};
}

function sketchPoint(value) {
  if (typeof value !== 'string') {
    return null;
  }

  const match = value.match(/\{\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\}/);
  if (!match) {
    return null;
  }

  return {
    x: Number(match[1]),
    y: Number(match[2])
  };
}

function linearGradientAngle(gradient) {
  const from = sketchPoint(gradient.from);
  const to = sketchPoint(gradient.to);
  if (!from || !to) {
    return 180;
  }

  if (from.x === to.x && from.y <= to.y) {
    return 180;
  }
  if (from.x === to.x && from.y > to.y) {
    return 0;
  }
  if (from.y === to.y && from.x <= to.x) {
    return 90;
  }
  if (from.y === to.y && from.x > to.x) {
    return 270;
  }

  return Math.round((Math.atan2(to.x - from.x, to.y - from.y) * 180) / Math.PI);
}

function gradientStops(gradient) {
  return (gradient.stops ?? [])
    .map((stop) => {
      const color = sketchColorToHex(stop.color);
      if (!color || typeof stop.position !== 'number') {
        return null;
      }
      return `${color} ${Math.round(stop.position * 100)}%`;
    })
    .filter(Boolean);
}

function radialGradientCenter(gradient) {
  const from = sketchPoint(gradient.from) ?? { x: 0.5, y: 0.5 };
  return `${Math.round(from.x * 100)}% ${Math.round(from.y * 100)}%`;
}

function sketchGradientToCss(fill) {
  const gradient = fill.gradient;
  if (!gradient) {
    return undefined;
  }

  const stops = gradientStops(gradient);

  if (stops.length < 2) {
    return undefined;
  }

  if (gradient.gradientType === 0) {
    return `linear-gradient(${linearGradientAngle(gradient)}deg,${stops.join(',')})`;
  }
  if (gradient.gradientType === 1) {
    return `radial-gradient(circle at ${radialGradientCenter(gradient)},${stops.join(',')})`;
  }

  return undefined;
}

function isGradientFill(fill) {
  return fill?.fillType === 1 || fill?.fillType === 'gradient';
}

function isImageFill(fill) {
  return fill?.fillType === 4 || fill?.fillType === 'pattern' || fill?.fillType === 'image';
}

function imageFillAsset(layer, fill, index) {
  if (!isImageFill(fill)) {
    return undefined;
  }
  const sourceEntry = fill.image?._ref;
  if (!sourceEntry) {
    return undefined;
  }
  const fileName = assetFileName(sourceEntry, `${layer.do_objectID}-fill-${index}.png`);
  const asset = {
    id: `asset-${layer.do_objectID}-fill-${index}`,
    type: 'image',
    path: `assets/${fileName}`,
    hash: sourceEntry,
    sourceLayerIds: [layer.do_objectID]
  };
  Object.defineProperty(asset, 'sourceEntry', {
    value: sourceEntry,
    enumerable: false
  });
  return asset;
}

function sketchFillToCss(fill, layer, index) {
  const imageAsset = imageFillAsset(layer, fill, index);
  if (imageAsset) {
    return `url(${imageAsset.path})`;
  }
  if (isGradientFill(fill)) {
    return sketchGradientToCss(fill) ?? sketchColorToHex(fill.color);
  }
  return sketchColorToHex(fill.color);
}

function artboardBackgroundFill(layer) {
  if (layer._class !== 'artboard' || layer.hasBackgroundColor === false) {
    return undefined;
  }
  return sketchColorToHex(layer.backgroundColor);
}

function shapeRadius(layer) {
  if (typeof layer.fixedRadius === 'number') {
    return layer.fixedRadius;
  }
  return (layer.layers ?? []).find((child) => typeof child.fixedRadius === 'number')?.fixedRadius;
}

function isShapeLayerClass(layer) {
  return ['shapeGroup', 'rectangle', 'oval', 'shapePath'].includes(layer?._class);
}

function isSliceLayer(layer) {
  return layer?._class === 'slice';
}

const SUPPORTED_SKETCH_LAYER_CLASSES = new Set(['artboard', 'symbolInstance', 'group', 'text', 'shapeGroup', 'rectangle', 'oval', 'shapePath', 'slice', 'bitmap']);

function recordUnsupportedLayerClass(layer, context) {
  if (!SUPPORTED_SKETCH_LAYER_CLASSES.has(layer?._class)) {
    context.unsupportedSketchFacts?.push({
      sourceLayerIds: layer?.do_objectID ? [layer.do_objectID] : [],
      sourceKind: layer?._class ?? 'missing',
      category: 'layer.class',
      reason: 'unknown-sketch-class',
      productionImpact: 'required'
    });
  }
}

function parsePathPoint(point) {
  const anchor = sketchPoint(point.point);
  if (!anchor) {
    return null;
  }

  return {
    point: anchor,
    curveFrom: sketchPoint(point.curveFrom),
    curveTo: sketchPoint(point.curveTo),
    hasCurveFrom: point.hasCurveFrom === true,
    hasCurveTo: point.hasCurveTo === true
  };
}

function pathSignedArea(points) {
  let area = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index].point;
    const next = points[(index + 1) % points.length].point;
    area += (current.x * next.y) - (next.x * current.y);
  }
  return area / 2;
}

function curveControls(current, next, reverseControls) {
  const hasCurve = reverseControls
    ? current.hasCurveFrom || next.hasCurveTo
    : current.hasCurveTo || next.hasCurveFrom;
  if (!hasCurve) {
    return null;
  }
  return reverseControls
    ? {
        first: current.hasCurveFrom ? (current.curveFrom ?? current.point) : current.point,
        second: next.hasCurveTo ? (next.curveTo ?? next.point) : next.point
      }
    : {
        first: current.hasCurveTo ? (current.curveTo ?? current.point) : current.point,
        second: next.hasCurveFrom ? (next.curveFrom ?? next.point) : next.point
      };
}

function pathCommands(points, closed) {
  const commands = [{ type: 'M', ...points[0].point }];
  const segmentCount = closed ? points.length : points.length - 1;
  const reverseControls = closed && pathSignedArea(points) < 0;

  for (let index = 0; index < segmentCount; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    const controls = curveControls(current, next, reverseControls);
    if (controls) {
      commands.push({
        type: 'C',
        x1: controls.first.x,
        y1: controls.first.y,
        x2: controls.second.x,
        y2: controls.second.y,
        x: next.point.x,
        y: next.point.y
      });
    } else {
      commands.push({ type: 'L', ...next.point });
    }
  }

  if (closed) {
    commands.push({ type: 'Z' });
  }
  return commands;
}

function shapePath(layer) {
  const pathLayer = layer?._class === 'shapePath'
    ? layer
    : (layer.layers ?? []).find((child) => child._class === 'shapePath');
  const points = pathLayer?.points ?? [];
  if (!pathLayer) {
    return undefined;
  }
  const closed = pathLayer.isClosed !== false;

  const parsedPoints = points.map(parsePathPoint);
  if (parsedPoints.some((point) => !point)) {
    return undefined;
  }

  const hasCurves = parsedPoints.some((point) => point.hasCurveFrom || point.hasCurveTo);
  if (hasCurves) {
    if (parsedPoints.length < 2) {
      return undefined;
    }
    return {
      type: 'path',
      closed,
      commands: pathCommands(parsedPoints, closed)
    };
  }

  if (!closed) {
    if (parsedPoints.length < 2) {
      return undefined;
    }
    return {
      type: 'path',
      closed: false,
      commands: pathCommands(parsedPoints, false)
    };
  }

  if (parsedPoints.length < 3) {
    return undefined;
  }

  return {
    type: 'polygon',
    closed: true,
    points: parsedPoints.map((point) => point.point)
  };
}

function blurStyle(layer) {
  const blur = layer.style?.blur;
  if (!blur || blur.isEnabled === false || typeof blur.radius !== 'number' || blur.radius <= 0) {
    return undefined;
  }
  return {
    type: blur.type === 3 ? 'background' : 'gaussian',
    radius: blur.radius
  };
}

function blendModeStyle(layer) {
  const blendMode = layer.style?.contextSettings?.blendMode;
  const modes = {
    1: 'darken',
    2: 'multiply',
    4: 'lighten',
    5: 'screen',
    7: 'overlay',
    8: 'soft-light',
    9: 'hard-light',
    10: 'difference',
    11: 'exclusion',
    12: 'hue',
    13: 'saturation',
    14: 'color',
    15: 'luminosity'
  };
  return modes[blendMode];
}

function borderPosition(value) {
  const positions = {
    0: 'center',
    1: 'inside',
    2: 'outside'
  };
  return positions[value];
}

function lineCap(value) {
  const caps = {
    0: 'butt',
    1: 'round',
    2: 'square'
  };
  return caps[value];
}

function lineJoin(value) {
  const joins = {
    0: 'miter',
    1: 'round',
    2: 'bevel'
  };
  return joins[value];
}

function borderStyleName(border) {
  return Array.isArray(border.style?.dashPattern) && border.style.dashPattern.length > 0 ? 'dashed' : undefined;
}

function borderDashPattern(border) {
  return Array.isArray(border.style?.dashPattern) ? border.style.dashPattern.filter((value) => typeof value === 'number') : undefined;
}

function layerStyles(layer) {
  const styles = {};
  const fillAssets = [];
  const enabledFills = (layer.style?.fills ?? []).filter((fill) => fill.isEnabled !== false);
  const fills = [
    ...enabledFills
      .map((fill, index) => {
        const fillAsset = imageFillAsset(layer, fill, index);
        if (fillAsset) {
          fillAssets.push(fillAsset);
        }
        return sketchFillToCss(fill, layer, index);
      })
      .filter(Boolean),
    artboardBackgroundFill(layer)
  ].filter(Boolean);
  const borders = (layer.style?.borders ?? [])
    .filter((border) => border.isEnabled !== false)
    .map((border) => {
      const normalizedBorder = {
        color: sketchColorToHex(border.color),
        width: border.thickness ?? 1
      };
      const position = borderPosition(border.position);
      const style = borderStyleName(border);
      const dashPattern = borderDashPattern(border);
      const cap = lineCap(border.style?.lineCapStyle);
      const join = lineJoin(border.style?.lineJoinStyle);

      if (position) {
        normalizedBorder.position = position;
      }
      if (style) {
        normalizedBorder.style = style;
      }
      if (dashPattern?.length > 0) {
        normalizedBorder.dashPattern = dashPattern;
      }
      if (cap) {
        normalizedBorder.lineCap = cap;
      }
      if (join) {
        normalizedBorder.lineJoin = join;
      }
      return normalizedBorder;
    })
    .filter((border) => border.color);
  const shadows = (layer.style?.shadows ?? [])
    .filter((shadow) => shadow.isEnabled !== false)
    .map((shadow) => ({
      x: shadow.offsetX ?? 0,
      y: shadow.offsetY ?? 0,
      blur: shadow.blurRadius ?? 0,
      spread: shadow.spread ?? 0,
      color: sketchColorToHex(shadow.color)
    }))
    .filter((shadow) => shadow.color);
  const innerShadows = (layer.style?.innerShadows ?? [])
    .filter((shadow) => shadow.isEnabled !== false)
    .map((shadow) => ({
      x: shadow.offsetX ?? 0,
      y: shadow.offsetY ?? 0,
      blur: shadow.blurRadius ?? 0,
      spread: shadow.spread ?? 0,
      color: sketchColorToHex(shadow.color)
    }))
    .filter((shadow) => shadow.color);

  if (fills.length > 0) {
    styles.fills = fills;
  }
  if (fillAssets.length > 0) {
    Object.defineProperty(styles, 'fillAssets', {
      value: fillAssets,
      enumerable: false
    });
  }
  if (borders.length > 0) {
    styles.borders = borders;
  }
  if (shadows.length > 0) {
    styles.shadows = shadows;
  }
  if (innerShadows.length > 0) {
    styles.innerShadows = innerShadows;
  }
  const radius = shapeRadius(layer);
  if (typeof radius === 'number') {
    styles.radius = radius;
  }
  const blur = blurStyle(layer);
  if (blur) {
    styles.blur = blur;
  }
  const blendMode = blendModeStyle(layer);
  if (blendMode) {
    styles.blendMode = blendMode;
  }

  return styles;
}

function assetFileName(ref, fallback) {
  const rawName = String(ref ?? fallback)
    .split(/[\\/]/)
    .filter(Boolean)
    .pop() ?? fallback;
  return rawName.includes('.') ? rawName : `${rawName}.png`;
}

function bitmapAsset(layer) {
  const sourceEntry = layer.image?._ref;
  const fileName = assetFileName(sourceEntry, `${layer.do_objectID}.png`);
  const asset = {
    id: `asset-${layer.do_objectID}`,
    type: 'image',
    path: `assets/${fileName}`,
    hash: sourceEntry ?? layer.do_objectID
  };

  if (sourceEntry) {
    Object.defineProperty(asset, 'sourceEntry', {
      value: sourceEntry,
      enumerable: false
    });
  }

  return asset;
}

function shapeKind(layer) {
  if (layer._class === 'oval') {
    return 'ellipse';
  }
  if ((layer.layers ?? []).some((child) => child._class === 'oval')) {
    return 'ellipse';
  }
  if (typeof shapeRadius(layer) === 'number') {
    return 'rounded-rect';
  }
  if (layer._class === 'rectangle') {
    return 'rect';
  }
  const path = shapePath(layer);
  if (path) {
    return path.type;
  }
  return 'shape';
}

function exportFormats(exportOptions) {
  return (exportOptions?.exportFormats ?? []).map((format) => ({
    format: format.fileFormat ?? format.format ?? 'png',
    scale: format.scale ?? 1,
    suffix: format.name ?? format.suffix ?? ''
  }));
}

function stringOverrides(layer) {
  const overrides = new Map();
  for (const override of layer.overrideValues ?? []) {
    if (typeof override.overrideName !== 'string' || !override.overrideName.endsWith('_stringValue')) {
      continue;
    }
    overrides.set(override.overrideName.slice(0, -'_stringValue'.length), String(override.value ?? ''));
  }
  return overrides;
}

function attributedStringWithText(attributedString, value) {
  const firstRange = attributedString?.attributes?.[0];
  return {
    ...(attributedString ?? {}),
    string: value,
    attributes: firstRange
      ? [
          {
            ...firstRange,
            location: 0,
            length: value.length
          }
        ]
      : []
  };
}

function scaleFrame(frame, scaleX, scaleY) {
  if (!frame) {
    return frame;
  }
  return {
    ...frame,
    x: (frame.x ?? 0) * scaleX,
    y: (frame.y ?? 0) * scaleY,
    width: (frame.width ?? 0) * scaleX,
    height: (frame.height ?? 0) * scaleY
  };
}

function scaleRadius(value, scaleX, scaleY) {
  return typeof value === 'number' ? value * Math.min(scaleX, scaleY) : value;
}

function cloneSymbolLayer(layer, instanceId, overrides, scaleX = 1, scaleY = 1) {
  const sourceId = layer.do_objectID ?? layer.name ?? 'layer';
  const cloned = {
    ...layer,
    do_objectID: `${instanceId}:${sourceId}`,
    frame: scaleFrame(layer.frame, scaleX, scaleY),
    fixedRadius: scaleRadius(layer.fixedRadius, scaleX, scaleY),
    layers: (layer.layers ?? []).map((child) => cloneSymbolLayer(child, instanceId, overrides, scaleX, scaleY))
  };
  const stringOverride = overrides.get(sourceId);
  if (layer._class === 'text' && typeof stringOverride === 'string') {
    cloned.attributedString = attributedStringWithText(layer.attributedString, stringOverride);
  }
  return cloned;
}

function symbolInstanceChildren(layer, geometry, context) {
  const master = context.symbolMasters?.get(layer.symbolID);
  if (!master) {
    return [];
  }
  const overrides = stringOverrides(layer);
  const instanceId = layer.do_objectID ?? layer.name ?? layer.symbolID;
  const masterWidth = master.frame?.width || geometry.width || 1;
  const masterHeight = master.frame?.height || geometry.height || 1;
  const scaleX = geometry.width / masterWidth;
  const scaleY = geometry.height / masterHeight;
  const parentOffset = {
    x: geometry.x - (master.frame?.x ?? 0),
    y: geometry.y - (master.frame?.y ?? 0)
  };
  return (master.layers ?? []).map((child, childIndex) => (
    convertLayer(cloneSymbolLayer(child, instanceId, overrides, scaleX, scaleY), parentOffset, childIndex, context)
  ));
}

function fixedConstraints(mask) {
  if (typeof mask !== 'number') {
    return undefined;
  }

  return {
    raw: mask,
    fixed: {
      left: Boolean(mask & 1),
      width: Boolean(mask & 2),
      right: Boolean(mask & 4),
      top: Boolean(mask & 8),
      height: Boolean(mask & 16),
      bottom: Boolean(mask & 32)
    }
  };
}

function stackAxis(value) {
  if (value === 0 || value === 'horizontal') {
    return 'horizontal';
  }
  if (value === 1 || value === 'vertical') {
    return 'vertical';
  }
  return undefined;
}

function stackAlignment(value) {
  if (value === 0 || value === 'start') {
    return 'start';
  }
  if (value === 1 || value === 'center') {
    return 'center';
  }
  if (value === 2 || value === 'end') {
    return 'end';
  }
  return undefined;
}

function stackPadding(layout) {
  return layout.padding ?? {
    top: layout.paddingTop ?? 0,
    right: layout.paddingRight ?? 0,
    bottom: layout.paddingBottom ?? 0,
    left: layout.paddingLeft ?? 0
  };
}

function stackLayout(layout) {
  if (!layout || typeof layout !== 'object' || layout.isEnabled === false) {
    return undefined;
  }

  const axis = stackAxis(layout.axis ?? layout.direction);
  if (!axis) {
    return undefined;
  }

  return {
    mode: 'stack',
    axis,
    spacing: layout.spacing ?? layout.gap ?? 0,
    padding: stackPadding(layout),
    alignment: stackAlignment(layout.alignment) ?? 'start'
  };
}

function freeformLayout(layout) {
  if (!layout || typeof layout !== 'object' || layout.isEnabled === false) {
    return undefined;
  }
  return layout._class === 'MSImmutableFreeformGroupLayout'
    ? { layoutMode: 'freeform' }
    : undefined;
}

function layoutHints(layer, context = {}) {
  const hints = {};
  const constraints = fixedConstraints(layer.resizingConstraint);
  const layout = layer.layout ?? layer.groupLayout ?? layer.flow?.layout;
  const autoLayout = stackLayout(layout);
  const freeform = freeformLayout(layout);

  if (constraints) {
    hints.constraints = constraints;
  }
  if (autoLayout) {
    hints.autoLayout = autoLayout;
  }
  if (freeform) {
    Object.assign(hints, freeform);
  } else if (!autoLayout && layout && layout.isEnabled !== false) {
    context.diagnostics?.push({
      code: 'importer.sketch.layoutUnsupported',
      severity: 'warning',
      message: `Sketch layout for layer "${layer.name ?? layer.do_objectID}" is not supported yet`,
      path: layer.do_objectID,
      sourceLayerIds: layer.do_objectID ? [layer.do_objectID] : []
    });
  }

  return Object.keys(hints).length > 0 ? hints : undefined;
}

function convertLayer(layer, parentOffset = { x: 0, y: 0 }, index = 0, context = {}) {
  // v1 EN: Convert each Sketch layer into the normalized tree used by Page Spec export.
  // v1 中文：把每个 Sketch 图层转换为 Page Spec 导出所需的规范化树节点。
  const geometry = frameGeometry(layer.frame, parentOffset);
  const childOffset = { x: geometry.x, y: geometry.y };
  const base = {
    sourceId: layer.do_objectID,
    name: layer.name ?? layer.do_objectID,
    geometry,
    zIndex: index,
    sketchClass: layer._class,
    visible: layer.isVisible !== false,
    opacity: layer.style?.contextSettings?.opacity ?? layer.opacity ?? 1,
    rotation: typeof layer.rotation === 'number' ? layer.rotation : 0,
    mask: layer.hasClippingMask === true,
    children: (layer.layers ?? []).map((child, childIndex) => convertLayer(child, childOffset, childIndex, context))
  };
  const hints = layoutHints(layer, context);
  if (hints) {
    base.layoutHints = hints;
  }

  if (layer._class === 'artboard') {
    return {
      ...base,
      type: 'frame',
      styles: layerStyles(layer)
    };
  }

  if (layer._class === 'symbolInstance') {
    return {
      ...base,
      type: 'group',
      roleHint: 'symbol',
      styles: layerStyles(layer),
      children: symbolInstanceChildren(layer, geometry, context)
    };
  }

  if (layer._class === 'group') {
    return {
      ...base,
      type: 'group',
      roleHint: layer.name?.toLowerCase().includes('button') ? 'button' : undefined,
      styles: layerStyles(layer)
    };
  }

  if (layer._class === 'text') {
    return {
      ...base,
      type: 'text',
      text: textStyle(layer),
      styles: textStyles(layer),
      children: []
    };
  }

  if (isShapeLayerClass(layer)) {
    const path = shapePath(layer);
    return {
      ...base,
      type: 'shape',
      shape: shapeKind(layer),
      ...(path ? { path } : {}),
      styles: layerStyles(layer),
      children: []
    };
  }

  if (isSliceLayer(layer)) {
    return {
      ...base,
      type: 'slice',
      slice: {
        exportFormats: exportFormats(layer.exportOptions),
        hasExportOptions: Boolean(layer.exportOptions)
      },
      styles: layerStyles(layer),
      children: []
    };
  }

  if (layer._class === 'bitmap') {
    return {
      ...base,
      type: 'image',
      styles: layerStyles(layer),
      asset: bitmapAsset(layer),
      children: []
    };
  }

  recordUnsupportedLayerClass(layer, context);
  return {
    ...base,
    type: 'unsupported',
    unsupportedSketchClass: layer._class ?? 'missing-class',
    styles: {},
    children: []
  };
}

function countLayers(node) {
  return 1 + (node.children ?? []).reduce((total, child) => total + countLayers(child), 0);
}

function attachAssetBytes(asset, nodeAsset, entries) {
  const sourceEntry = nodeAsset.sourceEntry;
  if (!sourceEntry) {
    return asset;
  }

  Object.defineProperty(asset, 'sourceEntry', {
    value: sourceEntry,
    enumerable: false
  });

  const bytes = entries?.get(sourceEntry);
  if (bytes) {
    Object.defineProperty(asset, 'bytes', {
      value: bytes,
      enumerable: false
    });
  }

  return asset;
}

function collectAssets(node, entries, assets = []) {
  if (node.asset) {
    assets.push(attachAssetBytes({
      id: node.asset.id,
      type: node.asset.type ?? 'image',
      path: node.asset.path,
      width: node.geometry.width,
      height: node.geometry.height,
      hash: node.asset.hash,
      sourceLayerIds: [node.sourceId]
    }, node.asset, entries));
  }

  for (const fillAsset of node.styles?.fillAssets ?? []) {
    assets.push(attachAssetBytes({
      id: fillAsset.id,
      type: fillAsset.type ?? 'image',
      path: fillAsset.path,
      width: node.geometry.width,
      height: node.geometry.height,
      hash: fillAsset.hash,
      sourceLayerIds: fillAsset.sourceLayerIds ?? [node.sourceId]
    }, fillAsset, entries));
  }

  for (const child of node.children ?? []) {
    collectAssets(child, entries, assets);
  }

  return assets;
}

function pageEntryName(ref) {
  return ref.endsWith('.json') ? ref : `${ref}.json`;
}

function selectionValue(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function selectionValues(...values) {
  return values
    .flatMap((value) => Array.isArray(value) ? value : [value])
    .map(selectionValue)
    .filter(Boolean);
}

function pageIdFromRef(ref) {
  return ref?.split('/').filter(Boolean).pop();
}

function sketchArtboardRole(layer) {
  if (layer?._class !== 'artboard') {
    return 'page';
  }

  const name = String(layer.name ?? '').trim().toLowerCase();
  const width = layer.frame?.width ?? 0;
  const height = layer.frame?.height ?? 0;
  const exactResourceName = /^(切图|资源|素材|图标|控件|asset|assets|slice|slices|icons|components)$/.test(name);
  const resourceKeyword = /(资源|素材|图标|控件|\bassets?\b|\bslices?\b|\bicons?\b|\bcomponents?\b)/.test(name);
  const oversizedResourceSheet = width > 600 || height > 2200;

  if (exactResourceName || oversizedResourceSheet && resourceKeyword) {
    return 'resource';
  }
  if (name === '切图' || name.endsWith('/切图')) {
    return 'resource';
  }

  return 'page';
}

function artboardSelectionScore(layer, index) {
  const width = layer.frame?.width ?? 0;
  const height = layer.frame?.height ?? 0;
  const role = sketchArtboardRole(layer);
  let score = role === 'page' ? 1000 : -1000;

  if (width >= 320 && width <= 430) {
    score += 120;
  }
  if (height >= 560 && height <= 1600) {
    score += 80;
  }
  if (height > width) {
    score += 40;
  }
  if (width > 600 || height > 2200) {
    score -= 220;
  }
  return score - index / 1000;
}

function pageMatchesSelection(page, pageRef, options = {}) {
  const pageId = selectionValue(options.pageId);
  const pageName = selectionValue(options.pageName);
  const sourceId = page?.do_objectID ?? pageIdFromRef(pageRef);

  if (pageId && pageId !== sourceId && pageId !== pageIdFromRef(pageRef)) {
    return false;
  }
  if (pageName && pageName !== page?.name) {
    return false;
  }
  return true;
}

function sketchPages(document, entries) {
  return (document.pages ?? [])
    .map((pageRef) => {
      const ref = pageRef?._ref;
      const entryName = ref ? pageEntryName(ref) : null;
      const entry = entryName ? entries.get(entryName) : null;
      if (!ref || !entryName || !entry) {
        return null;
      }
      return {
        ref,
        entryName,
        page: JSON.parse(entry.toString('utf8'))
      };
    })
    .filter(Boolean);
}

function selectSketchPage(document, entries, options = {}) {
  const pages = sketchPages(document, entries);
  if (pages.length === 0) {
    throw new Error('Sketch document.json does not reference a page');
  }

  const selected = pages.find((candidate) => pageMatchesSelection(candidate.page, candidate.ref, options));
  if (!selected) {
    const available = pages.map((candidate) => candidate.page.name ?? pageIdFromRef(candidate.ref)).join(', ');
    throw new Error(`Sketch page selection did not match any page. Available pages: ${available}`);
  }

  return selected;
}

function selectedArtboardIds(options = {}) {
  const singular = selectionValues(options.artboardId, options.pageArtboardId);
  return singular.length > 0
    ? singular
    : selectionValues(options.artboardIds, options.pageArtboardIds);
}

function selectedArtboardNames(options = {}) {
  const singular = selectionValues(options.artboardName, options.pageArtboardName);
  return singular.length > 0
    ? singular
    : selectionValues(options.artboardNames, options.pageArtboardNames);
}

function artboardMatchesSelection(layer, options = {}) {
  const ids = selectedArtboardIds(options);
  const names = selectedArtboardNames(options);

  if (ids.length === 0 && names.length === 0) {
    return false;
  }

  return ids.includes(layer.do_objectID) || names.includes(layer.name);
}

function selectSketchArtboard(page, options = {}) {
  const layers = page.layers ?? [];
  const artboards = layers.filter((layer) => layer._class === 'artboard');
  const selectable = artboards.length > 0 ? artboards : layers;
  if (selectable.length === 0) {
    throw new Error(`Sketch page ${page.name ?? page.do_objectID} does not contain an artboard`);
  }

  const explicitlySelected = selectable.find((layer) => artboardMatchesSelection(layer, options));
  if (explicitlySelected) {
    return explicitlySelected;
  }

  if (selectedArtboardIds(options).length > 0 || selectedArtboardNames(options).length > 0) {
    const available = selectable.map((layer) => `${layer.name ?? layer.do_objectID} (${layer.do_objectID})`).join(', ');
    throw new Error(`Sketch artboard selection did not match any artboard. Available artboards: ${available}`);
  }

  return selectable
    .map((layer, index) => ({ layer, score: artboardSelectionScore(layer, index) }))
    .sort((left, right) => right.score - left.score)[0].layer;
}

function selectSketchTargets(document, entries, options = {}) {
  const pages = sketchPages(document, entries);
  if (pages.length === 0) {
    throw new Error('Sketch document.json does not reference a page');
  }
  const eligiblePages = pages.filter((candidate) => pageMatchesSelection(candidate.page, candidate.ref, options));
  if (eligiblePages.length === 0) {
    const available = pages.map((candidate) => candidate.page.name ?? pageIdFromRef(candidate.ref)).join(', ');
    throw new Error(`Sketch page selection did not match any page. Available pages: ${available}`);
  }
  const ids = selectedArtboardIds(options);
  const names = selectedArtboardNames(options);
  if (ids.length === 0 && names.length === 0) {
    const selectedPage = eligiblePages[0];
    return [{ ...selectedPage, artboard: selectSketchArtboard(selectedPage.page, options) }];
  }
  const targets = eligiblePages.flatMap((candidate) => (candidate.page.layers ?? [])
    .filter((layer) => layer._class === 'artboard' && artboardMatchesSelection(layer, options))
    .map((artboard) => ({ ...candidate, artboard })));
  const matchedIds = new Set(targets.map(({ artboard }) => artboard.do_objectID));
  const matchedNames = new Set(targets.map(({ artboard }) => artboard.name));
  if (ids.some((id) => !matchedIds.has(id)) || names.some((name) => !matchedNames.has(name))) {
    const available = eligiblePages.flatMap(({ page }) => (page.layers ?? [])
      .filter((layer) => layer._class === 'artboard')
      .map((layer) => `${layer.name ?? layer.do_objectID} (${layer.do_objectID})`)).join(', ');
    throw new Error(`Sketch artboard selection did not match every requested artboard. Available artboards: ${available}`);
  }
  return targets;
}

function resourceArtboardMatchesSelection(layer, options = {}) {
  const ids = selectionValues(options.resourceArtboardId, options.resourceArtboardIds);
  const names = selectionValues(options.resourceArtboardName, options.resourceArtboardNames);
  if (ids.length === 0 && names.length === 0) {
    return false;
  }
  return ids.includes(layer.do_objectID) || names.includes(layer.name);
}

function selectResourceArtboards(page, selectedArtboard, options = {}) {
  const mode = selectionValue(options.resourceArtboardSelection) ?? 'auto';
  if (options.includeResourceArtboards === false || mode === 'none') {
    return [];
  }

  const artboards = (page.layers ?? []).filter((layer) => layer._class === 'artboard' && layer !== selectedArtboard);
  const explicitResourceSelection = selectionValues(
    options.resourceArtboardId,
    options.resourceArtboardIds,
    options.resourceArtboardName,
    options.resourceArtboardNames
  );

  if (explicitResourceSelection.length > 0) {
    const selected = artboards.filter((layer) => resourceArtboardMatchesSelection(layer, options));
    if (selected.length === 0) {
      const available = artboards.map((layer) => `${layer.name ?? layer.do_objectID} (${layer.do_objectID})`).join(', ');
      throw new Error(`Sketch resource artboard selection did not match any artboard. Available artboards: ${available}`);
    }
    return selected;
  }

  if (mode === 'all') {
    return artboards.filter((layer) => sketchArtboardRole(layer) === 'resource');
  }

  return artboards.filter((layer) => sketchArtboardRole(layer) === 'resource');
}

function collectSymbolMastersFromLayers(layers = [], symbolMasters = new Map()) {
  for (const layer of layers) {
    if (layer._class === 'symbolMaster' && layer.symbolID) {
      symbolMasters.set(layer.symbolID, layer);
    }
    collectSymbolMastersFromLayers(layer.layers ?? [], symbolMasters);
  }
  return symbolMasters;
}

function collectSymbolMasters(document, entries) {
  const symbolMasters = new Map();
  for (const pageRef of document.pages ?? []) {
    const ref = pageRef?._ref;
    if (!ref) {
      continue;
    }
    const entry = entries.get(pageEntryName(ref));
    if (!entry) {
      continue;
    }
    const page = JSON.parse(entry.toString('utf8'));
    collectSymbolMastersFromLayers(page.layers ?? [], symbolMasters);
  }
  return symbolMasters;
}

function parseJsonEntry(entries, name) {
  const entry = entries.get(name);
  if (!entry) {
    throw new Error(`Sketch archive is missing ${name}`);
  }

  return JSON.parse(entry.toString('utf8'));
}

function artboardMetadata(layer) {
  return {
    id: layer.do_objectID,
    name: layer.name ?? layer.do_objectID,
    role: sketchArtboardRole(layer),
    x: layer.frame?.x ?? 0,
    y: layer.frame?.y ?? 0,
    width: layer.frame?.width ?? 0,
    height: layer.frame?.height ?? 0
  };
}

function documentPagesMetadata(document, entries) {
  return sketchPages(document, entries).map(({ ref, page }) => {
    return {
      id: page?.do_objectID ?? pageIdFromRef(ref),
      name: page?.name ?? 'Sketch Page',
      artboards: (page?.layers ?? [])
        .filter((layer) => layer._class === 'artboard')
        .map(artboardMetadata)
    };
  });
}

function uniqueAssets(assets) {
  const seen = new Set();
  const unique = [];
  for (const asset of assets) {
    const key = `${asset.id}:${asset.path}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    unique.push(asset);
  }
  return unique;
}

function resourceMetadata(resourceArtboards) {
  if (resourceArtboards.length === 0) {
    return undefined;
  }

  return {
    artboards: resourceArtboards.map((layer) => ({
      ...artboardMetadata(layer),
      association: 'same-page-auto'
    }))
  };
}

function artboardLocalOffset(artboard) {
  return {
    x: -(artboard.frame?.x ?? 0),
    y: -(artboard.frame?.y ?? 0)
  };
}

async function readSketchArchive(absolutePath, options = {}) {
  const archive = await openZipArchive(absolutePath, { limits: options.limits, signal: options.signal });
  const entries = new Map();
  for (const entry of archive.entries) entries.set(entry.name, await archive.readEntry(entry.name));
  const document = parseJsonEntry(entries, 'document.json');
  const targets = selectSketchTargets(document, entries, options);
  const [{ ref: pageRef, page, artboard }] = targets;
  const resourceArtboards = targets.flatMap((target) => selectResourceArtboards(target.page, target.artboard, options))
    .filter((candidate, index, values) => values.findIndex((value) => value.do_objectID === candidate.do_objectID) === index);

  const symbolMasters = collectSymbolMasters(document, entries);
  const diagnostics = [];
  const unsupportedSketchFacts = [];
  const conversionContext = { symbolMasters, diagnostics, unsupportedSketchFacts };
  const selectedRoots = targets.map((target, index) => convertLayer(target.artboard, artboardLocalOffset(target.artboard), index, conversionContext));
  const root = selectedRoots[0];
  const resourceRoots = resourceArtboards.map((resourceArtboard, index) => (
    convertLayer(resourceArtboard, artboardLocalOffset(resourceArtboard), index, conversionContext)
  ));
  const assets = uniqueAssets([
    ...selectedRoots.flatMap((selectedRoot) => collectAssets(selectedRoot, entries)),
    ...resourceRoots.flatMap((resourceRoot) => collectAssets(resourceRoot, entries))
  ]);
  const meta = entries.has('meta.json') ? JSON.parse(entries.get('meta.json').toString('utf8')) : null;
  const result = {
    schemaVersion: 'sketch-archive-1.0.0',
    sourceFile: absolutePath,
    source: {
      file: archive.source.filePath,
      digest: archive.source.sha256,
      byteLength: archive.source.byteLength,
      meta
    },
    importer: SKETCH_IMPORTER,
    page: {
      id: page.do_objectID ?? pageRef.split('/').pop(),
      name: page.name ?? 'Sketch Page',
      artboardId: artboard.do_objectID,
      artboardName: artboard.name ?? artboard.do_objectID,
      artboardRole: sketchArtboardRole(artboard)
    },
    pages: documentPagesMetadata(document, entries),
    selectedPageIds: [...new Set(targets.map((target) => target.page.do_objectID ?? pageIdFromRef(target.ref)))],
    selectedRoots,
    resources: resourceMetadata(resourceArtboards),
    resourceRoots,
    canvas: {
      width: root.geometry.width,
      height: root.geometry.height
    },
    root,
    layerCount: selectedRoots.reduce((count, selectedRoot) => count + countLayers(selectedRoot), 0),
    assets,
    unsupportedSketchFacts,
    diagnostics
  };
  const sketchFormat = readSketchFormat(meta ?? {});
  result.sketchFormat = sketchFormat;
  result.compatibility = evaluateSketchCompatibility(sketchFormat);
  const rawPages = (document.pages ?? []).map((reference) => reference?._ref ? parseJsonEntry(entries, pageEntryName(reference._ref)) : null).filter(Boolean);
  Object.defineProperty(result, 'sketchSource', { value: Object.freeze({ meta, document, pages: Object.freeze(rawPages) }), enumerable: false });
  return result;
}

export function sketchUnsupportedDesign(filePath) {
  const absolutePath = toFilePath(filePath);

  return {
    unsupported: true,
    sourceFile: absolutePath,
    importer: SKETCH_IMPORTER,
    page: null,
    canvas: null,
    root: null,
    layerCount: 0,
    assets: [],
    diagnostics: [
      {
        code: 'importer.sketchBinaryUnsupported',
        severity: 'warning',
        message: SKETCH_BINARY_UNSUPPORTED,
        path: absolutePath
      }
    ]
  };
}

export async function readSketchDesign(filePath, options = {}) {
  // v1 EN: Accept both normalized Sketch JSON fixtures and binary .sketch zip archives.
  // v1 中文：同时支持规范化 Sketch JSON 夹具和二进制 .sketch zip 归档。
  const absolutePath = toFilePath(filePath);

  if (absolutePath.endsWith('.sketch.json')) {
    const design = await readNormalizedDesign(absolutePath);
    return {
      ...design,
      importer: SKETCH_JSON_IMPORTER
    };
  }

  const bytes = await readFile(absolutePath);
  const isZipArchive = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (absolutePath.endsWith('.sketch') && isZipArchive) {
    return readSketchArchive(absolutePath, options);
  }

  return sketchUnsupportedDesign(absolutePath);
}

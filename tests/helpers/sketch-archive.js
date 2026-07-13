import { createZipArchive } from './zip-archive.js';

export const SKETCH_BITMAP_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=',
  'base64'
);

function sketchDocument(pageRefs = ['pages/page-home']) {
  return {
    _class: 'document',
    pages: pageRefs.map((ref) => ({ _class: 'MSJSONFileReference', _ref: ref }))
  };
}

function bitmapLayer() {
  return {
    _class: 'bitmap',
    do_objectID: 'logo-image',
    name: 'Logo',
    frame: { x: 96, y: 32, width: 64, height: 64 },
    image: { _ref: 'images/logo.png' },
    layers: []
  };
}

function maskedBitmapGroupLayer() {
  return {
    _class: 'group',
    do_objectID: 'masked-avatar',
    name: 'Masked Avatar',
    frame: { x: 1280, y: 320, width: 72, height: 72 },
    layers: [
      {
        _class: 'shapeGroup',
        do_objectID: 'masked-avatar-mask',
        name: 'Masked Avatar Mask',
        frame: { x: 0, y: 0, width: 72, height: 72 },
        hasClippingMask: true,
        layers: [
          {
            _class: 'oval',
            do_objectID: 'masked-avatar-mask-path',
            name: 'Masked Avatar Mask Path',
            layers: []
          }
        ]
      },
      {
        _class: 'bitmap',
        do_objectID: 'masked-avatar-photo',
        name: 'Masked Avatar Photo',
        frame: { x: -12, y: 0, width: 96, height: 72 },
        image: { _ref: 'images/avatar-mask.png' },
        layers: []
      }
    ]
  };
}

function ovalLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'avatar-oval',
    name: 'Avatar Oval',
    frame: { x: 320, y: 32, width: 72, height: 72 },
    style: {
      fills: [{ isEnabled: true, color: { red: 0.055, green: 0.647, blue: 0.914, alpha: 1 } }]
    },
    layers: [
      {
        _class: 'oval',
        do_objectID: 'avatar-oval-path',
        name: 'Oval Path',
        layers: []
      }
    ]
  };
}

function rotatedShapeLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'rotated-badge',
    name: 'Rotated Badge',
    frame: { x: 480, y: 48, width: 120, height: 36 },
    rotation: 15,
    fixedRadius: 18,
    style: {
      fills: [{ isEnabled: true, color: { red: 0.949, green: 0.204, blue: 0.204, alpha: 1 } }]
    },
    layers: []
  };
}

function centeredTextLayer() {
  return {
    _class: 'text',
    do_objectID: 'centered-caption',
    name: 'Centered Caption',
    frame: { x: 720, y: 96, width: 240, height: 40 },
    attributedString: {
      string: 'Centered',
      attributes: [
        {
          location: 0,
          length: 8,
          attributes: {
            MSAttributedStringFontAttribute: {
              attributes: { name: 'Inter-Medium', size: 20 }
            },
            paragraphStyle: { alignment: 2, minimumLineHeight: 28, maximumLineHeight: 28 },
            MSAttributedStringColorAttribute: { red: 0.067, green: 0.094, blue: 0.153, alpha: 1 }
          }
        }
      ]
    },
    layers: []
  };
}

function gradientCardLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'gradient-card',
    name: 'Gradient Card',
    frame: { x: 640, y: 240, width: 240, height: 120 },
    fixedRadius: 16,
    style: {
      fills: [
        {
          isEnabled: true,
          fillType: 1,
          gradient: {
            gradientType: 0,
            from: '{0.5, 0}',
            to: '{0.5, 1}',
            stops: [
              { position: 0, color: { red: 0.145, green: 0.388, blue: 0.922, alpha: 1 } },
              { position: 1, color: { red: 0.494, green: 0.227, blue: 0.929, alpha: 1 } }
            ]
          }
        }
      ]
    },
    layers: []
  };
}

function colorFillWithStaleGradientLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'color-fill-stale-gradient',
    name: 'Color Fill With Stale Gradient',
    frame: { x: 920, y: 240, width: 180, height: 72 },
    fixedRadius: 12,
    style: {
      fills: [
        {
          isEnabled: true,
          fillType: 0,
          color: { red: 1, green: 1, blue: 1, alpha: 1 },
          gradient: {
            gradientType: 0,
            from: '{0.5, 0}',
            to: '{0.5, 1}',
            stops: [
              { position: 0, color: { red: 1, green: 1, blue: 1, alpha: 1 } },
              { position: 1, color: { red: 0, green: 0, blue: 0, alpha: 1 } }
            ]
          }
        }
      ]
    },
    layers: []
  };
}

function radialGradientGlowLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'radial-gradient-glow',
    name: 'Radial Gradient Glow',
    frame: { x: 1240, y: 384, width: 120, height: 120 },
    style: {
      fills: [
        {
          isEnabled: true,
          fillType: 1,
          gradient: {
            gradientType: 1,
            from: '{0.5, 0.5}',
            to: '{1, 0.5}',
            stops: [
              { position: 0, color: { red: 0.145, green: 0.388, blue: 0.922, alpha: 0.85 } },
              { position: 1, color: { red: 0.145, green: 0.388, blue: 0.922, alpha: 0 } }
            ]
          }
        }
      ]
    },
    layers: [
      {
        _class: 'oval',
        do_objectID: 'radial-gradient-glow-path',
        name: 'Radial Gradient Glow Path',
        layers: []
      }
    ]
  };
}

function multiFillCardLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'multi-fill-card',
    name: 'Multi Fill Card',
    frame: { x: 1040, y: 360, width: 180, height: 96 },
    fixedRadius: 16,
    style: {
      fills: [
        {
          isEnabled: true,
          fillType: 1,
          gradient: {
            gradientType: 0,
            from: '{0.5, 0}',
            to: '{0.5, 1}',
            stops: [
              { position: 0, color: { red: 1, green: 1, blue: 1, alpha: 0.45 } },
              { position: 1, color: { red: 1, green: 1, blue: 1, alpha: 0 } }
            ]
          }
        },
        {
          isEnabled: true,
          color: { red: 0.145, green: 0.388, blue: 0.922, alpha: 1 }
        }
      ]
    },
    layers: []
  };
}

function multiBorderCardLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'multi-border-card',
    name: 'Multi Border Card',
    frame: { x: 1040, y: 512, width: 180, height: 88 },
    fixedRadius: 18,
    style: {
      fills: [{ isEnabled: true, color: { red: 0.145, green: 0.388, blue: 0.922, alpha: 1 } }],
      borders: [
        { isEnabled: true, thickness: 1, color: { red: 0.067, green: 0.094, blue: 0.153, alpha: 1 } },
        { isEnabled: true, thickness: 3, color: { red: 1, green: 1, blue: 1, alpha: 0.7 } }
      ]
    },
    layers: []
  };
}

function dashedBorderCardLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'dashed-outline-card',
    name: 'Dashed Outline Card',
    frame: { x: 1280, y: 432, width: 128, height: 64 },
    fixedRadius: 10,
    style: {
      fills: [{ isEnabled: true, color: { red: 1, green: 1, blue: 1, alpha: 1 } }],
      borders: [
        {
          isEnabled: true,
          thickness: 2,
          position: 1,
          color: { red: 0.145, green: 0.388, blue: 0.922, alpha: 1 },
          style: { dashPattern: [6, 3], lineCapStyle: 1, lineJoinStyle: 2 }
        }
      ]
    },
    layers: []
  };
}

function symbolInstanceLayer() {
  return {
    _class: 'symbolInstance',
    do_objectID: 'feature-chip-instance',
    name: 'Feature Chip Instance',
    frame: { x: 1280, y: 520, width: 160, height: 44 },
    symbolID: 'feature-chip-symbol',
    overrideValues: [
      {
        _class: 'overrideValue',
        overrideName: 'feature-chip-label_stringValue',
        value: 'Synced'
      }
    ],
    layers: []
  };
}

function scaledSymbolInstanceLayer() {
  return {
    _class: 'symbolInstance',
    do_objectID: 'feature-chip-scaled-instance',
    name: 'Feature Chip Scaled Instance',
    frame: { x: 1280, y: 584, width: 320, height: 88 },
    symbolID: 'feature-chip-symbol',
    overrideValues: [
      {
        _class: 'overrideValue',
        overrideName: 'feature-chip-label_stringValue',
        value: 'Scaled'
      }
    ],
    layers: []
  };
}

function featureChipSymbolMaster() {
  return {
    _class: 'symbolMaster',
    do_objectID: 'feature-chip-master',
    symbolID: 'feature-chip-symbol',
    name: 'Feature Chip',
    frame: { x: 0, y: 0, width: 160, height: 44 },
    layers: [
      {
        _class: 'shapeGroup',
        do_objectID: 'feature-chip-bg',
        name: 'Feature Chip Background',
        frame: { x: 0, y: 0, width: 160, height: 44 },
        fixedRadius: 22,
        style: {
          fills: [{ isEnabled: true, color: { red: 0.063, green: 0.725, blue: 0.506, alpha: 1 } }]
        },
        layers: []
      },
      {
        _class: 'text',
        do_objectID: 'feature-chip-label',
        name: 'Feature Chip Label',
        frame: { x: 16, y: 12, width: 128, height: 20 },
        attributedString: {
          string: 'Default',
          attributes: [
            {
              location: 0,
              length: 7,
              attributes: {
                MSAttributedStringFontAttribute: {
                  attributes: { name: 'Inter-SemiBold', size: 15 }
                },
                paragraphStyle: { minimumLineHeight: 20, maximumLineHeight: 20, alignment: 2 },
                MSAttributedStringColorAttribute: { red: 1, green: 1, blue: 1, alpha: 1 }
              }
            }
          ]
        },
        layers: []
      }
    ]
  };
}

function symbolsPage() {
  return {
    _class: 'page',
    do_objectID: 'page-symbols',
    name: 'Symbols',
    layers: [featureChipSymbolMaster()]
  };
}

function imageFillCardLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'image-fill-card',
    name: 'Image Fill Card',
    frame: { x: 1040, y: 640, width: 200, height: 112 },
    fixedRadius: 20,
    style: {
      fills: [
        {
          isEnabled: true,
          fillType: 4,
          image: { _ref: 'images/card-texture.png' }
        }
      ]
    },
    layers: []
  };
}

function polygonShapeLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'polygon-badge',
    name: 'Polygon Badge',
    frame: { x: 1280, y: 96, width: 96, height: 72 },
    style: {
      fills: [{ isEnabled: true, color: { red: 0.949, green: 0.204, blue: 0.204, alpha: 1 } }]
    },
    layers: [
      {
        _class: 'shapePath',
        do_objectID: 'polygon-badge-path',
        name: 'Polygon Badge Path',
        isClosed: true,
        points: [
          { point: '{0.5, 0}', hasCurveFrom: false, hasCurveTo: false },
          { point: '{1, 1}', hasCurveFrom: false, hasCurveTo: false },
          { point: '{0, 1}', hasCurveFrom: false, hasCurveTo: false }
        ],
        layers: []
      }
    ]
  };
}

function openLinePathLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'open-line-path',
    name: 'Open Line Path',
    frame: { x: 1280, y: 704, width: 96, height: 48 },
    style: {
      borders: [
        {
          isEnabled: true,
          thickness: 4,
          color: { red: 0.961, green: 0.62, blue: 0.043, alpha: 1 },
          style: { lineCapStyle: 1 }
        }
      ]
    },
    layers: [
      {
        _class: 'shapePath',
        do_objectID: 'open-line-path-shape',
        name: 'Open Line Path Shape',
        isClosed: false,
        points: [
          { point: '{0, 0.5}', hasCurveFrom: false, hasCurveTo: false },
          { point: '{1, 0.5}', hasCurveFrom: false, hasCurveTo: false }
        ],
        layers: []
      }
    ]
  };
}

function curvedPathShapeLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'curve-leaf',
    name: 'Curve Leaf',
    frame: { x: 1280, y: 200, width: 96, height: 72 },
    style: {
      fills: [{ isEnabled: true, color: { red: 0.016, green: 0.718, blue: 0.545, alpha: 1 } }]
    },
    layers: [
      {
        _class: 'shapePath',
        do_objectID: 'curve-leaf-path',
        name: 'Curve Leaf Path',
        isClosed: true,
        points: [
          {
            point: '{0.5, 0}',
            curveFrom: '{0.276, 0}',
            curveTo: '{0.724, 0}',
            hasCurveFrom: true,
            hasCurveTo: true
          },
          {
            point: '{1, 0.5}',
            curveFrom: '{1, 0.276}',
            curveTo: '{1, 0.724}',
            hasCurveFrom: true,
            hasCurveTo: true
          },
          {
            point: '{0.5, 1}',
            curveFrom: '{0.724, 1}',
            curveTo: '{0.276, 1}',
            hasCurveFrom: true,
            hasCurveTo: true
          },
          {
            point: '{0, 0.5}',
            curveFrom: '{0, 0.724}',
            curveTo: '{0, 0.276}',
            hasCurveFrom: true,
            hasCurveTo: true
          }
        ],
        layers: []
      }
    ]
  };
}

function counterClockwiseCurvedPathLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'counter-clockwise-calculator-frame',
    name: 'Counter Clockwise Calculator Frame',
    frame: { x: 1280, y: 288, width: 18, height: 20 },
    style: {
      borders: [{ isEnabled: true, thickness: 1.5, color: { red: 0.161, green: 0.176, blue: 0.196, alpha: 1 } }]
    },
    layers: [
      {
        _class: 'shapePath',
        do_objectID: 'counter-clockwise-calculator-frame-path',
        name: 'Counter Clockwise Calculator Frame Path',
        isClosed: true,
        points: [
          {
            point: '{0.611111111111111, 1}',
            curveFrom: '{0.888888888888889, 1}',
            curveTo: '{0.611111111111111, 1}',
            hasCurveFrom: true,
            hasCurveTo: false
          },
          {
            point: '{1, 0.65}',
            curveFrom: '{1, 0.65}',
            curveTo: '{1, 0.9}',
            hasCurveFrom: false,
            hasCurveTo: true
          },
          {
            point: '{1, 0.35}',
            curveFrom: '{1, 0.1}',
            curveTo: '{1, 0.35}',
            hasCurveFrom: true,
            hasCurveTo: false
          },
          {
            point: '{0.611111111111111, 0}',
            curveFrom: '{0.611111111111111, 0}',
            curveTo: '{0.888888888888889, 0}',
            hasCurveFrom: false,
            hasCurveTo: true
          },
          {
            point: '{0.388888888888889, 0}',
            curveFrom: '{0.111111111111111, 0}',
            curveTo: '{0.388888888888889, 0}',
            hasCurveFrom: true,
            hasCurveTo: false
          },
          {
            point: '{0, 0.35}',
            curveFrom: '{0, 0.35}',
            curveTo: '{0, 0.1}',
            hasCurveFrom: false,
            hasCurveTo: true
          },
          {
            point: '{0, 0.65}',
            curveFrom: '{0, 0.9}',
            curveTo: '{0, 0.65}',
            hasCurveFrom: true,
            hasCurveTo: false
          },
          {
            point: '{0.388888888888889, 1}',
            curveFrom: '{0.388888888888889, 1}',
            curveTo: '{0.111111111111111, 1}',
            hasCurveFrom: false,
            hasCurveTo: true
          }
        ],
        layers: []
      }
    ]
  };
}

function letterSpacedTextLayer() {
  return {
    _class: 'text',
    do_objectID: 'tracking-label',
    name: 'Tracking Label',
    frame: { x: 720, y: 160, width: 260, height: 32 },
    attributedString: {
      string: 'TRACKING',
      attributes: [
        {
          location: 0,
          length: 8,
          attributes: {
            kerning: 1.5,
            MSAttributedStringFontAttribute: {
              attributes: { name: 'Inter-Medium', size: 18 }
            },
            paragraphStyle: { minimumLineHeight: 24, maximumLineHeight: 24 },
            MSAttributedStringColorAttribute: { red: 0.067, green: 0.094, blue: 0.153, alpha: 1 }
          }
        }
      ]
    },
    layers: []
  };
}

function decoratedTextLayer() {
  return {
    _class: 'text',
    do_objectID: 'decorated-link',
    name: 'Decorated Link',
    frame: { x: 720, y: 208, width: 260, height: 32 },
    attributedString: {
      string: 'Terms',
      attributes: [
        {
          location: 0,
          length: 5,
          attributes: {
            underlineStyle: 1,
            strikethroughStyle: 1,
            MSAttributedStringFontAttribute: {
              attributes: { name: 'Inter-Medium', size: 18 }
            },
            paragraphStyle: { minimumLineHeight: 24, maximumLineHeight: 24 },
            MSAttributedStringColorAttribute: { red: 0.145, green: 0.388, blue: 0.922, alpha: 1 }
          }
        }
      ]
    },
    layers: []
  };
}

function italicTextLayer() {
  return {
    _class: 'text',
    do_objectID: 'italic-note',
    name: 'Italic Note',
    frame: { x: 720, y: 256, width: 280, height: 32 },
    attributedString: {
      string: 'Fine print',
      attributes: [
        {
          location: 0,
          length: 10,
          attributes: {
            MSAttributedStringFontAttribute: {
              attributes: { name: 'Inter-Italic', size: 16 }
            },
            paragraphStyle: { minimumLineHeight: 22, maximumLineHeight: 22 },
            MSAttributedStringColorAttribute: { red: 0.279, green: 0.329, blue: 0.412, alpha: 1 }
          }
        }
      ]
    },
    layers: []
  };
}

function richTextLayer() {
  return {
    _class: 'text',
    do_objectID: 'rich-copy',
    name: 'Rich Copy',
    frame: { x: 720, y: 304, width: 320, height: 40 },
    attributedString: {
      string: 'Save 20%',
      attributes: [
        {
          location: 0,
          length: 5,
          attributes: {
            MSAttributedStringFontAttribute: {
              attributes: { name: 'Inter-Regular', size: 20 }
            },
            paragraphStyle: { minimumLineHeight: 28, maximumLineHeight: 28 },
            MSAttributedStringColorAttribute: { red: 0.067, green: 0.094, blue: 0.153, alpha: 1 }
          }
        },
        {
          location: 5,
          length: 3,
          attributes: {
            kerning: 0.5,
            underlineStyle: 1,
            MSAttributedStringFontAttribute: {
              attributes: { name: 'Inter-BoldItalic', size: 20 }
            },
            paragraphStyle: { minimumLineHeight: 28, maximumLineHeight: 28 },
            MSAttributedStringColorAttribute: { red: 0.863, green: 0.149, blue: 0.149, alpha: 1 }
          }
        }
      ]
    },
    layers: []
  };
}

function verticallyCenteredTextLayer() {
  return {
    _class: 'text',
    do_objectID: 'vertical-center-copy',
    name: 'Vertical Center Copy',
    frame: { x: 720, y: 360, width: 260, height: 72 },
    verticalAlignment: 1,
    attributedString: {
      string: 'Middle',
      attributes: [
        {
          location: 0,
          length: 6,
          attributes: {
            MSAttributedStringFontAttribute: {
              attributes: { name: 'Inter-Medium', size: 18 }
            },
            paragraphStyle: { minimumLineHeight: 24, maximumLineHeight: 24 },
            MSAttributedStringColorAttribute: { red: 0.067, green: 0.094, blue: 0.153, alpha: 1 }
          }
        }
      ]
    },
    layers: []
  };
}

function hiddenGroupLayer() {
  return {
    _class: 'group',
    do_objectID: 'hidden-panel',
    name: 'Hidden Panel',
    isVisible: false,
    frame: { x: 900, y: 240, width: 220, height: 96 },
    layers: [
      {
        _class: 'text',
        do_objectID: 'hidden-panel-title',
        name: 'Hidden Panel Title',
        frame: { x: 16, y: 16, width: 160, height: 24 },
        attributedString: {
          string: 'Hidden Copy',
          attributes: [
            {
              location: 0,
              length: 11,
              attributes: {
                MSAttributedStringFontAttribute: {
                  attributes: { name: 'Inter-Medium', size: 18 }
                },
                paragraphStyle: { minimumLineHeight: 24, maximumLineHeight: 24 },
                MSAttributedStringColorAttribute: { red: 0.067, green: 0.094, blue: 0.153, alpha: 1 }
              }
            }
          ]
        },
        layers: []
      }
    ]
  };
}

function translucentGroupLayer() {
  return {
    _class: 'group',
    do_objectID: 'translucent-panel',
    name: 'Translucent Panel',
    frame: { x: 960, y: 384, width: 220, height: 96 },
    style: { contextSettings: { opacity: 0.5 } },
    layers: [
      {
        _class: 'shapeGroup',
        do_objectID: 'translucent-panel-bg',
        name: 'Translucent Panel Background',
        frame: { x: 0, y: 0, width: 220, height: 96 },
        fixedRadius: 12,
        style: {
          contextSettings: { opacity: 0.8 },
          fills: [{ isEnabled: true, color: { red: 0.145, green: 0.388, blue: 0.922, alpha: 1 } }]
        },
        layers: []
      }
    ]
  };
}

function paintOrderOverlayLayer() {
  return {
    _class: 'group',
    do_objectID: 'paint-order-overlay',
    name: 'Paint Order Overlay',
    frame: { x: 96, y: 196, width: 168, height: 48 },
    layers: [
      {
        _class: 'shapeGroup',
        do_objectID: 'paint-order-overlay-bg',
        name: 'Paint Order Overlay Background',
        frame: { x: 0, y: 0, width: 168, height: 48 },
        fixedRadius: 8,
        style: {
          fills: [{ isEnabled: true, color: { red: 0.949, green: 0.204, blue: 0.204, alpha: 1 } }]
        },
        layers: []
      }
    ]
  };
}

function rectanglePathRadiusLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'path-radius-card',
    name: 'Path Radius Card',
    frame: { x: 1040, y: 96, width: 180, height: 72 },
    style: {
      fills: [{ isEnabled: true, color: { red: 0.016, green: 0.718, blue: 0.545, alpha: 1 } }]
    },
    layers: [
      {
        _class: 'rectangle',
        do_objectID: 'path-radius-card-path',
        name: 'Path Radius Card Path',
        fixedRadius: 14,
        layers: []
      }
    ]
  };
}

function blurredShapeLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'blurred-glow',
    name: 'Blurred Glow',
    frame: { x: 1040, y: 208, width: 96, height: 96 },
    style: {
      blur: { isEnabled: true, type: 0, radius: 6 },
      fills: [{ isEnabled: true, color: { red: 0.494, green: 0.227, blue: 0.929, alpha: 0.7 } }]
    },
    layers: [
      {
        _class: 'oval',
        do_objectID: 'blurred-glow-path',
        name: 'Blurred Glow Path',
        layers: []
      }
    ]
  };
}

function multiplyBlendLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'multiply-chip',
    name: 'Multiply Chip',
    frame: { x: 1160, y: 208, width: 96, height: 48 },
    fixedRadius: 24,
    style: {
      contextSettings: { blendMode: 2 },
      fills: [{ isEnabled: true, color: { red: 0.949, green: 0.204, blue: 0.204, alpha: 1 } }]
    },
    layers: []
  };
}

function innerShadowLayer() {
  return {
    _class: 'shapeGroup',
    do_objectID: 'inner-shadow-field',
    name: 'Inner Shadow Field',
    frame: { x: 1160, y: 288, width: 180, height: 56 },
    fixedRadius: 12,
    style: {
      fills: [{ isEnabled: true, color: { red: 1, green: 1, blue: 1, alpha: 1 } }],
      innerShadows: [
        {
          isEnabled: true,
          offsetX: 0,
          offsetY: 2,
          blurRadius: 8,
          spread: 0,
          color: { red: 0, green: 0, blue: 0, alpha: 0.25 }
        }
      ]
    },
    layers: []
  };
}

function layoutHintsGroupLayer() {
  return {
    _class: 'group',
    do_objectID: 'layout-hints-stack',
    name: 'Layout Hints Stack',
    frame: { x: 96, y: 320, width: 360, height: 88 },
    resizingConstraint: 1 | 4 | 8,
    layout: {
      _class: 'MSImmutableStackLayout',
      axis: 0,
      spacing: 12,
      padding: { top: 8, right: 16, bottom: 8, left: 16 },
      alignment: 1
    },
    layers: [
      {
        _class: 'text',
        do_objectID: 'layout-hints-title',
        name: 'Layout Hints Title',
        frame: { x: 16, y: 8, width: 140, height: 24 },
        resizingConstraint: 1 | 2 | 8,
        attributedString: {
          string: 'Flexible',
          attributes: [
            {
              location: 0,
              length: 8,
              attributes: {
                MSAttributedStringFontAttribute: {
                  attributes: { name: 'Inter-Medium', size: 18 }
                },
                paragraphStyle: { minimumLineHeight: 24, maximumLineHeight: 24 },
                MSAttributedStringColorAttribute: { red: 0.067, green: 0.094, blue: 0.153, alpha: 1 }
              }
            }
          ]
        },
        layers: []
      },
      {
        _class: 'group',
        do_objectID: 'unsupported-layout-panel',
        name: 'Unsupported Layout Panel',
        frame: { x: 168, y: 8, width: 160, height: 56 },
        layout: { _class: 'MSImmutableUnknownLayout', isEnabled: true },
        layers: []
      },
      {
        _class: 'group',
        do_objectID: 'freeform-layout-panel',
        name: 'Freeform Layout Panel',
        frame: { x: 168, y: 68, width: 160, height: 16 },
        layout: { _class: 'MSImmutableFreeformGroupLayout' },
        layers: []
      }
    ]
  };
}

function sketchPage({
  includeArtboardBackground = false,
  includeBitmap = false,
  includeMaskedBitmap = false,
  includeOval = false,
  includeRotatedShape = false,
  includeCenteredText = false,
  includeGradientFill = false,
  includeColorFillWithStaleGradient = false,
  includeRadialGradient = false,
  includeMultiFillCard = false,
  includeMultiBorderCard = false,
  includeDashedBorderCard = false,
  includeSymbolInstance = false,
  includeScaledSymbolInstance = false,
  includeImageFillCard = false,
  includePolygonShape = false,
  includeOpenLinePath = false,
  includeCurvedPathShape = false,
  includeCounterClockwiseCurvedPath = false,
  includeLetterSpacing = false,
  includeTextDecoration = false,
  includeItalicText = false,
  includeRichText = false,
  includeVerticalCenterText = false,
  includeHiddenGroup = false,
  includeTranslucentGroup = false,
  includePaintOrderOverlay = false,
  includeRectanglePathRadius = false,
  includeBlurredShape = false,
  includeMultiplyBlend = false,
  includeInnerShadow = false,
  includeLayoutHints = false
} = {}) {
  const artboardLayers = [
    {
      _class: 'text',
      do_objectID: 'hero-title',
      name: 'Hero Title',
      frame: { x: 96, y: 96, width: 640, height: 72 },
      attributedString: {
        string: 'PixelRosetta',
        attributes: [
          {
            location: 0,
            length: 12,
            attributes: {
              MSAttributedStringFontAttribute: {
                attributes: { name: 'Inter-Bold', size: 56 }
              },
              paragraphStyle: { minimumLineHeight: 64, maximumLineHeight: 64 },
              MSAttributedStringColorAttribute: { red: 0.066, green: 0.094, blue: 0.153, alpha: 1 }
            }
          }
        ]
      },
      layers: []
    },
    {
      _class: 'group',
      do_objectID: 'primary-button',
      name: 'Primary Button',
      frame: { x: 96, y: 196, width: 168, height: 48 },
      layers: [
        {
          _class: 'shapeGroup',
          do_objectID: 'button-bg',
          name: 'Button Background',
          frame: { x: 0, y: 0, width: 168, height: 48 },
          fixedRadius: 8,
          style: {
            fills: [{ isEnabled: true, color: { red: 0.145, green: 0.388, blue: 0.922, alpha: 1 } }],
            borders: [{ isEnabled: true, thickness: 1, color: { red: 0.114, green: 0.306, blue: 0.847, alpha: 1 } }],
            shadows: [{ isEnabled: true, offsetX: 0, offsetY: 8, blurRadius: 20, spread: 0, color: { red: 0.114, green: 0.306, blue: 0.847, alpha: 0.2 } }]
          },
          layers: []
        },
        {
          _class: 'text',
          do_objectID: 'button-label',
          name: 'Button Label',
          frame: { x: 28, y: 14, width: 112, height: 20 },
          attributedString: {
            string: 'Get started',
            attributes: [
              {
                location: 0,
                length: 11,
                attributes: {
                  MSAttributedStringFontAttribute: {
                    attributes: { name: 'Inter-SemiBold', size: 16 }
                  },
                  paragraphStyle: { minimumLineHeight: 20, maximumLineHeight: 20 },
                  MSAttributedStringColorAttribute: { red: 1, green: 1, blue: 1, alpha: 1 }
                }
              }
            ]
          },
          layers: []
        }
      ]
    }
  ];

  if (includeBitmap) {
    artboardLayers.push(bitmapLayer());
  }
  if (includeMaskedBitmap) {
    artboardLayers.push(maskedBitmapGroupLayer());
  }
  if (includeOval) {
    artboardLayers.push(ovalLayer());
  }
  if (includeRotatedShape) {
    artboardLayers.push(rotatedShapeLayer());
  }
  if (includeCenteredText) {
    artboardLayers.push(centeredTextLayer());
  }
  if (includeGradientFill) {
    artboardLayers.push(gradientCardLayer());
  }
  if (includeColorFillWithStaleGradient) {
    artboardLayers.push(colorFillWithStaleGradientLayer());
  }
  if (includeRadialGradient) {
    artboardLayers.push(radialGradientGlowLayer());
  }
  if (includeMultiFillCard) {
    artboardLayers.push(multiFillCardLayer());
  }
  if (includeMultiBorderCard) {
    artboardLayers.push(multiBorderCardLayer());
  }
  if (includeDashedBorderCard) {
    artboardLayers.push(dashedBorderCardLayer());
  }
  if (includeSymbolInstance) {
    artboardLayers.push(symbolInstanceLayer());
  }
  if (includeScaledSymbolInstance) {
    artboardLayers.push(scaledSymbolInstanceLayer());
  }
  if (includeImageFillCard) {
    artboardLayers.push(imageFillCardLayer());
  }
  if (includePolygonShape) {
    artboardLayers.push(polygonShapeLayer());
  }
  if (includeOpenLinePath) {
    artboardLayers.push(openLinePathLayer());
  }
  if (includeCurvedPathShape) {
    artboardLayers.push(curvedPathShapeLayer());
  }
  if (includeCounterClockwiseCurvedPath) {
    artboardLayers.push(counterClockwiseCurvedPathLayer());
  }
  if (includeLetterSpacing) {
    artboardLayers.push(letterSpacedTextLayer());
  }
  if (includeTextDecoration) {
    artboardLayers.push(decoratedTextLayer());
  }
  if (includeItalicText) {
    artboardLayers.push(italicTextLayer());
  }
  if (includeRichText) {
    artboardLayers.push(richTextLayer());
  }
  if (includeVerticalCenterText) {
    artboardLayers.push(verticallyCenteredTextLayer());
  }
  if (includeHiddenGroup) {
    artboardLayers.push(hiddenGroupLayer());
  }
  if (includeTranslucentGroup) {
    artboardLayers.push(translucentGroupLayer());
  }
  if (includePaintOrderOverlay) {
    artboardLayers.push(paintOrderOverlayLayer());
  }
  if (includeRectanglePathRadius) {
    artboardLayers.push(rectanglePathRadiusLayer());
  }
  if (includeBlurredShape) {
    artboardLayers.push(blurredShapeLayer());
  }
  if (includeMultiplyBlend) {
    artboardLayers.push(multiplyBlendLayer());
  }
  if (includeInnerShadow) {
    artboardLayers.push(innerShadowLayer());
  }
  if (includeLayoutHints) {
    artboardLayers.push(layoutHintsGroupLayer());
  }

  return {
    _class: 'page',
    do_objectID: 'page-home',
    name: 'Home',
    layers: [
      {
        _class: 'artboard',
        do_objectID: 'artboard-home',
        name: 'Home',
        frame: { x: 0, y: 0, width: 1440, height: 900 },
        ...(includeArtboardBackground
          ? {
              hasBackgroundColor: true,
              backgroundColor: { red: 0.973, green: 0.98, blue: 0.988, alpha: 1 }
            }
          : {}),
        layers: artboardLayers
      }
    ]
  };
}

export function minimalSketchArchive({ meta } = {}) {
  const document = {
    _class: 'document',
    pages: [{ _class: 'MSJSONFileReference', _ref: 'pages/page-home' }]
  };

  return createZipArchive([
    ['document.json', JSON.stringify(document)],
    ['pages/page-home.json', JSON.stringify(sketchPage())],
    ...(meta ? [['meta.json', JSON.stringify(meta)]] : [])
  ], 8);
}

export function sketchArchiveWithDirectPrimitiveLayers() {
  const page = {
    _class: 'page',
    do_objectID: 'page-direct-primitives',
    name: 'Direct Primitive Page',
    layers: [
      {
        _class: 'artboard',
        do_objectID: 'artboard-direct-primitives',
        name: 'Direct Primitives',
        frame: { x: 0, y: 0, width: 375, height: 812 },
        layers: [
          {
            _class: 'rectangle',
            do_objectID: 'plain-rect',
            name: 'Plain Rect',
            frame: { x: 24, y: 48, width: 80, height: 40 },
            style: { fills: [{ isEnabled: true, color: { red: 1, green: 1, blue: 1, alpha: 1 } }] },
            layers: []
          },
          {
            _class: 'oval',
            do_objectID: 'direct-oval',
            name: 'Direct Oval',
            frame: { x: 120, y: 48, width: 40, height: 40 },
            style: { fills: [{ isEnabled: true, color: { red: 0, green: 0.5, blue: 1, alpha: 1 } }] },
            layers: []
          },
          {
            _class: 'shapePath',
            do_objectID: 'direct-path',
            name: 'Direct Path',
            frame: { x: 184, y: 48, width: 80, height: 40 },
            isClosed: false,
            points: [
              { point: '{0, 0.5}', curveFrom: '{0, 0.5}', curveTo: '{0, 0.5}' },
              { point: '{1, 0.5}', curveFrom: '{1, 0.5}', curveTo: '{1, 0.5}' }
            ],
            style: {
              borders: [
                {
                  isEnabled: true,
                  thickness: 2,
                  color: { red: 0.1, green: 0.1, blue: 0.1, alpha: 1 },
                  style: { lineCapStyle: 1, lineJoinStyle: 1 }
                }
              ]
            },
            layers: []
          },
          {
            _class: 'slice',
            do_objectID: 'logo-slice',
            name: 'Logo Slice',
            frame: { x: 24, y: 120, width: 64, height: 64 },
            exportOptions: {
              exportFormats: [{ fileFormat: 'png', scale: 2, name: '@2x' }]
            },
            layers: []
          }
        ]
      }
    ]
  };

  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument(['pages/page-direct-primitives']))],
    ['pages/page-direct-primitives.json', JSON.stringify(page)]
  ], 8);
}

export function sketchArchiveWithMultipleArtboards() {
  const homePage = {
    _class: 'page',
    do_objectID: 'page-home',
    name: 'Home Page',
    layers: [
      {
        _class: 'artboard',
        do_objectID: 'artboard-home',
        name: 'Home',
        frame: { x: 0, y: 0, width: 375, height: 812 },
        layers: [
          {
            _class: 'text',
            do_objectID: 'home-title',
            name: 'Home Title',
            frame: { x: 24, y: 24, width: 160, height: 24 },
            attributedString: {
              string: 'Home',
              attributes: [
                {
                  location: 0,
                  length: 4,
                  attributes: {
                    MSAttributedStringFontAttribute: {
                      attributes: { name: 'Inter-Medium', size: 16 }
                    }
                  }
                }
              ]
            },
            layers: []
          }
        ]
      },
      {
        _class: 'artboard',
        do_objectID: 'artboard-login',
        name: 'Login',
        frame: { x: 415, y: 0, width: 375, height: 812 },
        layers: []
      }
    ]
  };
  const settingsPage = {
    _class: 'page',
    do_objectID: 'page-settings',
    name: 'Settings Page',
    layers: [
      {
        _class: 'artboard',
        do_objectID: 'artboard-settings',
        name: 'Settings',
        frame: { x: 0, y: 0, width: 375, height: 812 },
        layers: []
      }
    ]
  };

  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument(['pages/page-home', 'pages/page-settings']))],
    ['pages/page-home.json', JSON.stringify(homePage)],
    ['pages/page-settings.json', JSON.stringify(settingsPage)]
  ], 8);
}

export function sketchArchiveWithSliceSheetFirst() {
  const page = {
    _class: 'page',
    do_objectID: 'page-company-app',
    name: '页面 1',
    layers: [
      {
        _class: 'artboard',
        do_objectID: 'artboard-slice-sheet',
        name: '切图',
        frame: { x: -403, y: -690, width: 790, height: 3147 },
        layers: [
          {
            _class: 'bitmap',
            do_objectID: 'slice-logo-image',
            name: 'Slice Logo',
            frame: { x: 24, y: 72, width: 64, height: 64 },
            image: { _ref: 'images/slice-logo.png' },
            layers: []
          },
          {
            _class: 'text',
            do_objectID: 'slice-label',
            name: 'Slice Label',
            frame: { x: 24, y: 24, width: 160, height: 24 },
            attributedString: {
              string: '素材切图',
              attributes: [
                {
                  location: 0,
                  length: 4,
                  attributes: {
                    MSAttributedStringFontAttribute: {
                      attributes: { name: 'Inter-Medium', size: 16 }
                    }
                  }
                }
              ]
            },
            layers: []
          }
        ]
      },
      {
        _class: 'artboard',
        do_objectID: 'artboard-login-backup',
        name: '登录备份切图',
        frame: { x: 0, y: 0, width: 375, height: 812 },
        layers: [
          {
            _class: 'text',
            do_objectID: 'login-title',
            name: 'Login Title',
            frame: { x: 24, y: 96, width: 180, height: 24 },
            attributedString: {
              string: '欢迎登录',
              attributes: [
                {
                  location: 0,
                  length: 4,
                  attributes: {
                    MSAttributedStringFontAttribute: {
                      attributes: { name: 'Inter-Medium', size: 16 }
                    }
                  }
                }
              ]
            },
            layers: []
          }
        ]
      },
      {
        _class: 'artboard',
        do_objectID: 'artboard-home-backup',
        name: '首页备份',
        frame: { x: 415, y: 0, width: 375, height: 1308 },
        layers: [
          {
            _class: 'text',
            do_objectID: 'home-title',
            name: 'Home Title',
            frame: { x: 24, y: 96, width: 180, height: 24 },
            attributedString: {
              string: '首页',
              attributes: [
                {
                  location: 0,
                  length: 2,
                  attributes: {
                    MSAttributedStringFontAttribute: {
                      attributes: { name: 'Inter-Medium', size: 16 }
                    }
                  }
                }
              ]
            },
            layers: []
          }
        ]
      }
    ]
  };

  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument(['pages/page-company-app']))],
    ['pages/page-company-app.json', JSON.stringify(page)],
    ['images/slice-logo.png', SKETCH_BITMAP_PNG]
  ], 8);
}

export function sketchArchiveWithFivePageArtboards() {
  const names = ['Launch', 'Login', 'Home', 'Profile', 'AllPages'];
  const page = {
    _class: 'page',
    do_objectID: 'page-company-five',
    name: 'Company App',
    layers: [
      {
        _class: 'artboard',
        do_objectID: 'artboard-slice-sheet-five',
        name: '切图',
        frame: { x: -500, y: -700, width: 790, height: 3147 },
        layers: []
      },
      ...names.map((name, index) => ({
        _class: 'artboard',
        do_objectID: `artboard-${name.toLowerCase()}`,
        name,
        frame: { x: index * 415, y: 0, width: 375, height: 812 },
        layers: [{
          _class: 'text',
          do_objectID: `${name.toLowerCase()}-title`,
          name: `${name} Title`,
          frame: { x: 24, y: 96, width: 180, height: 24 },
          attributedString: {
            string: name,
            attributes: [{
              location: 0,
              length: name.length,
              attributes: { MSAttributedStringFontAttribute: { attributes: { name: 'Inter-Medium', size: 16 } } }
            }]
          },
          layers: []
        }]
      }))
    ]
  };
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument(['pages/page-company-five']))],
    ['pages/page-company-five.json', JSON.stringify(page)]
  ], 8);
}

export function sketchArchiveWithPageAndCutResource() {
  const page = {
    _class: 'page',
    do_objectID: 'page-resource-binding',
    name: 'Resource Binding Page',
    layers: [
      {
        _class: 'artboard',
        do_objectID: 'resource-cut-board',
        name: '切图',
        frame: { x: -240, y: 0, width: 160, height: 160 },
        layers: [
          {
            _class: 'bitmap',
            do_objectID: 'resource-logo',
            name: 'LOGO',
            frame: { x: 24, y: 24, width: 64, height: 64 },
            image: { _ref: 'images/logo-cut.png' },
            layers: []
          }
        ]
      },
      {
        _class: 'artboard',
        do_objectID: 'page-login',
        name: 'Login',
        frame: { x: 0, y: 0, width: 375, height: 812 },
        layers: [
          {
            _class: 'group',
            do_objectID: 'page-logo',
            name: 'LOGO',
            frame: { x: 155, y: 96, width: 64, height: 64 },
            layers: [
              {
                _class: 'shapeGroup',
                do_objectID: 'page-logo-vector',
                name: 'LOGO Vector',
                frame: { x: 0, y: 0, width: 64, height: 64 },
                layers: [
                  {
                    _class: 'oval',
                    do_objectID: 'page-logo-vector-oval',
                    name: 'LOGO Vector Oval',
                    layers: []
                  }
                ]
              }
            ]
          }
        ]
      }
    ]
  };

  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument(['pages/page-resource-binding']))],
    ['pages/page-resource-binding.json', JSON.stringify(page)],
    ['images/logo-cut.png', SKETCH_BITMAP_PNG]
  ], 8);
}

export function sketchArchiveWithVectorOnlyResource({
  pageLogoFrame = { x: 155, y: 96, width: 64, height: 64 },
  extraPageLogoFrame = null,
  pageLogoName = 'LOGO',
  resourceLogoName = 'LOGO',
  resourceNestedOffsetFrame = null
} = {}) {
  const pageLogoLayer = (id, frame) => ({
    _class: 'group',
    do_objectID: id,
    name: pageLogoName,
    frame,
    layers: [
      {
        _class: 'shapeGroup',
        do_objectID: `${id}-vector`,
        name: `${pageLogoName} Vector`,
        frame: { x: 0, y: 0, width: 64, height: 64 },
        layers: [
          {
            _class: 'oval',
            do_objectID: `${id}-vector-oval`,
            name: `${pageLogoName} Vector Oval`,
            layers: []
          }
        ]
      }
    ]
  });
  const resourceVectorShape = {
    _class: 'shapeGroup',
    do_objectID: 'resource-logo-vector-circle',
    name: `${resourceLogoName} Vector Circle`,
    frame: { x: 0, y: 0, width: 64, height: 64 },
    style: {
      fills: [{ isEnabled: true, color: { red: 0.145, green: 0.388, blue: 0.922, alpha: 1 } }]
    },
    layers: [
      {
        _class: 'oval',
        do_objectID: 'resource-logo-vector-circle-path',
        name: 'LOGO Vector Circle Path',
        layers: []
      }
    ]
  };
  const resourceLogoLayers = resourceNestedOffsetFrame
    ? [{
        _class: 'group',
        do_objectID: 'resource-logo-offset-inner',
        name: resourceLogoName,
        frame: resourceNestedOffsetFrame,
        layers: [resourceVectorShape]
      }]
    : [resourceVectorShape];
  const page = {
    _class: 'page',
    do_objectID: 'page-vector-resource-binding',
    name: 'Vector Resource Binding Page',
    layers: [
      {
        _class: 'artboard',
        do_objectID: 'resource-vector-board',
        name: '切图',
        frame: { x: -240, y: 0, width: 160, height: 160 },
        layers: [
          {
            _class: 'group',
            do_objectID: 'resource-logo-vector-only',
            name: resourceLogoName,
            frame: { x: 24, y: 24, width: 64, height: 64 },
            layers: resourceLogoLayers
          }
        ]
      },
      {
        _class: 'artboard',
        do_objectID: 'page-login-vector-resource',
        name: 'Login',
        frame: { x: 0, y: 0, width: 375, height: 812 },
        layers: [
          pageLogoLayer('page-logo', pageLogoFrame),
          ...(extraPageLogoFrame ? [pageLogoLayer('page-logo-large', extraPageLogoFrame)] : [])
        ]
      }
    ]
  };

  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument(['pages/page-vector-resource-binding']))],
    ['pages/page-vector-resource-binding.json', JSON.stringify(page)]
  ], 8);
}

export function sketchArchiveWithDirectVectorResource() {
  const directVectorLayer = (id, frame) => ({
    _class: 'shapeGroup',
    do_objectID: id,
    name: 'Badge Arrow',
    frame,
    style: {
      fills: [{ isEnabled: true, color: { red: 0.145, green: 0.388, blue: 0.922, alpha: 1 } }]
    },
    layers: []
  });
  const page = {
    _class: 'page',
    do_objectID: 'page-direct-vector-resource-binding',
    name: 'Direct Vector Resource Binding Page',
    layers: [
      {
        _class: 'artboard',
        do_objectID: 'resource-direct-vector-board',
        name: '切图',
        frame: { x: -160, y: 0, width: 120, height: 120 },
        layers: [
          directVectorLayer('resource-direct-vector', { x: 16, y: 16, width: 24, height: 12 })
        ]
      },
      {
        _class: 'artboard',
        do_objectID: 'page-direct-vector-artboard',
        name: 'Direct Vector',
        frame: { x: 0, y: 0, width: 375, height: 812 },
        layers: [
          directVectorLayer('page-direct-vector', { x: 48, y: 96, width: 24, height: 12 })
        ]
      }
    ]
  };

  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument(['pages/page-direct-vector-resource-binding']))],
    ['pages/page-direct-vector-resource-binding.json', JSON.stringify(page)]
  ], 8);
}

export function sketchArchiveWithTextCompositeVectorResource() {
  const featureIconLayer = (id, frame) => ({
    _class: 'shapeGroup',
    do_objectID: id,
    name: 'Feature Icon',
    frame,
    fixedRadius: 8,
    style: {
      fills: [{ isEnabled: true, color: { red: 0.145, green: 0.388, blue: 0.922, alpha: 1 } }]
    },
    layers: [
      {
        _class: 'rectangle',
        do_objectID: `${id}-path`,
        name: 'Feature Icon Path',
        layers: []
      }
    ]
  });
  const featureLabelLayer = {
    _class: 'text',
    do_objectID: 'page-feature-label',
    name: 'Feature Label',
    frame: { x: 0, y: 40, width: 72, height: 18 },
    attributedString: {
      string: '待办事项',
      attributes: [
        {
          location: 0,
          length: 4,
          attributes: {
            MSAttributedStringFontAttribute: {
              attributes: { name: 'Inter-Regular', size: 12 }
            },
            paragraphStyle: { minimumLineHeight: 18, maximumLineHeight: 18 },
            MSAttributedStringColorAttribute: { red: 0.38, green: 0.431, blue: 0.502, alpha: 1 }
          }
        }
      ]
    },
    layers: []
  };
  const page = {
    _class: 'page',
    do_objectID: 'page-text-composite-resource-binding',
    name: 'Text Composite Resource Binding Page',
    layers: [
      {
        _class: 'artboard',
        do_objectID: 'resource-text-composite-board',
        name: '切图',
        frame: { x: -180, y: 0, width: 120, height: 120 },
        layers: [
          {
            _class: 'group',
            do_objectID: 'resource-feature-item',
            name: 'Feature Item',
            frame: { x: 24, y: 24, width: 72, height: 58 },
            layers: [
              featureIconLayer('resource-feature-icon', { x: 16, y: 0, width: 40, height: 40 })
            ]
          }
        ]
      },
      {
        _class: 'artboard',
        do_objectID: 'page-text-composite-artboard',
        name: 'Text Composite',
        frame: { x: 0, y: 0, width: 375, height: 812 },
        layers: [
          {
            _class: 'group',
            do_objectID: 'page-feature-item',
            name: 'Feature Item',
            frame: { x: 48, y: 96, width: 72, height: 58 },
            layers: [
              featureIconLayer('page-feature-icon', { x: 16, y: 0, width: 40, height: 40 }),
              featureLabelLayer
            ]
          }
        ]
      }
    ]
  };

  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument(['pages/page-text-composite-resource-binding']))],
    ['pages/page-text-composite-resource-binding.json', JSON.stringify(page)]
  ], 8);
}

export function sketchArchiveWithEmptyResourceMatch() {
  const emptyLayer = (id, frame) => ({
    _class: 'group',
    do_objectID: id,
    name: 'Empty Layer',
    frame,
    layers: []
  });
  const page = {
    _class: 'page',
    do_objectID: 'page-empty-resource-binding',
    name: 'Empty Resource Binding Page',
    layers: [
      {
        _class: 'artboard',
        do_objectID: 'resource-empty-board',
        name: '切图',
        frame: { x: -120, y: 0, width: 80, height: 80 },
        layers: [
          emptyLayer('resource-empty-layer', { x: 16, y: 16, width: 12, height: 12 })
        ]
      },
      {
        _class: 'artboard',
        do_objectID: 'page-empty-artboard',
        name: 'Empty Resource',
        frame: { x: 0, y: 0, width: 375, height: 812 },
        layers: [
          emptyLayer('page-empty-layer', { x: 48, y: 96, width: 12, height: 12 })
        ]
      }
    ]
  };

  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument(['pages/page-empty-resource-binding']))],
    ['pages/page-empty-resource-binding.json', JSON.stringify(page)]
  ], 8);
}

export function sketchArchiveWithLargeCompositeVectorResource() {
  const cardBackground = (id, frame) => ({
    _class: 'shapeGroup',
    do_objectID: id,
    name: 'Card Background',
    frame,
    fixedRadius: 8,
    style: {
      fills: [{ isEnabled: true, color: { red: 0.945, green: 0.965, blue: 1, alpha: 1 } }]
    },
    layers: [
      {
        _class: 'rectangle',
        do_objectID: `${id}-path`,
        name: 'Card Background Path',
        layers: []
      }
    ]
  });
  const cardIcon = (id, frame) => ({
    _class: 'shapeGroup',
    do_objectID: id,
    name: 'Card Icon',
    frame,
    fixedRadius: 6,
    style: {
      fills: [{ isEnabled: true, color: { red: 0.145, green: 0.388, blue: 0.922, alpha: 1 } }]
    },
    layers: [
      {
        _class: 'rectangle',
        do_objectID: `${id}-path`,
        name: 'Card Icon Path',
        layers: []
      }
    ]
  });
  const cardLayer = (id, frame) => ({
    _class: 'group',
    do_objectID: id,
    name: 'Product Card',
    frame,
    layers: [
      cardBackground(`${id}-background`, { x: 0, y: 0, width: 152, height: 65 }),
      cardIcon(`${id}-icon`, { x: 104, y: 16, width: 32, height: 32 })
    ]
  });
  const page = {
    _class: 'page',
    do_objectID: 'page-large-composite-resource-binding',
    name: 'Large Composite Resource Binding Page',
    layers: [
      {
        _class: 'artboard',
        do_objectID: 'resource-large-composite-board',
        name: '切图',
        frame: { x: -240, y: 0, width: 220, height: 140 },
        layers: [
          cardLayer('resource-product-card', { x: 24, y: 24, width: 152, height: 65 })
        ]
      },
      {
        _class: 'artboard',
        do_objectID: 'page-large-composite-artboard',
        name: 'Large Composite',
        frame: { x: 0, y: 0, width: 375, height: 812 },
        layers: [
          cardLayer('page-product-card', { x: 48, y: 96, width: 152, height: 65 })
        ]
      }
    ]
  };

  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument(['pages/page-large-composite-resource-binding']))],
    ['pages/page-large-composite-resource-binding.json', JSON.stringify(page)]
  ], 8);
}

export function sketchArchiveWithOffsetArtboard() {
  const page = {
    _class: 'page',
    do_objectID: 'page-offset',
    name: 'Offset Page',
    layers: [
      {
        _class: 'artboard',
        do_objectID: 'artboard-offset',
        name: 'Offset Login',
        frame: { x: -403, y: -1541, width: 375, height: 812 },
        layers: [
          {
            _class: 'text',
            do_objectID: 'offset-title',
            name: 'Offset Title',
            frame: { x: 24, y: 96, width: 180, height: 24 },
            attributedString: {
              string: '欢迎登录',
              attributes: [
                {
                  location: 0,
                  length: 4,
                  attributes: {
                    MSAttributedStringFontAttribute: {
                      attributes: { name: 'Inter-Medium', size: 16 }
                    }
                  }
                }
              ]
            },
            layers: []
          }
        ]
      }
    ]
  };

  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument(['pages/page-offset']))],
    ['pages/page-offset.json', JSON.stringify(page)]
  ], 8);
}

export function sketchArchiveWithBitmap(pngBytes = SKETCH_BITMAP_PNG) {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeBitmap: true }))],
    ['images/logo.png', pngBytes]
  ], 8);
}

export function sketchArchiveWithMaskedBitmap(pngBytes = SKETCH_BITMAP_PNG) {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeMaskedBitmap: true }))],
    ['images/avatar-mask.png', pngBytes]
  ], 8);
}

export function sketchArchiveWithArtboardBackground() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeArtboardBackground: true }))]
  ], 8);
}

export function sketchArchiveWithOval() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeOval: true }))]
  ], 8);
}

export function sketchArchiveWithRotatedShape() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeRotatedShape: true }))]
  ], 8);
}

export function sketchArchiveWithCenteredText() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeCenteredText: true }))]
  ], 8);
}

export function sketchArchiveWithGradientFill() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeGradientFill: true }))]
  ], 8);
}

export function sketchArchiveWithColorFillAndStaleGradient() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeColorFillWithStaleGradient: true }))]
  ], 8);
}

export function sketchArchiveWithRadialGradient() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeRadialGradient: true }))]
  ], 8);
}

export function sketchArchiveWithMultipleFills() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeMultiFillCard: true }))]
  ], 8);
}

export function sketchArchiveWithMultipleBorders() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeMultiBorderCard: true }))]
  ], 8);
}

export function sketchArchiveWithDashedBorder() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeDashedBorderCard: true }))]
  ], 8);
}

export function sketchArchiveWithSymbolInstance() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument(['pages/page-home', 'pages/page-symbols']))],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeSymbolInstance: true }))],
    ['pages/page-symbols.json', JSON.stringify(symbolsPage())]
  ], 8);
}

export function sketchArchiveWithScaledSymbolInstance() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument(['pages/page-home', 'pages/page-symbols']))],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeScaledSymbolInstance: true }))],
    ['pages/page-symbols.json', JSON.stringify(symbolsPage())]
  ], 8);
}

export function sketchArchiveWithImageFill() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeImageFillCard: true }))],
    ['images/card-texture.png', SKETCH_BITMAP_PNG]
  ], 8);
}

export function sketchArchiveWithPolygonShape() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includePolygonShape: true }))]
  ], 8);
}

export function sketchArchiveWithOpenLinePath() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeOpenLinePath: true }))]
  ], 8);
}

export function sketchArchiveWithCurvedPathShape() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeCurvedPathShape: true }))]
  ], 8);
}

export function sketchArchiveWithCounterClockwiseCurvedPathShape() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeCounterClockwiseCurvedPath: true }))]
  ], 8);
}

export function sketchArchiveWithLetterSpacing() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeLetterSpacing: true }))]
  ], 8);
}

export function sketchArchiveWithTextDecoration() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeTextDecoration: true }))]
  ], 8);
}

export function sketchArchiveWithItalicText() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeItalicText: true }))]
  ], 8);
}

export function sketchArchiveWithRichTextRuns() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeRichText: true }))]
  ], 8);
}

export function sketchArchiveWithVerticalCenterText() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeVerticalCenterText: true }))]
  ], 8);
}

export function sketchArchiveWithHiddenGroup() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeHiddenGroup: true }))]
  ], 8);
}

export function sketchArchiveWithTranslucentGroup() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeTranslucentGroup: true }))]
  ], 8);
}

export function sketchArchiveWithPaintOrderOverlay() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includePaintOrderOverlay: true }))]
  ], 8);
}

export function sketchArchiveWithRectanglePathRadius() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeRectanglePathRadius: true }))]
  ], 8);
}

export function sketchArchiveWithBlurredShape() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeBlurredShape: true }))]
  ], 8);
}

export function sketchArchiveWithMultiplyBlend() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeMultiplyBlend: true }))]
  ], 8);
}

export function sketchArchiveWithInnerShadow() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeInnerShadow: true }))]
  ], 8);
}

export function sketchArchiveWithLayoutHints() {
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument())],
    ['pages/page-home.json', JSON.stringify(sketchPage({ includeLayoutHints: true }))]
  ], 8);
}

export function sketchArchiveWithUnknownLayerClass() {
  const page = {
    _class: 'page', do_objectID: 'page-unknown-class', name: 'Unknown Class Page',
    layers: [{
      _class: 'artboard', do_objectID: 'artboard-unknown-class', name: 'Unknown Class Artboard',
      frame: { x: 0, y: 0, width: 375, height: 812 },
      layers: [{ _class: 'futureSketchWidget', do_objectID: 'future-widget', name: 'Future Widget', frame: { x: 24, y: 40, width: 160, height: 48 }, style: { fills: [] }, layers: [] }]
    }]
  };
  return createZipArchive([
    ['document.json', JSON.stringify(sketchDocument(['pages/page-unknown-class']))],
    ['pages/page-unknown-class.json', JSON.stringify(page)]
  ], 8);
}

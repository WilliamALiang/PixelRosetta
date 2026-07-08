var sketch = require('sketch');
var UI = require('sketch/ui');

function stringValue(value) {
  return value === undefined || value === null ? '' : String(value);
}

function shellQuote(value) {
  return "'" + stringValue(value).replace(/'/g, "'\\''") + "'";
}

function timestamp() {
  return new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-');
}

function safeSegment(value) {
  return stringValue(value)
    .replace(/[^a-zA-Z0-9._\-\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'artboard';
}

function dirname(path) {
  var value = stringValue(path);
  var index = value.lastIndexOf('/');
  return index <= 0 ? '/' : value.slice(0, index);
}

function basenameWithoutExt(path) {
  var value = stringValue(path);
  var leaf = value.slice(value.lastIndexOf('/') + 1);
  return leaf.replace(/\.sketch$/i, '') || 'design';
}

function selectedDocumentPath(context) {
  var document = sketch.getSelectedDocument && sketch.getSelectedDocument();
  if (document && document.path) {
    return document.path;
  }
  if (context && context.document && context.document.fileURL && context.document.fileURL()) {
    return stringValue(context.document.fileURL().path());
  }
  return '';
}

function artboardForLayer(layer) {
  var current = layer;
  while (current) {
    if (current.type === 'Artboard') {
      return current;
    }
    current = current.parent;
  }
  return null;
}

function selectedArtboardName() {
  var document = sketch.getSelectedDocument && sketch.getSelectedDocument();
  var layers = document && document.selectedLayers && document.selectedLayers.layers
    ? document.selectedLayers.layers
    : [];
  for (var index = 0; index < layers.length; index += 1) {
    var artboard = artboardForLayer(layers[index]);
    if (artboard && artboard.name) {
      return artboard.name;
    }
  }
  return '';
}

function pluginResourcePath(context, name) {
  if (!context || !context.plugin || !context.plugin.urlForResourceNamed) {
    return '';
  }
  var url = context.plugin.urlForResourceNamed(name);
  return url && url.path ? stringValue(url.path()) : '';
}

function readJsonFile(path) {
  if (!path) {
    return {};
  }
  var data = NSData.dataWithContentsOfFile(path);
  if (!data) {
    return {};
  }
  var text = NSString.alloc().initWithData_encoding(data, NSUTF8StringEncoding);
  try {
    return JSON.parse(stringValue(text));
  } catch (error) {
    return {};
  }
}

function ensureDirectory(path) {
  NSFileManager.defaultManager().createDirectoryAtPath_withIntermediateDirectories_attributes_error(
    path,
    true,
    null,
    null
  );
}

function runShell(command) {
  var task = NSTask.alloc().init();
  var outputPipe = NSPipe.pipe();
  var errorPipe = NSPipe.pipe();
  task.setLaunchPath('/bin/zsh');
  task.setArguments(['-lc', command]);
  task.setStandardOutput(outputPipe);
  task.setStandardError(errorPipe);
  task.launch();
  task.waitUntilExit();

  var outputData = outputPipe.fileHandleForReading().readDataToEndOfFile();
  var errorData = errorPipe.fileHandleForReading().readDataToEndOfFile();
  var output = NSString.alloc().initWithData_encoding(outputData, NSUTF8StringEncoding);
  var error = NSString.alloc().initWithData_encoding(errorData, NSUTF8StringEncoding);
  return {
    status: Number(task.terminationStatus()),
    stdout: stringValue(output),
    stderr: stringValue(error)
  };
}

function pixelRosettaCommand(config) {
  if (config && config.cliPath) {
    return shellQuote(config.nodePath || 'node') + ' ' + shellQuote(config.cliPath);
  }
  return 'pixelrosetta';
}

function buildNativePackCommand(config, designPath, artboardName, outDir) {
  var parts = [
    pixelRosettaCommand(config),
    'native-pack',
    shellQuote(designPath),
    '--out',
    shellQuote(outDir)
  ];
  if (artboardName) {
    parts.push('--artboard-name', shellQuote(artboardName));
  }
  if (config && config.sketchtoolPath) {
    parts.push('--sketchtool-path', shellQuote(config.sketchtoolPath));
  }
  return parts.join(' ');
}

function outputDirectory(designPath, artboardName) {
  var root = dirname(designPath) + '/PixelRosetta Native Packs';
  var leaf = safeSegment(basenameWithoutExt(designPath)) + '-' + safeSegment(artboardName || 'selected') + '-' + timestamp();
  ensureDirectory(root);
  return root + '/' + leaf;
}

function showFailure(message, detail) {
  UI.alert('PixelRosetta Native Pack Failed', message + (detail ? '\n\n' + detail : ''));
}

function onRun(context) {
  var designPath = selectedDocumentPath(context);
  if (!designPath) {
    showFailure('Save the Sketch document before exporting a PixelRosetta native pack.', '');
    return;
  }

  var config = readJsonFile(pluginResourcePath(context, 'pixelrosetta-cli.json'));
  var artboardName = selectedArtboardName();
  var outDir = outputDirectory(designPath, artboardName);
  ensureDirectory(outDir);

  UI.message('PixelRosetta native pack export started...');
  var result = runShell(buildNativePackCommand(config, designPath, artboardName, outDir));
  if (result.status !== 0) {
    showFailure('PixelRosetta native-pack exited with status ' + result.status + '.', result.stderr || result.stdout);
    return;
  }

  UI.alert(
    'PixelRosetta Native Pack Exported',
    'Output folder:\n' + outDir + '\n\nIncludes design-export-manifest.json, assets/native, reference-artboard.png, preview.html, and page-spec.json.'
  );
}

module.exports.onRun = onRun;

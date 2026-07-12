export function buildDependencyRequirements({ libraries = [] } = {}) {
  const versions = { vue: '3.5.39', 'ant-design-vue': '4.2.6', vant: '4.10.0' };
  const names = ['vue', ...libraries.filter((name) => name in versions)].filter((name, index, all) => all.indexOf(name) === index);
  return { schemaVersion: 'pixelrosetta.dependency-requirements.v1', packages: names.map((name) => ({ name, version: versions[name], exact: true, reason: name === 'vue' ? 'generated-vue-sfc-runtime' : 'verified-component-mapping' })) };
}

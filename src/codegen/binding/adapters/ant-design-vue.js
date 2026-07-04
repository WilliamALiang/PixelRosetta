import { COMPONENT_BINDING_PROTOCOL_VERSION } from '../protocol.js';

export const antDesignVueAdapter = {
  protocolVersion: COMPONENT_BINDING_PROTOCOL_VERSION,
  id: 'ant-design-vue',
  displayName: 'Ant Design Vue',
  libraryVersionRange: '^4',
  runtime: 'vue3',
  defaultTheme: {
    colorPrimary: '#1677ff',
    borderRadius: 6,
    controlHeight: 32,
    fontSize: 14
  },
  themeCapabilities: {
    tokens: {
      colorPrimary: 'theme.token.colorPrimary',
      borderRadius: 'theme.token.borderRadius',
      controlHeight: 'theme.token.controlHeight',
      fontSize: 'theme.token.fontSize'
    }
  },
  imports: {
    AButton: { source: 'ant-design-vue', name: 'Button', as: 'AButton' },
    AInput: { source: 'ant-design-vue', name: 'Input', as: 'AInput' },
    ACard: { source: 'ant-design-vue', name: 'Card', as: 'ACard' },
    AImage: { source: 'ant-design-vue', name: 'Image', as: 'AImage' },
    ATag: { source: 'ant-design-vue', name: 'Tag', as: 'ATag' },
    ABadge: { source: 'ant-design-vue', name: 'Badge', as: 'ABadge' },
    AList: { source: 'ant-design-vue', name: 'List', as: 'AList' },
    ATabs: { source: 'ant-design-vue', name: 'Tabs', as: 'ATabs' },
    AModal: { source: 'ant-design-vue', name: 'Modal', as: 'AModal' },
    AForm: { source: 'ant-design-vue', name: 'Form', as: 'AForm' },
    AMenu: { source: 'ant-design-vue', name: 'Menu', as: 'AMenu' }
  },
  components: [
    {
      name: 'AButton',
      roles: ['button', 'primary-action', 'secondary-action'],
      props: {
        type: ['primary', 'default', 'dashed', 'link', 'text'],
        size: ['large', 'middle', 'small'],
        disabled: 'boolean',
        shape: ['default', 'circle', 'round']
      },
      stylePolicy: {
        mode: 'theme-first',
        allowInlineStyle: false,
        allowSharedOverride: true,
        allowScopedClass: true,
        allowDeepSelector: false,
        allowedProperties: ['width', 'height', 'margin', 'font-size'],
        blockedProperties: ['display', 'position', 'internal-padding']
      }
    },
    { name: 'AInput', roles: ['input', 'text-input'], props: { size: ['large', 'middle', 'small'], disabled: 'boolean' } },
    {
      name: 'ACard',
      roles: ['card', 'panel'],
      props: { bordered: 'boolean', size: ['default', 'small'] },
      slots: [
        { name: 'title', accepts: ['text', 'icon-text'], required: false, regionHints: ['top', 'header'], maxNodes: 2 },
        { name: 'extra', accepts: ['button', 'link', 'tag'], required: false, regionHints: ['top-right', 'actions'] },
        { name: 'default', accepts: ['text', 'image', 'container', 'list', 'form'], required: true, regionHints: ['body', 'center'] }
      ]
    },
    { name: 'AImage', roles: ['image'], props: { preview: 'boolean' } },
    { name: 'ATag', roles: ['tag', 'status'], props: { color: 'string' } },
    { name: 'ABadge', roles: ['badge', 'notification-count'], props: { count: 'number', status: ['success', 'processing', 'default', 'error', 'warning'] } },
    {
      name: 'AList',
      roles: ['list'],
      props: { bordered: 'boolean', size: ['default', 'small', 'large'] },
      slots: [{ name: 'default', accepts: ['list-row', 'card', 'text'], regionHints: ['body'] }]
    },
    {
      name: 'ATabs',
      roles: ['tab'],
      props: { type: ['line', 'card', 'editable-card'], size: ['large', 'middle', 'small'] },
      slots: [{ name: 'default', accepts: ['tab-pane'], regionHints: ['body'] }]
    },
    {
      name: 'AModal',
      roles: ['modal'],
      props: { open: 'boolean', title: 'string' },
      slots: [
        { name: 'default', accepts: ['text', 'form', 'container'], regionHints: ['body'] },
        { name: 'footer', accepts: ['button', 'button-group'], regionHints: ['bottom', 'actions'] }
      ]
    },
    {
      name: 'AForm',
      roles: ['form'],
      props: { layout: ['horizontal', 'vertical', 'inline'] },
      slots: [{ name: 'default', accepts: ['input', 'button', 'form-field'], regionHints: ['body'] }]
    },
    {
      name: 'AMenu',
      roles: ['navigation'],
      props: { mode: ['vertical', 'horizontal', 'inline'] },
      slots: [{ name: 'default', accepts: ['menu-item', 'link', 'icon-text'], regionHints: ['body'] }]
    }
  ]
};
